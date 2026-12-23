// 统一任务视图的归一化与检索规则（issue #6）。
import { describe, expect, it } from 'vitest';
import type { CommandAction, OpsTask } from '@/manage/api';
import {
  filterWorkbenchTasks,
  fromCommandAction,
  fromOpsTask,
  fromRepositoryTask,
  isNodeDeletedReason,
  sourceLabel,
  summarizeWorkbenchTasks,
  type RepositoryTaskLike,
  type WorkbenchTaskRow,
} from './workbench-tasks';

const opsTask = (overrides: Partial<OpsTask> = {}): OpsTask => ({
  id: 1,
  project_id: 7,
  action: 'restart',
  status: 'failed',
  summary: 'restart to 2 agents',
  payload: {},
  creator_id: 3,
  creator_name: 'alice',
  created_at: 1700,
  targets: [],
  ...overrides,
});

const repoTask = (overrides: Partial<RepositoryTaskLike> = {}): RepositoryTaskLike => ({
  id: 11,
  repository_id: 5,
  type: 'sync',
  status: 'success',
  summary: 'sync done',
  total: 3,
  succeeded: 3,
  failed: 0,
  created_at: 1800,
  finished_at: 1860,
  repository_name: 'centos-base',
  ...overrides,
});

const commandAction = (overrides: Partial<CommandAction> = {}): CommandAction => ({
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
  status: 'success',
  exit_code: 0,
  timeout_sec: 60,
  created_at: 1900,
  ...overrides,
});

describe('三类任务归一化', () => {
  it('运维任务：动作/状态转中文，失败可重试，进行中可取消', () => {
    const row = fromOpsTask(opsTask({ reason: 'execution timed out (agent did not report a result)' }));
    expect(row.key).toBe('ops-1');
    expect(row.source).toBe('ops');
    expect(row.title).toContain('重启');
    expect(row.statusText).toBe('失败');
    expect(row.reason).toContain('执行超时');
    expect(row.canRetry).toBe(true);
    expect(row.canCancel).toBe(false);
    expect(row.durationSec).toBeUndefined();

    const running = fromOpsTask(opsTask({ status: 'running' }));
    expect(running.canRetry).toBe(false);
    expect(running.canCancel).toBe(true);
  });

  it('已取消的运维任务可重试（对齐运维任务页），部分成功也可重试', () => {
    expect(fromOpsTask(opsTask({ status: 'canceled' })).canRetry).toBe(true);
    expect(fromOpsTask(opsTask({ status: 'partial_success' })).canRetry).toBe(true);
  });

  it('仓库任务可重试口径对齐任务总览（失败/已取消）', () => {
    expect(fromRepositoryTask(repoTask({ status: 'failed' })).canRetry).toBe(true);
    expect(fromRepositoryTask(repoTask({ status: 'canceled' })).canRetry).toBe(true);
    expect(fromRepositoryTask(repoTask({ status: 'partial_success' })).canRetry).toBe(false);
  });

  it('仓库任务：带仓库名与 repositoryId，终态算耗时', () => {
    const row = fromRepositoryTask(repoTask({ created_at: 1800, finished_at: 1860 }));
    expect(row.key).toBe('repo-5-11');
    expect(row.source).toBe('repository');
    expect(row.repositoryId).toBe(5);
    expect(row.target).toBe('centos-base');
    expect(row.durationSec).toBe(60);
    expect(row.canRetry).toBe(false);
  });

  it('命令执行记录：目标主机兜底主机名→IP，错误原因转中文', () => {
    const ok = fromCommandAction(commandAction());
    expect(ok.canRetry).toBe(false);
    expect(ok.target).toBe('node-1');

    const failed = fromCommandAction(
      commandAction({ agent_hostname: '', error: 'command exited with code 127' }),
    );
    expect(failed.target).toBe('10.0.0.1');
    expect(failed.reason).toBe('命令退出码 127');
  });

  it('来源中文标签', () => {
    expect(sourceLabel('ops')).toBe('运维任务');
    expect(sourceLabel('repository')).toBe('仓库任务');
    expect(sourceLabel('command')).toBe('命令执行');
  });
});

