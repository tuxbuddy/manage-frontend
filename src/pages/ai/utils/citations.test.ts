import { describe, expect, it } from 'vitest';
import { diagnosisReview, eventReview } from './diagnosisReview';
import { buildToolResultDetailContent } from './toolProgressDetail';

const name = 'manage_get_diagnosis_session';
const hidden = '原始字段仅供审计';
const first = { id: 'ev_004', resource: 1, kind: 'http.request.duration.p95', value: 0,
  unit: 'ms', observed_at: '2026-12-29T23:59:55Z', quality: 'valid', labels: hidden };
const last = { ...first, id: 'ev_009', value: 21.525, observed_at: '2026-12-30T00:00:55Z' };
function result(rows: unknown[] = [first, last], total = 2) {
  return { status: 'success', id: 'ds_1', report: hidden, trace: hidden, diagnosis_review: 'conflict',
    evidence_ids: ['ev_004', 'ev_005', 'ev_009'], conclusion: { valid: false, observation_conflict: 'time_order' },
    citation_review: { version: 'readings/v1', total, rows } };
}
const view = (record = result()) => diagnosisReview(name, record);
const detail = (record = result()) => buildToolResultDetailContent({ name, success: true, result: JSON.stringify(record) });

describe('核对引用时只展示结构化读数', () => {
  it('保留显式零、单位和完整 UTC 日期，按观测顺序核对跨天读数', () => {
    const text = detail();
    expect(text).toContain('0 ms');
    expect(text).toContain('21.525 ms');
    expect(text).toContain('2026-12-29 23:59:55 UTC');
    expect(text).toContain('2026-12-30 00:00:55 UTC');
    expect(text).toContain('对象 1');
    expect(text).toContain('观测冲突');
    expect(text).not.toContain(hidden);
  });
  it('百分数只显示一次单位，保留原始比例', () => {
    const rows = [first, last].map(item => ({ ...item, kind: 'cpu.throttling', unit: 'percent' }));
    expect(view(result(rows))?.citations?.rows.map(row => row.value)).toEqual(['0%', '21.525%']);
  });

  it('将未展开条数与真实会话观测总数分开', () => {
    const text = detail(result([first], 2));
    expect(text).toContain('显示 1 / 2 条引用');
    expect(text).toContain('ev_005');
    expect(text).toContain('引用不代表结论成立');
  });
  it.each([['error', '采集异常'], ['stale', '过期'], ['unsupported', '不支持']])('未获得读数时单列 %s', (quality, label) => {
    const rec = result([{ ...first, quality, value: undefined, reason: hidden }], 1);
    expect(detail(rec)).toContain(label);
    expect(detail(rec)).not.toContain('0 ms');
    expect(detail(rec)).not.toContain(hidden);
  });
  it.each([
    { value: '0' }, { value: null }, { value: Number.POSITIVE_INFINITY }, { value: undefined }, { quality: '' },
    { unit: 'count' }, { unit: '' }, { resource: 501 }, { resource: 1.1 }, { kind: hidden }, { unit: hidden }, { id: 'ev_008' }, { id: 'ev_009' },
    { observed_at: '2026-02-30T12:00:00Z' }, { observed_at: '2026-12-30T10:00:00Z' }, { quality: 'error' },
  ])('不渲染不合规的读数集 %j', (change) => {
    const rec = result([{ ...first, ...change }, last]);
    expect(view(rec)?.citations).toBeUndefined();
    expect(detail(rec)).not.toContain(hidden);
    expect(detail(rec)).not.toContain('21.525 ms');
    expect(detail(rec)).toContain('观测冲突');
  });
  it('没有可用读数时给出复核路径，保留观测编号和冲突警告', () => {
    const unavailable = { ...result(), citation_review: undefined };
    const record = diagnosisReview(name, unavailable);
    expect(record?.message).toContain('未显示引用读数');
    expect(record?.detail).toContain('核对部门和权限');
    expect(record?.detail).toContain('ev_009');
    expect(record?.label).toBe('观测冲突');
    expect(view()?.message).not.toContain('未显示引用读数');
    expect(diagnosisReview(name, { ...result(), timed_out: true })?.citations).toBeUndefined();
  });
  it('实时、合并和历史结果一致', () => {
    const saved = { name, result: JSON.stringify(result()), success: true };
    const brief = view();
    expect(brief?.citations?.rows).toHaveLength(2);
    expect(eventReview('tool_result', saved)).toEqual(brief);
    expect(eventReview('tool_call', { name, result: saved })).toEqual(brief);
    expect(diagnosisReview('other', result())).toBeUndefined();
    expect(eventReview('tool_result', { ...saved, success: false })).toBeUndefined();
  });
  it('不从列表、旧结果、执行中、错版本或错误总数恢复读数', () => {
    const rec = result();
    [
      { sessions: [rec] }, { ...rec, citation_review: undefined }, { ...rec, status: 'running' },
      { ...rec, citation_review: { ...rec.citation_review, version: 'readings/v9' } },
      result([first, last], 1), result([first], 4), result(Array(13).fill(first), 13),
      { ...rec, id: '非法会话' }, { ...rec, evidence_ids: ['ev_004', 'ev_004', 'ev_009'] },
    ].forEach((value) => {
      expect(diagnosisReview(name, value)?.citations).toBeUndefined();
    });
  });
});
