/**
 * 统一任务接口（GET /api/v1/tasks，issue #21）→ 页面行结构的映射。
 *
 * Workbench / RepositoryTasks 的按仓库 N+1（repositoryApi.list + 逐仓库
 * listTasks）替换为一次 taskApi.list({ project_id, domain: 'repository' })，
 * 行映射集中在这里便于测试与两页口径一致。
 *
 * 已知缺口（待 manage-service 补 repository 投影，前端注释同步标注）：
 * TaskItem 的 repository 域不带 repository_id / repository_name / trigger /
 * storage_node_name / failure_summary / total/succeeded/failed 进度——
 * 依赖这些字段的展示与操作在映射里降级（置空 / 禁用），不回退 N+1。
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
 * 工作台的状态分组/统计卡语义不变；投影缺 repository_id，重试/取消先禁用。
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
    // repository_id 缺失：重试/取消/跳仓库详情带不上仓库维度，先禁用（服务端补投影后恢复）
    repositoryId: undefined,
    target: title,
    title,
    status,
    statusText: STATUS_LABEL[status] || status,
    // failure_summary 未投影：原因列暂为空
    reason: '',
    nodeDeleted: false,
    creator: item.operator_name || '',
    createdAt: created,
    finishedAt: finished || undefined,
    durationSec: finished && created ? Math.max(finished - created, 0) : undefined,
    canRetry: false,
    canCancel: false,
  };
}

/** RepositoryTasks 任务总览的行结构（原生 RepositoryTask 的展示字段 + 排序键预计算）。 */
export interface RepositoryTaskRow {
  key: string;
  id: number;
  /** 统一投影暂缺；补齐前仓库列 / 重试 / 取消 / 日志 / 跳转降级 */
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
    repository_id: undefined,
    repository_name: '',
    type: item.kind,
    status: item.raw_status || item.state,
    summary: item.summary || '',
    created_at: parseTimestampSec(item.created_at),
    started_at: started || undefined,
    finished_at: finished || undefined,
    // 进度字段未投影：进度列按「无进度信息」处理（total=0 → 显示 '-'）
    total: 0,
    succeeded: 0,
    failed: 0,
  };
}