describe('统一检索 filterWorkbenchTasks', () => {
  const rows: WorkbenchTaskRow[] = [
    fromOpsTask(opsTask({ id: 1, status: 'failed', created_at: 100 })),
    fromOpsTask(opsTask({ id: 2, status: 'running', created_at: 300, creator_name: 'carol' })),
    fromRepositoryTask(repoTask({ id: 11, status: 'success', created_at: 200 })),
    fromCommandAction(commandAction({ id: 21, status: 'timeout', created_at: 400, agent_hostname: 'node-9' })),
  ];

  it('状态分组：failed 组涵盖 failed/partial_success/timeout', () => {
    const filtered = filterWorkbenchTasks(rows, { status: 'failed' });
    expect(filtered.map((row) => row.key)).toEqual(['cmd-21', 'ops-1']);
  });

  it('running 组涵盖 pending/running/sent', () => {
    expect(filterWorkbenchTasks(rows, { status: 'running' }).map((row) => row.key)).toEqual(['ops-2']);
  });

  it('关键字匹配标题/资源/创建人，不区分大小写', () => {
    expect(filterWorkbenchTasks(rows, { keyword: 'node-9' }).map((row) => row.key)).toEqual(['cmd-21']);
    expect(filterWorkbenchTasks(rows, { keyword: 'CAROL' }).map((row) => row.key)).toEqual(['ops-2']);
    expect(filterWorkbenchTasks(rows, { keyword: 'centos' }).map((row) => row.key)).toEqual(['repo-5-11']);
  });

  it('时间窗：只保留 createdAt >= since', () => {
    expect(filterWorkbenchTasks(rows, { since: 250 }).map((row) => row.key)).toEqual(['cmd-21', 'ops-2']);
  });

  it('默认按创建时间倒序（新的在前）', () => {
    expect(filterWorkbenchTasks(rows, {}).map((row) => row.key)).toEqual([
      'cmd-21',
      'ops-2',
      'repo-5-11',
      'ops-1',
    ]);
  });
});

describe('统计卡 summarizeWorkbenchTasks', () => {
  it('进行中 / 失败 / 已完成计数', () => {
    const rows = [
      fromOpsTask(opsTask({ id: 1, status: 'running' })),
      fromOpsTask(opsTask({ id: 2, status: 'pending' })),
      fromOpsTask(opsTask({ id: 3, status: 'failed' })),
      fromRepositoryTask(repoTask({ id: 4, status: 'success' })),
      fromRepositoryTask(repoTask({ id: 5, status: 'partial_success', finished_at: 1 })),
    ];
    expect(summarizeWorkbenchTasks(rows)).toEqual({ running: 2, failed: 2, success: 1 });
  });
  it('结果未知（待对账）计入「失败待处理」并可筛选', () => {
    const rows = [fromCommandAction(commandAction({ id: 31, status: 'unknown' }))];
    expect(rows[0].statusText).toBe('结果未知');
    expect(summarizeWorkbenchTasks(rows).failed).toBe(1);
    expect(filterWorkbenchTasks(rows, { status: 'failed' }).length).toBe(1);
  });
});

describe('失败收口行语义（issue #12）', () => {
  it('命令失败行可重跑：带 command_id / agent_id / params 还原下发参数', () => {
    const row = fromCommandAction(
      commandAction({
        status: 'failed',
        error: 'command exited with code 127',
        params: { path: '/etc/os-release' },
      }),
    );
    expect(row.canRetry).toBe(true);
    expect(row.canCancel).toBe(false); // 命令记录没有取消接口
    expect(row.commandId).toBe(9);
    expect(row.agentId).toBe(42);
    expect(row.params).toEqual({ path: '/etc/os-release' });
    expect(row.nodeDeleted).toBe(false);
  });

  it('成功 / 等待中的命令记录不可重跑（只有失败类终态放开）', () => {
    expect(fromCommandAction(commandAction({ status: 'success' })).canRetry).toBe(false);
    expect(fromCommandAction(commandAction({ status: 'pending' })).canRetry).toBe(false);
    expect(fromCommandAction(commandAction({ status: 'running' })).canRetry).toBe(false);
    // 结果未知仍在待处理分组，但未拿到真实结果前不能重跑。
    expect(fromCommandAction(commandAction({ status: 'unknown' })).canRetry).toBe(false);
  });

  it('缺 command_id / agent_id 的老记录无法还原参数，不放开重跑', () => {
    const row = fromCommandAction(commandAction({ status: 'failed', command_id: 0, agent_id: 0 }));
    expect(row.canRetry).toBe(false);
  });

  it('节点已删除的运维任务：标 nodeDeleted 且禁用重试（重试必然 404）', () => {
    const row = fromOpsTask(
      opsTask({ status: 'timeout', reason: '节点已删除，该目标从未被领取（不会执行）' }),
    );
    expect(row.nodeDeleted).toBe(true);
    expect(row.canRetry).toBe(false);
    expect(row.reason).toContain('节点已删除');
    // 未带该标记的普通失败不受影响。
    expect(fromOpsTask(opsTask({ status: 'failed' })).nodeDeleted).toBe(false);
  });

  it('节点已删除的命令记录同样禁用重跑', () => {
    const row = fromCommandAction(
      commandAction({ status: 'timeout', error: '节点已删除，命令未下发（不会执行）' }),
    );
    expect(row.nodeDeleted).toBe(true);
    expect(row.canRetry).toBe(false);
    expect(row.reason).toContain('节点已删除');
  });

  it('isNodeDeletedReason：认控制面两侧同款收尾文案', () => {
    expect(isNodeDeletedReason('节点已删除，该目标从未被领取（不会执行）')).toBe(true);
    expect(isNodeDeletedReason('节点已删除且命令已被领取，执行结果未知（重试前先对账）')).toBe(true);
    expect(isNodeDeletedReason('执行超时：节点已领取但未在超时内回传结果')).toBe(false);
    expect(isNodeDeletedReason('')).toBe(false);
    expect(isNodeDeletedReason(undefined)).toBe(false);
  });
});
