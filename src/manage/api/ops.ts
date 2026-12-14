// ==================== 运维任务 ====================
//
// issue #1 从 api.ts 拆出：运维任务下发/查询/取消/重试与归档清理。
// 仓库包安装（repository.ts）、插件操作（instances.ts）复用同一套 OpsTask 契约。
import { get, post } from './client';
import type { PageData } from './types';

export interface OpsTarget {
  id: number;
  task_id: number;
  agent_id: number;
  hostname: string;
  ip: string;
  status: string;
  message: string;
  // agent_missing：目标节点记录已被删除（hostname/ip 取不到，重试必然 404）。
  agent_missing?: boolean;
  result?: Record<string, unknown>;
  leased_at?: number;
  finished_at?: number;
}

export interface OpsTask {
  id: number;
  project_id: number;
  action: string;
  status: string;
  summary: string;
  payload: Record<string, unknown>;
  creator_id: number;
  creator_name: string;
  created_at: number;
  finished_at?: number;
  targets?: OpsTarget[];
  // 任务级失败原因（第一个非成功目标的消息，已由后端兜底过空文案）
  reason?: string;
}

// ==================== 历史归档清理（命令执行记录 / 运维任务） ====================

export interface CleanupPayload {
  before?: number;
  statuses?: string[];
  dry_run?: boolean;
}

export interface CleanupResult {
  matched: number;
  deleted: number;
  dry_run: boolean;
  statuses: string[];
}

export const opsApi = {
  create: (projectId: number, data: { action: string; agent_ids: number[]; payload?: Record<string, unknown> }) =>
    post<{ task: OpsTask }>(`/api/v1/projects/${projectId}/ops-tasks`, data),
  list: (projectId: number, params: { page?: number; page_size?: number; status?: string; action?: string; agent_id?: number }) =>
    get<PageData<OpsTask>>(`/api/v1/projects/${projectId}/ops-tasks`, params as Record<string, unknown>),
  get: (taskId: number) => get<{ task: OpsTask }>(`/api/v1/ops-tasks/${taskId}`),
  cancel: (taskId: number) => post<{ task: OpsTask }>(`/api/v1/ops-tasks/${taskId}/cancel`),
  retry: (taskId: number) => post<{ task: OpsTask }>(`/api/v1/ops-tasks/${taskId}/retry`),
  // 归档清理：只删终态任务及其 target，dry_run 默认 true。
  cleanup: (projectId: number, data: CleanupPayload) =>
    post<CleanupResult>(`/api/v1/projects/${projectId}/ops-tasks/cleanup`, data),
};
