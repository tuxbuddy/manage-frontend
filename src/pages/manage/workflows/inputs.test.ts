import { describe, expect, it } from 'vitest';
import type { PatchFinding, Suggestion } from '@/manage/api/patch';
import { newStep, serializeSteps } from './jobSteps';
import { positiveId, selectedPayload } from './patchInputs';

describe('作业步骤', () => {
  it('固定脚本版本和顺序，切换类型不携带上一次填写的字段', () => {
    const first = {
      ...newStep(),
      script_id: 11,
      script_version: 2,
      params: '{"port":80}',
      target_path: '/old',
      artifact_id: 42,
    };
    const second = { ...first, step_type: 'file', target_path: '/srv/job/file', params: '[' };
    const steps = serializeSteps([first, second]);
    expect(steps[0]).toMatchObject({ script_id: 11, script_version: 2, params: { port: 80 } });
    expect(steps[0]).not.toHaveProperty('artifact_id');
    expect(steps[1]).toMatchObject({ target_path: '/srv/job/file', artifact_id: 42 });
    expect(steps[1]).not.toHaveProperty('script_id');
    expect(steps[1]).not.toHaveProperty('params');
  });
  it('不将空列表、相对路径和错误参数送交审批', () => {
    const step = newStep();
    [
      [],
      [step],
      [{ ...step, step_type: 'file', artifact_id: 3, target_path: 'file' }],
      [{ ...step, script_id: 1, params: '[]' }],
      [{ ...step, script_id: 1, step_type: 'unknown' }],
    ].forEach((steps) => expect(() => serializeSteps(steps)).toThrow());
  });
});

const policy = { batch_size: 2, max_failures: 0, window_start: '', window_end: '' };
const first: PatchFinding = {
  finding_id: 10,
  agent_id: 42,
  resource_id: 'a',
  hostname: 'example',
  advisory_id: 'one',
  package: 'nginx',
  severity: 'HIGH',
  fixed_version: '1.23',
  repo_available: false,
  priority: 1,
  evidence_id: 'proof',
  evidence_quality: 'valid',
};
const second = { ...first, finding_id: 11, severity: 'LOW', evidence_id: 'stale', evidence_quality: 'stale' };
const source: Suggestion = {
  diagnosis_task_id: 7,
  agent_id: 42,
  resource_id: 'a',
  items: [first, second],
  suggested_plan: { name: 'review', alert_id: 4, evidence_refs: ['artifact:18'] },
};
describe('修复范围', () => {
  it('只保留选中漏洞、关联关系与有效证据', () => {
    const payload = selectedPayload({ findings: [first], source }, 'one', policy, 'k');
    expect(payload).toMatchObject({
      agent_ids: [42],
      finding_ids: [10],
      alert_id: 4,
      diagnosis_task_id: 7,
      evidence_refs: ['artifact:18', 'proof'],
      min_severity: 'HIGH',
      idempotency_key: 'k',
      policy,
    });
    const both = selectedPayload({ findings: [second, first], source }, 'two', policy, 's');
    expect(both.min_severity).toBe('LOW');
    expect(both.evidence_refs).toEqual(['artifact:18', 'proof']);
    expect(both.agent_ids).toEqual([42]);
  });
  it('拒绝空选择、重复、未知风险和不关联的主机、证据与发现', () => {
    [
      [],
      [first, first],
      [{ ...first, severity: 'OTHER' }],
      [{ ...first, agent_id: 7 }],
      [{ ...first, resource_id: 'old-uuid' }],
      [{ ...first, finding_id: 4 }],
    ].forEach((findings) => expect(() => selectedPayload({ findings, source }, 'one', policy, 'k')).toThrow());
    expect(() =>
      selectedPayload(
        {
          findings: [first],
          source: {
            ...source,
            suggested_plan: { name: 'a', evidence_refs: Array.from({ length: 50 }, (_, i) => String(i)) },
          },
        },
        'one',
        policy,
        'k',
      ),
    ).toThrow();
  });
  it('编号必须是安全的正整数', () => {
    ['1e4', '0x10', true, null, '0', -4, 1.2, Number.MAX_SAFE_INTEGER + 1].forEach((id) =>
      expect(positiveId(id)).toBe(0),
    );
    expect(positiveId(' 7 ')).toBe(7);
  });
});
