// ==================== 命令助手 ====================
//
// issue #1 从 api.ts 拆出：命令模板 CRUD、下发执行、执行记录查询与归档清理。
// cleanupActions 的载荷契约（CleanupPayload/CleanupResult）与运维任务共用 ops.ts。
import { del, get, patch, post } from './client';
import type { PageData } from './types';
import type { CleanupPayload, CleanupResult } from './ops';

export interface CommandParam {
  name: string;
  type: 'input' | 'list';
  required: boolean;
  default?: string;
  describe?: string;
  options?: string[];
}

export interface Command {
  id: number;
  project_id: number;
  type: string;
  domain: string;
  title: string;
  detail: string;
  language: string;
  content: string;
  params: CommandParam[];
  timeout_sec: number;
  builtin: boolean;
  creator_id: number;
  creator_name: string;
  created_at: number;
  updated_at: number;
}

export interface CommandAction {
  id: number;
  batch_id: string;
  project_id: number;
  command_id: number;
  command_title: string;
  operator_id: number;
  operator_name: string;
  agent_id: number;
  agent_hostname: string;
  agent_ip: string;
  params: Record<string, string>;
  command_line: string;
  status: 'pending' | 'running' | 'success' | 'failed' | 'timeout' | string;
  exit_code: number;
  output?: string;
  output_truncated?: boolean;
  error?: string;
  timeout_sec: number;
  created_at: number;
  started_at?: number;
  finished_at?: number;
}

export interface CommandPayload {
  type?: string;
  domain?: string;
  title: string;
  detail?: string;
  content: string;
  params?: Array<Omit<CommandParam, 'options'> & { options?: string[] }>;
  timeout_sec?: number;
}

export const commandApi = {
  list: (
    projectId: number,
    params: { page?: number; page_size?: number; type?: string; domain?: string; keyword?: string },
  ) => get<PageData<Command>>(`/api/v1/projects/${projectId}/commands`, params as Record<string, unknown>),
  create: (projectId: number, data: CommandPayload) =>
    post<{ command: Command }>(`/api/v1/projects/${projectId}/commands`, data),
  update: (id: number, data: CommandPayload) => patch<{ command: Command }>(`/api/v1/commands/${id}`, data),
  remove: (id: number) => del<{ ok: boolean }>(`/api/v1/commands/${id}`),
  run: (projectId: number, commandId: number, data: { agent_ids: number[]; params: Record<string, string> }) =>
    post<{ list: CommandAction[] }>(`/api/v1/projects/${projectId}/commands/${commandId}/run`, data),
  listActions: (
    projectId: number,
    params: {
      page?: number;
      page_size?: number;
      status?: string;
      command_id?: number;
      agent_id?: number;
      keyword?: string;
    },
  ) => get<PageData<CommandAction>>(`/api/v1/projects/${projectId}/command-actions`, params as Record<string, unknown>),
  getAction: (id: number) => get<{ action: CommandAction }>(`/api/v1/command-actions/${id}`),
  preview: (projectId: number, commandId: number, params: Record<string, string>) =>
    post<{ command_line: string; timeout_sec: number }>(
      `/api/v1/projects/${projectId}/commands/${commandId}/preview`, { params }),
  // 归档清理：只删终态记录，dry_run 默认 true（先看数再删）。
  cleanupActions: (projectId: number, data: CleanupPayload) =>
    post<CleanupResult>(`/api/v1/projects/${projectId}/command-actions/cleanup`, data),
};
