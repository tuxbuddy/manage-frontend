// ==================== 存储节点 / 分发 ====================
//
// issue #1 从 api.ts 拆出：仓库存储节点（worker 接入/探活/注册）与
// 仓库 → 节点的分发。
import { del, get, post } from './client';

export interface StorageNode {
  id: number;
  project_id: number;
  name: string;
  kind: string;
  base_url: string;
  root_path: string;
  status: string;
  message: string;
  last_probe_at?: number;
  // 节点组件版本与最近心跳：由 repository-node worker 心跳上报（见 HeartbeatNode），
  // local 节点没有 worker，二者恒为空，界面显示 '-'。
  worker_version?: string;
  last_heartbeat_at?: string | number;
  created_at: number;
}

export interface StorageNodeAccess {
  node_id: number;
  node_name: string;
  kind: string;
  server_url: string;
  token?: string;
  root_path: string;
  enroll_url: string;
  install_command: string;
  upgrade_command: string;
}

// 仓库节点页展开一个节点：仓库分发 / 空间检查 / 最近任务（对齐原版 nodes.vue 的三张子表）。
export interface StorageNodeOverview {
  node_id: number;
  repositories: Array<{
    repository_id: number;
    name: string;
    package_format: string;
    arch: string;
    status: string;
    revision_id: number;
    updated_at: number;
  }>;
  preflights: Array<{
    id: number;
    repository_id: number;
    repository_name: string;
    status: string;
    detail: string;
    created_at: number;
  }>;
  tasks: Array<{
    id: number;
    repository_id: number;
    repository_name: string;
    type: string;
    status: string;
    progress: number;
    message: string;
    created_at: number;
    started_at?: number;
    finished_at?: number;
  }>;
}

export const storageNodeApi = {
  list: (projectId: number) => get<{ list: StorageNode[] }>(`/api/v1/projects/${projectId}/storage-nodes`),
  overview: (projectId: number, nodeId: number) =>
    get<StorageNodeOverview>(`/api/v1/projects/${projectId}/storage-nodes/${nodeId}/overview`),
  // 手动注册：轮换接入令牌并返回安装/升级指令。
  register: (nodeId: number, rotate = true) =>
    post<{ access: StorageNodeAccess; rotated: boolean }>(`/api/v1/storage-nodes/${nodeId}/register`, { rotate }),
  install: (nodeId: number) =>
    post<{ access: StorageNodeAccess }>(`/api/v1/storage-nodes/${nodeId}/install`),
  upgrade: (nodeId: number) =>
    post<{ access: StorageNodeAccess }>(`/api/v1/storage-nodes/${nodeId}/upgrade`),
  create: (projectId: number, data: { name: string; kind: string; base_url?: string; root_path?: string }) =>
    post<{ node: StorageNode; token?: string }>(`/api/v1/projects/${projectId}/storage-nodes`, data),
  probe: (nodeId: number) => post<{ node: StorageNode }>(`/api/v1/storage-nodes/${nodeId}/probe`),
  remove: (nodeId: number) => del<{ ok: boolean }>(`/api/v1/storage-nodes/${nodeId}`),
  distribute: (repositoryId: number, data: { node_id: number; revision?: string }) =>
    post<{ distribution: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/storage-distributions`, data),
  listDistributions: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/storage-distributions`),
};
