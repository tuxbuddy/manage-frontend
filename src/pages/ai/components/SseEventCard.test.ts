import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { SSE_EVENT_DETAIL_OPENER_KEY } from '../utils/sseEventDetail';
import { buildToolResultDetailContent } from '../utils/toolProgressDetail';
import { convertAssistantPartsToContent, mergeToolMessagesIntoAssistant } from '../utils/historyParts';
import { applyStreamBlock } from '../utils/streamBlocks';
import SseEventCard from './SseEventCard.vue';

const name = 'manage_get_diagnosis_session';
const raw = '原始建议仅限审计';
const conflict = { status: 'success', id: 'ds_1', trace: raw, report: raw, evidence_ids: ['ev_004', 'ev_009', raw],
  conclusion: { valid: false, root_cause: raw, observation_conflict: 'time_order', suggested_actions: [raw] } };
const payload = { name, tool_call_id: '1', result: JSON.stringify(conflict), success: true, error: false };

function render(block: any, open = vi.fn(), detail = true) {
  return mount(SseEventCard, {
    props: { type: block.type, content: { ...block, expanded: true }, messageIndex: 0, contentIndex: 0 },
    global: { provide: detail ? { [SSE_EVENT_DETAIL_OPENER_KEY as symbol]: open } : {},
      stubs: { TInput: true, TCheckbox: true, TButton: { template: '<button><slot /></button>' } } },
  });
}

describe('诊断结论与工具执行分开呈现', () => {
  it.each(['实时合并', '独立结果', '历史合并', '独立历史'])('%s 使用同一复核提示且不会回显拒绝的内容', async (source) => {
    const call = { type: 'tool_call', name, id: '1', arguments: {} };
    const blocks: any[] = [];
    if (source === '实时合并') {
      applyStreamBlock(blocks, 'tool_call', call, () => {});
      applyStreamBlock(blocks, 'tool_result', payload, () => {});
    } else if (source === '历史合并') {
      blocks.push(...convertAssistantPartsToContent([call, { ...payload, type: 'tool_result' }]));
    } else if (source === '独立历史') {
      const saved = { role: 'tool', content: payload.result, extra: JSON.stringify({ name, tool_call_id: '1' }) };
      const [result] = mergeToolMessagesIntoAssistant([saved]);
      expect(result.role).toBe('assistant');
      blocks.push(...convertAssistantPartsToContent(result.parts ?? []));
      expect(saved.content).toContain(raw);
    } else {
      applyStreamBlock(blocks, 'tool_result', payload, () => {});
    }
    expect(blocks).toHaveLength(1);
    const open = vi.fn();
    const card = render(blocks[0], open);
    expect(card.text()).toContain('观测冲突');
    expect(card.text()).toContain('时间顺序');
    expect(card.text()).not.toMatch(/调用成功|重试本轮|原始建议/);
    expect(render(blocks[0], vi.fn(), false).text()).not.toContain(raw);
    await card.get('[aria-label="查看详情"]').trigger('keydown.enter');
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0].format).toBe('plaintext');
    expect(open.mock.calls[0][0].content).toContain('ev_004');
    expect(open.mock.calls[0][0].content).not.toMatch(/原始建议|false/);
  });

  it.each([
    ['trend_direction', '升降方向'], ['exit_signal', '退出码'], ['time_order', '时间顺序'], [raw, '复核'],
  ])('流式详情只呈现固定说明 %s', (code, reason) => {
    const result = { ...conflict, diagnosis_review: 'conflict', conclusion: { valid: false, observation_conflict: code } };
    const text = buildToolResultDetailContent({ name: 'diagnose_machine', content: JSON.stringify(result), success: true, error: false });
    expect(text).toContain(reason);
    expect(text).not.toMatch(/原始建议|失败原因|false/);
  });

  it.each([
    [{ valid: true, status: 'blocked' }, '证据不足'],
    [{ valid: true, status: 'verified' }, '校验未通过'],
    [{ valid: false, status: 'unverified', invalid_reason: raw }, '校验未通过'],
    [{ valid: true, status: 'unverified', observation_conflict: 'exit_signal' }, '观测冲突'],
  ])('历史结构化结论 %j', (conclusion, label) => {
    const out = { ...payload, result: { ...conflict, conclusion } };
    expect(render({ type: 'tool_result', data: out }).text()).toContain(label);
    expect(buildToolResultDetailContent(out)).not.toContain(raw);
  });

  it('正常报告仍可复看，待复核与已验证分开', () => {
    const result = { ...conflict, report: '检查原始观测', conclusion: { valid: true, status: 'unverified' } };
    const out = { ...payload, result };
    expect(render({ type: 'tool_result', data: out }).text()).toContain('待复核');
    const text = buildToolResultDetailContent(out);
    expect(text).toContain('检查原始观测');
    expect(text).not.toContain(raw);
  });

  it('最近会话分开标记，其他工具沿用原展示', () => {
    const out = { name: 'manage_list_recent_diagnosis_sessions', result: { sessions: [conflict, { id: 'ds_2', status: 'running', trace: raw }] } };
    const detail = buildToolResultDetailContent(out);
    expect(detail).toContain('观测冲突');
    expect(detail).toContain('进行中');
    expect(detail).not.toContain(raw);
    expect(buildToolResultDetailContent({ ...payload, name: 'manage_read_spill' })).toContain(raw);
  });

  it('真正调用失败仍提供重试，分开标明失败原因', () => {
    const card = render({ type: 'tool_call', data: { name, result: { ...payload, success: false, error: '请求超时' } } });
    expect(card.text()).toContain('重试本轮');
    expect(card.text()).not.toContain('调用成功');
    const detail = buildToolResultDetailContent({ ...payload, success: false, error: '请求超时' });
    expect(detail).toContain('请求超时');
    expect(detail).not.toContain(raw);
  });
});

