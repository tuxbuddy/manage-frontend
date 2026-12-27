// ruleToInput 回归（issue #20 验收）：
// 服务端 UpdateRule 是全量字段语义，ruleToInput(row) 必须输出 row 的
// 全部可编辑字段——启停开关不走表单，漏一个字段就等于静默清空。
import { describe, expect, it } from 'vitest';
import ruleToInput from './alert-rule-input';
import type { AlertRule } from '@/manage/api';

function makeRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: 7,
    project_id: 1,
    name: 'CPU 使用率过高',
    source: 'metric',
    kind: 'cpu_usage',
    severity: 'warning',
    comparator: 'above',
    evidence_kind: 'sched.runqlat',
    threshold: 90,
    duration_sec: 300,
    auto_diagnose: true,
    template: 'sched_offcpu',
    diagnosis_duration_sec: 120,
    cooldown_sec: 1800,
    enabled: true,
    created_by_id: 2,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('ruleToInput', () => {
  it('输出包含 row 的全部可编辑字段（含 template / evidence_kind / diagnosis_duration_sec）', () => {
    const input = ruleToInput(makeRule());
    expect(input).toEqual({
      name: 'CPU 使用率过高',
      source: 'metric',
      kind: 'cpu_usage',
      severity: 'warning',
      comparator: 'above',
      evidence_kind: 'sched.runqlat',
      threshold: 90,
      duration_sec: 300,
      cooldown_sec: 1800,
      auto_diagnose: true,
      enabled: true,
      template: 'sched_offcpu',
      diagnosis_duration_sec: 120,
    });
  });

  it('启停开关场景：只翻 enabled，三个高级字段原样保留', () => {
    const row = makeRule();
    const input = ruleToInput({ ...row, enabled: false });
    expect(input.enabled).toBe(false);
    expect(input.template).toBe('sched_offcpu');
    expect(input.evidence_kind).toBe('sched.runqlat');
    expect(input.diagnosis_duration_sec).toBe(120);
  });

  it('高级字段为空时不产出 undefined 键（避免把空值显式写回）', () => {
    const input = ruleToInput(
      makeRule({ template: undefined, evidence_kind: undefined, diagnosis_duration_sec: 0 }),
    );
    expect('template' in input).toBe(false);
    expect('evidence_kind' in input).toBe(false);
    expect('diagnosis_duration_sec' in input).toBe(false);
  });

  it('按触发源携带对应字段：event 不带 comparator，histogram 带 quantile', () => {
    const event = ruleToInput(makeRule({ source: 'event', comparator: undefined }));
    expect(event.severity).toBe('warning');
    expect('comparator' in event).toBe(false);

    const histogram = ruleToInput(makeRule({ source: 'histogram', quantile: 'p95' }));
    expect(histogram.quantile).toBe('p95');
  });
  it('启停规则保留原有分组字段', () => {
    expect(ruleToInput(makeRule({ group_by: 'device', enabled: false }))).toMatchObject({
      group_by: 'device', enabled: false,
    });
  });
});
