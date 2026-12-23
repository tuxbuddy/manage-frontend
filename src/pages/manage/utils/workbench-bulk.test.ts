// 批量收口的选择集拆分与部分失败汇总（issue #12）。
import { describe, expect, it } from 'vitest';
import type { CommandAction, OpsTask } from '@/manage/api';
import { fromCommandAction, fromOpsTask, type WorkbenchTaskRow } from './workbench-tasks';
import {
  bulkErrorText,
  bulkResultText,
  partitionBulkRows,
  summarizeBulkResults,
} from './workbench-bulk';

const opsRow = (overrides: Partial<OpsTask> = {}): WorkbenchTaskRow =>
  fromOpsTask({
    id: 1,
    project_id: 7,
    action: 'restart',
    status: 'failed',
    summary: 'restart to 1 agents',
    payload: {},
    creator_id: 3,
    creator_name: 'alice',
    created_at: 1700,
    ...overrides,
  });

const cmdRow = (overrides: Partial<CommandAction> = {}): WorkbenchTaskRow =>
  fromCommandAction({
    id: 21,
    batch_id: 'b1',
    project_id: 7,
    command_id: 9,
    command_title: '查看内核版本',
    operator_id: 3,
    operator_name: 'bob',
    agent_id: 42,
    agent_hostname: 'node-1',
    agent_ip: '10.0.0.1',
    params: {},
    command_line: 'uname -r',
    status: 'failed',
    exit_code: 1,
    timeout_sec: 60,
    created_at: 1900,
    ...overrides,
  });

describe('partitionBulkRows 选择集拆分', () => {
  it('重试：按 canRetry 分组，状态不满足的单独计数', () => {
    const rows = [opsRow({ id: 1 }), opsRow({ id: 2, status: 'running' }), cmdRow({ id: 21 })];
    const { eligible, skipped } = partitionBulkRows(rows, ['ops-1', 'ops-2', 'cmd-21'], 'retry');
    expect(eligible.map((row) => row.key)).toEqual(['ops-1', 'cmd-21']);
    expect(skipped).toEqual({ '当前状态不支持重试': 1 });
  });

  it('重试始终跳过结果未知的记录', () => {
    const rows = [cmdRow({ status: 'unknown' }), opsRow({ status: 'unknown' }), opsRow({ id: 2 })];
    const { eligible, skipped } = partitionBulkRows(rows, ['cmd-21', 'ops-1', 'ops-2'], 'retry');
    expect(eligible.map((row) => row.key)).toEqual(['ops-2']);
    expect(skipped).toEqual({ '结果未知，请先核实执行结果': 2 });
  });

  it('节点已删除优先归因：不让「状态不支持」掩盖真正的根因', () => {
    const deleted = opsRow({ id: 3, status: 'timeout', reason: '节点已删除，该目标从未被领取（不会执行）' });
    const { eligible, skipped } = partitionBulkRows([deleted], ['ops-3'], 'retry');
    expect(eligible).toHaveLength(0);
    expect(skipped).toEqual({ '节点已删除（重试必然 404）': 1 });
  });

  it('跨刷新残留的选择键单独归类，不混进状态原因', () => {
    const { eligible, skipped } = partitionBulkRows([opsRow({ id: 1 })], ['ops-1', 'ops-999'], 'retry');
    expect(eligible).toHaveLength(1);
    expect(skipped).toEqual({ '已不在当前列表（数据已刷新）': 1 });
  });

  it('取消：只放行 canCancel（等待执行 / 执行中）', () => {
    const rows = [opsRow({ id: 1, status: 'running' }), opsRow({ id: 2, status: 'failed' })];
    const { eligible, skipped } = partitionBulkRows(rows, ['ops-1', 'ops-2'], 'cancel');
    expect(eligible.map((row) => row.key)).toEqual(['ops-1']);
    expect(skipped).toEqual({ '当前状态不支持取消': 1 });
  });
});

describe('部分失败汇总 bulkResultText', () => {
  const items = [
    { key: 'ops-1', title: '重启（restart）', target: 'node-a', ok: true },
    { key: 'cmd-21', title: '查看内核版本', target: 'node-b', ok: false, error: '节点已删除或不存在' },
    { key: 'ops-2', title: '升级（upgrade）', target: 'node-c', ok: false, error: '没有权限执行该操作' },
  ];

  it('全部成功不产报告正文（调用方改用成功 toast）', () => {
    const summary = summarizeBulkResults(items.slice(0, 1));
    expect(summary).toMatchObject({ total: 1, succeeded: 1, failed: 0 });
    expect(bulkResultText(summary, '批量重试')).toBe('');
  });

  it('部分失败：计数 + 逐条明细', () => {
    const summary = summarizeBulkResults(items);
    expect(summary.failed).toBe(2);
    expect(summary.succeeded).toBe(1);
    const text = bulkResultText(summary, '批量重试');
    expect(text).toContain('批量重试完成 1 条，失败 2 条（共 3 条）');
    expect(text).toContain('· 查看内核版本（node-b）：节点已删除或不存在');
    expect(text).toContain('· 升级（upgrade）（node-c）：没有权限执行该操作');
  });

  it('超过明细上限折叠计数', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      key: `cmd-${index}`,
      title: `命令 ${index}`,
      target: '',
      ok: false,
      error: 'boom',
    }));
    const text = bulkResultText(summarizeBulkResults(many), '批量重试', 8);
    expect(text).toContain('…其余 4 条失败见各域页面');
    expect(text.split('\n').filter((line) => line.startsWith('· '))).toHaveLength(8);
  });

  it('服务端英文错误先翻中文，认不出的原样保留', () => {
    expect(bulkErrorText(new Error('agent not found'))).toBe('节点已删除或不存在');
    expect(bulkErrorText(new Error('custom boom'))).toBe('custom boom');
    expect(bulkErrorText(undefined)).toBe('未知错误');
  });
});