describe('可展开的诊断引用', () => {
  const source = { id: 'ev_004', resource: 1, kind: 'http.request.duration.p95',
    observed_at: '2026-12-29T19:43:35Z', unit: 'ms', value: 77.789, quality: 'valid', labels: raw };
  const second = { ...source, id: 'ev_009', value: undefined, observed_at: '2026-12-29T19:44:35Z', quality: 'stale', reason: raw };
  const sample = { ...conflict, diagnosis_review: 'conflict', evidence_ids: ['ev_004', 'ev_009'],
    citation_review: { version: 'readings/v1', total: 2, rows: [source, second] } };
  const data = { ...payload, result: JSON.stringify(sample) };
  it.each(['tool_result', 'tool_call'])('同一张 %s 卡片按时间核对明细并保持警告', async (type) => {
    const open = vi.fn();
    const block = type === 'tool_result' ? { type, data } : { type, data: { name, id: '1', result: data } };
    const card = render(block, open);
    const readings = card.get('details.diagnosis-readings');
    expect(readings.get('summary').text()).toBe('核对 2 条引用');
    expect(readings.findAll('li')).toHaveLength(2);
    expect(readings.findAll('time').map(node => node.attributes('datetime'))).toEqual([source.observed_at, second.observed_at]);
    expect(readings.findAll('strong').map(node => node.text())).toEqual(['77.789 ms']);
    expect(readings.text()).toContain('读数有效');
    expect(readings.text()).toContain('过期');
    expect(readings.text()).not.toContain(raw);
    expect(card.text()).toContain('观测冲突');
    await readings.get('summary').trigger('click');
    expect(open).not.toHaveBeenCalled();
    await card.get('[aria-label="查看详情"]').trigger('keydown.enter');
    expect(open.mock.calls[0][0].content).toContain('77.789 ms');
    expect(open.mock.calls[0][0].content).not.toContain(raw);
  });

  it('缺少读数或校验失败时没有空入口', () => {
    [conflict, { ...sample, evidence_ids: ['ev_005'] }].forEach((r) => {
      const card = render({ type: 'tool_result', data: { ...data, result: JSON.stringify(r) } });
      expect(card.find('details').exists()).toBe(false);
      expect(card.text()).toContain('观测冲突');
    });
  });
});
