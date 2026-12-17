import { describe, expect, it } from 'vitest';
import type { MetricSample, OpsTask } from '@/manage/api';
import {
  diffLines,
  isTerminalTaskStatus,
  isYamlDifferent,
  latestSuccessfulRelayTask,
  parseMetricTags,
  relayTaskConfig,
  sampleTsMs,
  summarizeRelayRuntime,
  summarizeYamlDiff,
  taskFailureReason,
} from './relay-observability';

const sample = (agentId: number, metric: string, value: number, ts: string | number, tags = ''): MetricSample => ({
  id: 0, agent_id: agentId, metric, value, tags, ts: ts as unknown as number,
});

describe('parseMetricTags', () => {
  it('解析 k=v 串（含多个键）与 JSON 对象', () => {
    expect(parseMetricTags('result=ok,group=relay')).toEqual({ result: 'ok', group: 'relay' });
    expect(parseMetricTags('{"result":"denied"}')).toEqual({ result: 'denied' });
    expect(parseMetricTags('')).toEqual({});
  });
});

describe('sampleTsMs', () => {
  it('兼容秒、毫秒、数字字符串与 RFC3339', () => {
    expect(sampleTsMs(1700000000)).toBe(1700000000000);
    expect(sampleTsMs(1700000000000)).toBe(1700000000000);
    expect(sampleTsMs('1700000000')).toBe(1700000000000);
    expect(sampleTsMs('2026-12-16T11:00:00Z')).toBe(Date.parse('2026-12-16T11:00:00Z'));
  });
});

describe('summarizeRelayRuntime', () => {
  it('按 Agent 取各指标最新样本与 open_total 结果分布', () => {
    const runtime = summarizeRelayRuntime([
      { metric: 'relay.parent_connected', samples: [
        sample(3, 'relay.parent_connected', 0, '2026-12-16T11:00:00Z'),
        sample(2, 'relay.parent_connected', 0, '2026-12-16T11:00:00Z'),
        sample(2, 'relay.parent_connected', 1, '2026-12-16T11:00:10Z'),
      ] },
      { metric: 'relay.children', samples: [sample(2, 'relay.children', 2, '2026-12-16T11:00:10Z')] },
      { metric: 'relay.streams_active', samples: [sample(2, 'relay.streams_active', 0, '2026-12-16T11:00:10Z')] },
      { metric: 'relay.streams_total', samples: [sample(2, 'relay.streams_total', 5, '2026-12-16T11:00:10Z')] },
      { metric: 'relay.open_total', samples: [
        sample(2, 'relay.open_total', 4, '2026-12-16T11:00:10Z', 'result=ok,group=relay'),
        sample(2, 'relay.open_total', 1, '2026-12-16T11:00:10Z', 'group=relay,result=denied'),
        sample(2, 'relay.open_total', 9, '2026-12-16T10:59:00Z', 'result=ok,group=relay'),
      ] },
      { metric: 'relay.reconnects_total', samples: [sample(2, 'relay.reconnects_total', 3, '2026-12-16T11:00:10Z')] },
    ]);
    expect(Object.keys(runtime).map(Number).sort()).toEqual([2, 3]);
    expect(runtime[2]).toMatchObject({
      reported: true, parentConnected: 1, children: 2, activeStreams: 0, streamsTotal: 5, reconnects: 3,
    });
    expect(runtime[2].openResults.ok).toBe(4);
    expect(runtime[2].openResults.denied).toBe(1);
    expect(runtime[2].openResults.no_route).toBe(0);
    expect(runtime[2].openResults.e2e_failed).toBe(0);
    expect(runtime[3].parentConnected).toBe(0);
  });

  it('无样本的输入不产生运行态条目（页面显示未上报而非 0）', () => {
    const runtime = summarizeRelayRuntime([{ metric: 'relay.parent_connected', samples: [] }]);
    expect(runtime).toEqual({});
  });
});

describe('diffLines / summarizeYamlDiff', () => {
  it('相同内容无差异，变更行标记 add/del', () => {
    const oldText = 'relay:\n  enabled: true\n  telemetry:\n    enabled: false\n';
    const newText = 'relay:\n  enabled: true\n  telemetry:\n    enabled: true\n    push_interval: 10s\n';
    expect(isYamlDifferent(oldText, oldText)).toBe(false);
    expect(isYamlDifferent(oldText, newText)).toBe(true);
    const lines = diffLines(oldText, newText);
    expect(lines.filter((l) => l.type === 'del').map((l) => l.text)).toEqual(['    enabled: false']);
    expect(lines.filter((l) => l.type === 'add').map((l) => l.text)).toEqual(['    enabled: true', '    push_interval: 10s']);
    const summary = summarizeYamlDiff(newText, oldText);
    expect(summary.status).toBe('different');
    expect(summary.added).toBe(2);
    expect(summary.removed).toBe(1);
  });

  it('无下发内容时返回 none', () => {
    expect(summarizeYamlDiff('a:b', '')).toMatchObject({ status: 'none', added: 0, removed: 0 });
  });
});

describe('任务状态与失败原因', () => {
  const task = (overrides: Partial<OpsTask> = {}): OpsTask => ({
    id: 1, project_id: 1, action: 'plugin_action', status: 'pending', summary: 's',
    payload: { plugin: 'relay', action: 'configure', config: 'relay:\n  enabled: true\n' },
    creator_id: 1, creator_name: 'admin', created_at: 1, ...overrides,
  });
  it('终态判断覆盖成功/失败/超时/取消', () => {
    expect(isTerminalTaskStatus('success')).toBe(true);
    expect(isTerminalTaskStatus('FAILED')).toBe(true);
    expect(isTerminalTaskStatus('pending')).toBe(false);
    expect(isTerminalTaskStatus('running')).toBe(false);
  });
  it('优先任务 reason，否则取失败 target message', () => {
    expect(taskFailureReason(task({ reason: 'plugin config updated; restarting agent' }))).toBe('plugin config updated; restarting agent');
    expect(taskFailureReason(task({ targets: [{ id: 1, task_id: 1, agent_id: 3, hostname: 'h', ip: '1', status: 'failed', message: 'plugin config not found' }] }))).toBe('plugin config not found');
    expect(taskFailureReason(task())).toBe('');
  });
  it('提取 relay configure 载荷中的 YAML，并挑选最近成功任务', () => {
    const cfg = task();
    expect(relayTaskConfig(cfg)).toContain('relay:');
    const picked = latestSuccessfulRelayTask([
      task({ id: 3, status: 'success' }),
      task({ id: 5, status: 'success' }),
      task({ id: 6, status: 'failed' }),
      task({ id: 7, status: 'success', payload: { plugin: 'other', action: 'configure', config: 'x' } }),
    ]);
    expect(picked?.id).toBe(5);
  });
});
