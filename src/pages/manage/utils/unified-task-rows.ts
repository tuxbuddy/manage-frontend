/**
 * 统一任务接口（GET /api/v1/tasks，issue #21）→ 页面行结构的映射。
 *
 * Workbench / RepositoryTasks 的按仓库 N+1（repositoryApi.list + 逐仓库
 * listTasks）替换为一次 taskApi.list({ project_id, domain: 'repository' })，
 * 行映射集中在这里便于测试与两页口径一致。
 *
 * 没有仓库编号的旧记录或项目级任务仍可查看，禁用需要仓库编号的操作。
 */
import { STATUS_LABEL } from '@/pages/manage/utils/ops-labels';
import type { UnifiedTaskItem } from '@/manage/api';
import type { WorkbenchTaskRow } from '@/pages/manage/utils/workbench-tasks';

/** RFC3339 / 秒 / 毫秒 → 秒级时间戳；无法解析返回 0。 */
export function parseTimestampSec(value?: string | number | null): number {
  if (value === undefined || value === null || value === '') return 0;
  if (typeof value === 'number') return value > 1e12 ? Math.floor(value / 1000) : value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0;
}

/**
 * 统一任务 → 工作台统一行（repository 域）。
 * raw_status 保留域内状态（pending/running/success/…），与旧 listTasks 口径一致，
 * 只有能定位仓库的任务才提供重试或取消。
 */
export function fromUnifiedRepositoryTask(item: UnifiedTaskItem): WorkbenchTaskRow {
  const created = parseTimestampSec(item.created_at);
  const finished = parseTimestampSec(item.finished_at);
  const status = item.raw_status || item.state;
  const title = item.summary || `仓库任务 #${item.task_id}`;
  return {
    key: `repo-${item.task_id}`,
    source: 'repository',
    id: item.task_id,
    repositoryId: item.repository_id || undefined,
    target: item.repository_name || item.storage_node_name || (item.repository_id ? `仓库 #${item.repository_id}` : title),
    title,
    status,
    statusText: STATUS_LABEL[status] || status,
    reason: item.failure_summary || '',
    nodeDeleted: false,
    creator: item.operator_name || '',
    createdAt: created,
    finishedAt: finished || undefined,
    durationSec: finished && created ? Math.max(finished - created, 0) : undefined,
    canRetry: !!item.repository_id && ['failed', 'canceled'].includes(status),
    canCancel: !!item.repository_id && ['pending', 'running'].includes(status),
  };
}

/** RepositoryTasks 任务总览的行结构（原生 RepositoryTask 的展示字段 + 排序键预计算）。 */
export interface RepositoryTaskRow {
  key: string;
  id: number;
  /** 项目级节点任务和旧服务可能缺失仓库编号。 */
  repository_id?: number;
  repository_name: string;
  type: string;
  status: string;
  summary: string;
  /** 秒级时间戳（排序键预计算，避免比较器里反复 new Date） */
  created_at: number;
  started_at?: number;
  finished_at?: number;
  total: number;
  succeeded: number;
  failed: number;
  trigger?: string;
  storage_node_name?: string;
  failure_summary?: string;
}

/** 统一任务 → 任务总览行。 */
export function toRepositoryTaskRow(item: UnifiedTaskItem): RepositoryTaskRow {
  const started = parseTimestampSec(item.started_at);
  const finished = parseTimestampSec(item.finished_at);
  return {
    key: String(item.task_id),
    id: item.task_id,
    repository_id: item.repository_id || undefined,
    repository_name: item.repository_name || '',
    storage_node_name: item.storage_node_name,
    trigger: item.trigger,
    failure_summary: item.failure_summary,
    type: item.kind,
    status: item.raw_status || item.state,
    summary: item.summary || '',
    created_at: parseTimestampSec(item.created_at),
    started_at: started || undefined,
    finished_at: finished || undefined,
    total: item.total ?? 0,
    succeeded: item.succeeded ?? 0,
    failed: item.failed ?? 0,
  };
}
