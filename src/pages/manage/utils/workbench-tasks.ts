/**
 * 任务工作台的统一任务视图（issue #6）。
 *
 * 目标：把三类「要人处理的事」拉平成一张表——运维任务（opsApi）、仓库任务
 * （repositoryApi.listTasks）、命令执行记录（commandApi.listActions），
 * 在工作台里统一按状态 / 资源 / 时间检索，失败任务直接给重试入口，
 * 不再让用户在多个 CRUD 页面之间拼全貌。
 *
 * 注意：这里是纯展示层归一化，不改任何接口契约；字段缺失（老数据）一律兜底。
 */
import { ACTION_LABEL, STATUS_LABEL, failureReason } from '@/pages/manage/utils/ops-labels';
import { commandErrorLabel } from '@/pages/manage/utils/command-action';
import type { CommandAction, OpsTask, RepositoryTask } from '@/manage/api';

export type WorkbenchTaskSource = 'ops' | 'repository' | 'command';

/** 状态分组：筛选用，映射到各域具体状态值。 */
export const WORKBENCH_STATUS_GROUPS = {
  running: ['pending', 'running', 'sent'],
  // unknown（待对账终态）归「失败待处理」：它同样要人处理，只是动作是先对账再重试。
  // 此前它不属于任何分组，统计卡不计数、按「失败待处理」筛选也筛不到，
  // 结果就是工作台上「还剩几行没成功」永远对不上数。
  failed: ['failed', 'partial_success', 'timeout', 'unknown'],
  success: ['success'],
  canceled: ['canceled'],
} as const;

export type WorkbenchStatusFilter = keyof typeof WORKBENCH_STATUS_GROUPS | 'all';

export const WORKBENCH_STATUS_OPTIONS: Array<{ value: WorkbenchStatusFilter; label: string }> = [
  { value: 'all', label: '全部状态' },
  { value: 'running', label: '进行中' },
  { value: 'failed', label: '失败待处理' },
  { value: 'success', label: '已完成' },
  { value: 'canceled', label: '已取消' },
];

const SOURCE_LABEL: Record<WorkbenchTaskSource, string> = {
  ops: '运维任务',
  repository: '仓库任务',
  command: '命令执行',
};

export function sourceLabel(source: WorkbenchTaskSource): string {
  return SOURCE_LABEL[source];
}

// 节点删除时控制面写入的收尾文案（manage-service ops/command 两侧同口径：
// "节点已删除，命令未下发（不会执行）" / "节点已删除，该目标从未被领取…"）。
// 这类行重试必然 404（agent not found），工作台据此做视觉区分并禁止重试。
const NODE_DELETED_MARKER = '节点已删除';

/** 失败原因是否表示目标节点记录已被删除（历史超时记录不会带该标记）。 */
export function isNodeDeletedReason(reason?: string | null): boolean {
  return (reason || '').includes(NODE_DELETED_MARKER);
}

/** 统一任务行：三类任务共有的展示字段；id 语义随 source 不同（任务 id / 记录 id）。 */
export interface WorkbenchTaskRow {
  key: string;
  source: WorkbenchTaskSource;
  /** 原始数字 id，操作（重试/取消/跳转）用它。 */
  id: number;
  /** 仓库任务专属：重试/取消要 (repositoryId, taskId) 二元组。 */
  repositoryId?: number;
  /** 命令执行专属：重跑要 (commandId, agentId, params)（commandApi.run 契约）。 */
  commandId?: number;
  agentId?: number;
  params?: Record<string, string>;
  /** 仓库名 / 主机名等资源标识，检索与展示共用。 */
  target: string;
  title: string;
  status: string;
  statusText: string;
  /** 一句话原因（失败/超时时尽量给中文结论）。 */
  reason: string;
  /** 目标节点记录已被删除：视觉区分 + 禁用重试（重试必然 404）。 */
  nodeDeleted: boolean;
  creator: string;
  createdAt: number;
  finishedAt?: number;
  /** 秒；进行中任务由页面用 now 动态算，这里只提供终态耗时。 */
  durationSec?: number;
  canRetry: boolean;
  canCancel: boolean;
}

/** 运维任务 → 统一行。可重试=终态失败；可取消=还没跑完。 */
export function fromOpsTask(task: OpsTask): WorkbenchTaskRow {
  const finished = task.finished_at || 0;
  // 节点已删除的任务重试必然 404：禁用重试，只留「忽略 / 清理」收口路径。
  const nodeDeleted = isNodeDeletedReason(task.reason);
  return {
    key: `ops-${task.id}`,
    source: 'ops',
    id: task.id,
    target: task.summary || '',
    title: `${ACTION_LABEL[task.action] || task.action}（${task.action}）`,
    status: task.status,
    statusText: STATUS_LABEL[task.status] || task.status,
    // 一句话原因走 ops-labels 的本地化（已知英文原因翻成「原因 + 该怎么办」）。
    reason: failureReason(task.reason || ''),
    nodeDeleted,
    creator: task.creator_name || '',
    createdAt: task.created_at || 0,
    finishedAt: finished || undefined,
    durationSec: finished && task.created_at ? Math.max(finished - task.created_at, 0) : undefined,
    // 对齐运维任务页（Operations.vue）：失败/部分成功/已取消可重试（节点已删除除外）。
    canRetry: ['failed', 'partial_success', 'canceled'].includes(task.status) && !nodeDeleted,
    canCancel: ['pending', 'running'].includes(task.status),
  };
}

