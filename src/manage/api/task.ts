// ==================== 统一任务查询（Task Domain） ====================
//
// 对接 manage-service internal/transport/http/parity/task_query.go：
//   GET /api/v1/tasks?project_id=&domain=&state=&keyword=&limit=&offset=
//   GET /api/v1/tasks/:domain/:task_id
//
// TaskItem 由 internal/pkg/taskstate/state.go 投影：domain/task_id/project_id/
// kind/state/raw_status/summary/operator_name/agent_id/resource_id/node_id/
// created_at/started_at/finished_at（时间为 RFC3339 UTC 字符串）。
//
// 仓库专属字段在老版本、项目级节点任务或计数为零时可能省略。
import { get } from './client';

export interface UnifiedTaskItem {
  domain: string;
  task_id: number;
  /** command 域的批内父任务（批号见 batch_id） */
  parent_id?: number;
  batch_id?: string;
  project_id: number;
  /** 域内动作/类型（upgrade/restart/repository_sync/…） */
  kind: string;
  /** 统一状态（taskstate.NormalizeState 归一后，如 success→succeeded） */
  state: string;
  /** 域内原始状态（审计不丢信息） */
  raw_status: string;
  attempt_id?: number;
  fencing_token?: number;
  summary?: string;
  operator_name?: string;
  agent_id?: number;
  resource_id?: string;
  node_id?: number;
  repository_id?: number;
  repository_name?: string;
  storage_node_name?: string;
  trigger?: string;
  failure_summary?: string;
  total?: number;
  succeeded?: number;
  failed?: number;
  created_at?: string;
  started_at?: string;
  finished_at?: string;
}

export interface TaskListParams {
  project_id?: number;
  /** command / ops / repository / diagnosis / verification；空 = 全部 */
  domain?: string;
  /** 统一状态过滤 */
  state?: string;
  keyword?: string;
  limit?: number;
  offset?: number;
}

export const taskApi = {
  list: (params: TaskListParams) => get<{ list: UnifiedTaskItem[] }>('/api/v1/tasks', { ...params }),
  get: (domain: string, taskId: number) =>
    get<{ task: UnifiedTaskItem }>(`/api/v1/tasks/${domain}/${taskId}`),
};