export interface RepositoryTaskLike extends RepositoryTask {
  repository_name?: string;
}

/** 仓库任务 → 统一行（repository_name 由工作台聚合时拼上）。 */
export function fromRepositoryTask(task: RepositoryTaskLike): WorkbenchTaskRow {
  const finished = task.finished_at || 0;
  return {
    key: `repo-${task.repository_id}-${task.id}`,
    source: 'repository',
    id: task.id,
    repositoryId: task.repository_id,
    target: task.repository_name || (task.storage_node_name ? `节点 ${task.storage_node_name}` : ''),
    title: task.summary || `仓库任务 #${task.id}`,
    status: task.status,
    statusText: STATUS_LABEL[task.status] || task.status,
    reason: task.failure_summary || '',
    // 仓库任务没有「节点已删除」收尾文案（存储节点删除是另一条链路）。
    nodeDeleted: false,
    creator: task.trigger || '',
    createdAt: task.created_at || 0,
    finishedAt: finished || undefined,
    durationSec: finished && task.created_at ? Math.max(finished - task.created_at, 0) : undefined,
    // 对齐仓库任务总览（RepositoryTasks.vue 详情抽屉）：失败/已取消可重试。
    canRetry: ['failed', 'canceled'].includes(task.status),
    canCancel: ['pending', 'running'].includes(task.status),
  };
}

/**
 * 命令执行记录 → 统一行（issue #12：失败行补「重跑」——按原记录的
 * command_id / agent_id / params 走 commandApi.run 重新下发）。
 */
export function fromCommandAction(action: CommandAction): WorkbenchTaskRow {
  const finished = action.finished_at || 0;
  // 命令记录的耗时优先用 started_at（领取后才开始跑），老数据回落 created_at。
  let durationSec: number | undefined;
  if (finished && action.started_at) durationSec = Math.max(finished - action.started_at, 0);
  else if (finished && action.created_at) durationSec = Math.max(finished - action.created_at, 0);
  const reason = commandErrorLabel(action.error);
  const nodeDeleted = isNodeDeletedReason(reason) || isNodeDeletedReason(action.error);
  // 可重跑 = 失败类终态 + 原命令与目标节点都还在（缺 command_id/agent_id 的老记录无法还原下发参数）。
  const rerunnable =
    ['failed', 'timeout', 'unknown', 'denied'].includes(action.status) &&
    !!action.command_id &&
    !!action.agent_id &&
    !nodeDeleted;
  return {
    key: `cmd-${action.id}`,
    source: 'command',
    id: action.id,
    commandId: action.command_id,
    agentId: action.agent_id,
    params: action.params,
    target: action.agent_hostname || action.agent_ip || '',
    title: action.command_title || `命令记录 #${action.id}`,
    status: action.status,
    statusText: STATUS_LABEL[action.status] || action.status,
    reason,
    nodeDeleted,
    creator: action.operator_name || '',
    createdAt: action.created_at || 0,
    finishedAt: finished || undefined,
    durationSec,
    canRetry: rerunnable,
    // 命令记录没有取消接口（pending 由 PendingTTL 自动收敛成「未执行」），
    // 此前展示的「取消」点了没反应，issue #12 批量收口时一并关掉。
    canCancel: false,
  };
}

export interface WorkbenchTaskFilters {
  status?: WorkbenchStatusFilter;
  /** 资源/标题/创建人模糊匹配。 */
  keyword?: string;
  /** 秒级时间戳；只保留 createdAt >= since 的行。 */
  since?: number;
}

/** 统一检索：状态分组 → 关键字 → 时间窗，按创建时间倒序（新的在前）。 */
export function filterWorkbenchTasks(rows: WorkbenchTaskRow[], filters: WorkbenchTaskFilters): WorkbenchTaskRow[] {
  const status = filters.status || 'all';
  const keyword = (filters.keyword || '').trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (status !== 'all' && !WORKBENCH_STATUS_GROUPS[status].includes(row.status as never)) return false;
    if (filters.since && row.createdAt > 0 && row.createdAt < filters.since) return false;
    if (keyword) {
      const haystack = `${row.title} ${row.target} ${row.creator} ${row.statusText}`.toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
  return filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/** 统计卡：进行中 / 失败待处理 / 已完成（供工作台顶部数字）。 */
export function summarizeWorkbenchTasks(rows: WorkbenchTaskRow[]): {
  running: number;
  failed: number;
  success: number;
} {
  const inGroup = (row: WorkbenchTaskRow, group: keyof typeof WORKBENCH_STATUS_GROUPS) =>
    WORKBENCH_STATUS_GROUPS[group].includes(row.status as never);
  return {
    running: rows.filter((row) => inGroup(row, 'running')).length,
    failed: rows.filter((row) => inGroup(row, 'failed')).length,
    success: rows.filter((row) => inGroup(row, 'success')).length,
  };
}
