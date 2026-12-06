// manage-service API 客户端：独立于旧控制面的请求封装与令牌存储。
//
// 约定：
//   - 后端响应统一为 { code, message, data }；code === 0 成功；
//   - 令牌放在 localStorage，键名 manage_token（与旧控制面 token 完全隔离）；
//   - 401 / code 1002 时清理令牌并跳转 /manage/login。
import axios from 'axios';

const TOKEN_KEY = 'manage_token';
const USER_KEY = 'manage_user';

const BASE_URL = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVICE_API ?? '').replace(/\/$/, '');

export interface ManageUser {
  id: number;
  username: string;
  display_name: string;
  is_super_admin: boolean;
  status: number;
  created_at: number;
}

export interface Project {
  id: number;
  name: string;
  en_name: string;
  description: string;
  owner_id: number;
  my_role: string;
  member_count: number;
  created_at: number;
  updated_at: number;
}

export interface ProjectMember {
  user_id: number;
  username: string;
  display_name: string;
  role: string;
  joined_at: number;
}

export interface Agent {
  id: number;
  agent_uuid: string;
  project_id: number;
  cluster_id: number;
  asset_id: string;
  sn: string;
  hostname: string;
  ip: string;
  mac: string;
  os_name: string;
  os_family: string;
  os_version_id: string;
  os_kernel: string;
  arch: string;
  server_sub_type: string;
  agent_installed: boolean;
  maintainer: string;
  maintainer_bak: string;
  cpu_count: number;
  memory_kb: number;
  disk_kb: number;
  business_level1: string;
  business_level2: string;
  business_level3: string;
  department: string;
  operation_product: string;
  agent_version: string;
  status: string;
  online: string;
  registered_at: number;
  last_seen_at: number;
  created_at: number;
  updated_at: number;
}

export interface PageData<T> {
  list: T[];
  total: number;
  page: number;
  page_size: number;
}

interface Envelope<T> {
  code: number;
  message: string;
  data?: T;
  trace_id?: string;
}

export const manageSession = {
  token: (): string => localStorage.getItem(TOKEN_KEY) || '',
  user: (): ManageUser | null => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as ManageUser) : null;
    } catch {
      return null;
    }
  },
  save(token: string, user: ManageUser): void {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
};

function redirectToLogin(): void {
  if (!window.location.hash.startsWith('#/manage/login')) {
    window.location.hash = '#/manage/login';
  }
}

const http = axios.create({ baseURL: BASE_URL, timeout: 20000 });

http.interceptors.request.use((config) => {
  const token = manageSession.token();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (response) => {
    const body = response.data as Envelope<unknown>;
    if (body && typeof body.code === 'number' && body.code !== 0) {
      if (body.code === 1002) {
        manageSession.clear();
        redirectToLogin();
      }
      return Promise.reject(new Error(body.message || '请求失败'));
    }
    return body?.data as never;
  },
  (error) => {
    const status = error?.response?.status;
    const message = error?.response?.data?.message || error?.message || '网络错误';
    if (status === 401) {
      manageSession.clear();
      redirectToLogin();
    }
    return Promise.reject(new Error(message));
  },
);

// 响应拦截器已把 data 解包出来，这里收窄类型。
function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  return http.get(url, { params }) as unknown as Promise<T>;
}
function post<T>(url: string, data?: unknown): Promise<T> {
  return http.post(url, data ?? {}) as unknown as Promise<T>;
}
function patch<T>(url: string, data?: unknown): Promise<T> {
  return http.patch(url, data ?? {}) as unknown as Promise<T>;
}
function put<T>(url: string, data?: unknown): Promise<T> {
  return http.put(url, data ?? {}) as unknown as Promise<T>;
}
function del<T>(url: string): Promise<T> {
  return http.delete(url) as unknown as Promise<T>;
}

export const manageApi = {
  login: (username: string, password: string) =>
    post<{ token: string; user: ManageUser }>('/api/v1/auth/login', { username, password }),
  me: () => get<{ user: ManageUser }>('/api/v1/auth/me'),
  changePassword: (oldPassword: string, newPassword: string) =>
    post<{ ok: boolean }>('/api/v1/auth/password', { old_password: oldPassword, new_password: newPassword }),

  listUsers: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<ManageUser>>('/api/v1/users', params as Record<string, unknown>),
  createUser: (data: { username: string; password: string; display_name?: string; is_super_admin?: boolean }) =>
    post<{ user: ManageUser }>('/api/v1/users', data),
  updateUser: (id: number, data: { username?: string; display_name?: string; is_super_admin?: boolean; status?: number }) =>
    patch<{ user: ManageUser }>(`/api/v1/users/${id}`, data),
  deleteUser: (id: number) => del<{ ok: boolean }>(`/api/v1/users/${id}`),
  resetUserPassword: (id: number, newPassword: string) =>
    post<{ ok: boolean }>(`/api/v1/users/${id}/password`, { new_password: newPassword }),

  listProjects: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<Project>>('/api/v1/projects', params as Record<string, unknown>),
  createProject: (data: { name: string; en_name?: string; description?: string }) =>
    post<{ project: Project }>('/api/v1/projects', data),
  updateProject: (id: number, data: { name?: string; description?: string }) =>
    patch<{ project: Project }>(`/api/v1/projects/${id}`, data),
  deleteProject: (id: number) => del<{ ok: boolean }>(`/api/v1/projects/${id}`),
  listMembers: (id: number) => get<{ list: ProjectMember[] }>(`/api/v1/projects/${id}/members`),
  addMember: (id: number, data: { user_id: number; role: string }) =>
    post<{ member: ProjectMember }>(`/api/v1/projects/${id}/members`, data),

  listAgents: (params: { page?: number; page_size?: number; status?: string; keyword?: string }) =>
    get<PageData<Agent>>('/api/v1/agents', params as Record<string, unknown>),
  updateAgentStatus: (id: number, status: 'allowed' | 'blocked') =>
    patch<{ agent: Agent }>(`/api/v1/agents/${id}/status`, { status }),
};

export interface Repository {
  id: number;
  project_id: number;
  name: string;
  package_format: string;
  arch: string;
  mirror_path: string;
  description: string;
  status: string;
  source_count: number;
  created_at: number;
  updated_at: number;
}

export interface UpstreamSource {
  id: number;
  repository_id: number;
  name: string;
  url: string;
  enabled: boolean;
  created_at: number;
}

export interface RepositoryPackage {
  id: number;
  repository_id: number;
  name: string;
  version: string;
  release: string;
  arch: string;
  location: string;
  checksum_type: string;
  checksum: string;
  size: number;
  summary: string;
}

export interface RepositoryTask {
  id: number;
  repository_id: number;
  type: string;
  status: string;
  summary: string;
  total: number;
  succeeded: number;
  failed: number;
  created_at: number;
  finished_at: number;
}

export interface RepositoryRevision {
  id: number;
  repository_id: number;
  revision_key: string;
  status: string;
  package_format: string;
  package_count: number;
  signed?: boolean;
  signing_key_id?: string;
  signing_key_name?: string;
  metadata_sha256: string;
  manifest_sha256: string;
  created_at: number;
}

export interface NodeConfigFile {
  path: string;
  content: string;
  mode: string;
}

export interface NodeConfig {
  repository_id: number;
  repository_name: string;
  package_format: string;
  arch: string;
  revision: string;
  revision_url: string;
  signed?: boolean;
  gpg_key_path?: string;
  gpg_key?: string;
  files: NodeConfigFile[];
  commands: string[];
}

export interface RepositoryDistribution {
  id: number;
  repository_id: number;
  revision_id: number;
  revision_key: string;
  agent_id: number;
  agent_hostname: string;
  status: string;
  message?: string;
  created_at: number;
  updated_at: number;
}

export const repositoryApi = {
  list: (projectId: number, params: { page?: number; page_size?: number; package_format?: string; keyword?: string }) =>
    get<PageData<Repository>>(`/api/v1/projects/${projectId}/repositories`, params as Record<string, unknown>),
  create: (projectId: number, data: { name: string; package_format: string; arch: string; mirror_path: string; description?: string }) =>
    post<{ repository: Repository }>(`/api/v1/projects/${projectId}/repositories`, data),
  update: (id: number, data: { name?: string; description?: string; status?: string }) =>
    patch<{ repository: Repository }>(`/api/v1/repositories/${id}`, data),
  listSources: (id: number) => get<{ list: UpstreamSource[] }>(`/api/v1/repositories/${id}/sources`),
  createSource: (id: number, data: { name: string; url: string }) =>
    post<{ source: UpstreamSource }>(`/api/v1/repositories/${id}/sources`, data),
  triggerCheck: (id: number) => post<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/checks`),
  triggerSync: (id: number) => post<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/sync`),
  listPackages: (id: number, params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<RepositoryPackage>>(`/api/v1/repositories/${id}/packages`, params as Record<string, unknown>),
  listTasks: (id: number, params: { page?: number; page_size?: number }) =>
    get<PageData<RepositoryTask>>(`/api/v1/repositories/${id}/tasks`, params as Record<string, unknown>),
  publish: (id: number) => post<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/publish`),
  listRevisions: (id: number, params: { page?: number; page_size?: number }) =>
    get<PageData<RepositoryRevision>>(`/api/v1/repositories/${id}/revisions`, params as Record<string, unknown>),
  getNodeConfig: (id: number, revision?: string) =>
    get<{ config: NodeConfig }>(`/api/v1/repositories/${id}/node-config`, revision ? { revision } : undefined),
  createDistribution: (id: number, data: { agent_ids: number[]; revision?: string }) =>
    post<{ list: RepositoryDistribution[] }>(`/api/v1/repositories/${id}/distributions`, data),
  listDistributions: (id: number, params: { page?: number; page_size?: number }) =>
    get<PageData<RepositoryDistribution>>(`/api/v1/repositories/${id}/distributions`, params as Record<string, unknown>),
};

// ==================== 命令助手 ====================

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
};

// ==================== 实例 / 集群 / 清单 ====================

export interface Cluster {
  id: number;
  project_id: number;
  name: string;
  description: string;
  agent_count: number;
  created_at: number;
  updated_at: number;
}

export interface ProjectOverview {
  project_id: number;
  machine_count: number;
  physical_machine_count: number;
  virtual_machine_count: number;
  online_count: number;
  offline_count: number;
  agent_installed_count: number;
  agent_missing_count: number;
  blocked_count: number;
  cluster_count: number;
  repository_count: number;
  status_count: Record<string, number>;
}

export interface InventoryPackage {
  id: number;
  agent_id: number;
  name: string;
  version: string;
  release: string;
  arch: string;
  source: string;
  collected_at: number;
}

export interface InventoryView {
  agent_id: number;
  packages: InventoryPackage[];
  patches: Array<{ id: number; agent_id: number; kernel: string; name: string; status: string }>;
  plugins: Array<{ id: number; agent_id: number; name: string; version: string; status: string }>;
  system_args: Array<{ id: number; agent_id: number; name: string; value: string }>;
}

export const instanceApi = {
  listClusters: (projectId: number) => get<{ list: Cluster[] }>(`/api/v1/projects/${projectId}/clusters`),
  createCluster: (projectId: number, data: { name: string; description?: string }) =>
    post<{ cluster: Cluster }>(`/api/v1/projects/${projectId}/clusters`, data),
  updateCluster: (clusterId: number, data: { name?: string; description?: string }) =>
    patch<{ cluster: Cluster }>(`/api/v1/clusters/${clusterId}`, data),
  deleteCluster: (clusterId: number) => del<{ ok: boolean }>(`/api/v1/clusters/${clusterId}`),
  overview: (projectId: number) => get<ProjectOverview>(`/api/v1/projects/${projectId}/overview`),
  listInstances: (projectId: number, params: { page?: number; page_size?: number; status?: string; keyword?: string }) =>
    get<PageData<Agent>>(`/api/v1/projects/${projectId}/instances`, params as Record<string, unknown>),
  updateAsset: (agentId: number, data: Record<string, unknown>) =>
    patch<{ agent: Agent }>(`/api/v1/agents/${agentId}/asset`, data),
  remove: (agentId: number) => del<{ ok: boolean }>(`/api/v1/agents/${agentId}`),
  batchRemove: (projectId: number, agentIds: number[]) =>
    post<{ deleted: number }>(`/api/v1/projects/${projectId}/agents/batch-delete`, { agent_ids: agentIds }),
  importAgents: (projectId: number, agents: Array<Record<string, unknown>>) =>
    post<{ created: number; list: Agent[]; failures: Array<{ index: number; error: string }> }>(
      `/api/v1/projects/${projectId}/agents/import`, { agents }),
  inventory: (agentId: number) => get<InventoryView>(`/api/v1/agents/${agentId}/inventory`),
  packages: (agentId: number, keyword?: string) =>
    get<{ list: InventoryPackage[] }>(`/api/v1/agents/${agentId}/packages`, keyword ? { keyword } : undefined),
  exportUrl: (projectId: number) => `/api/v1/projects/${projectId}/agents/export?format=csv`,
};

// ==================== 运维任务 ====================

export interface OpsTarget {
  id: number;
  task_id: number;
  agent_id: number;
  hostname: string;
  ip: string;
  status: string;
  message: string;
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
}

export const opsApi = {
  create: (projectId: number, data: { action: string; agent_ids: number[]; payload?: Record<string, unknown> }) =>
    post<{ task: OpsTask }>(`/api/v1/projects/${projectId}/ops-tasks`, data),
  list: (projectId: number, params: { page?: number; page_size?: number; status?: string; action?: string }) =>
    get<PageData<OpsTask>>(`/api/v1/projects/${projectId}/ops-tasks`, params as Record<string, unknown>),
  get: (taskId: number) => get<{ task: OpsTask }>(`/api/v1/ops-tasks/${taskId}`),
  cancel: (taskId: number) => post<{ task: OpsTask }>(`/api/v1/ops-tasks/${taskId}/cancel`),
  retry: (taskId: number) => post<{ task: OpsTask }>(`/api/v1/ops-tasks/${taskId}/retry`),
};

// ==================== 物料 ====================

export interface Artifact {
  id: number;
  name: string;
  filename: string;
  md5: string;
  sha256: string;
  size: number;
  content_type: string;
  created_by: number;
  created_name: string;
  created_at: number;
}

export interface ArtifactUpload {
  id: number;
  name: string;
  filename: string;
  size: number;
  chunk_size: number;
  total_chunks: number;
  status: string;
  created_at: number;
  updated_at: number;
}

export const artifactApi = {
  list: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<Artifact>>('/api/v1/artifacts', params as Record<string, unknown>),
  upload: (file: File, name?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    return http.post('/api/v1/artifacts', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }) as unknown as Promise<{ artifact: Artifact }>;
  },
  remove: (id: number) => del<{ ok: boolean }>(`/api/v1/artifacts/${id}`),
  downloadUrl: (id: number) => `/api/v1/artifacts/${id}/download`,
  beginUpload: (data: { name?: string; filename: string; size: number; chunk_size?: number }) =>
    post<{ upload: ArtifactUpload }>('/api/v1/artifacts/uploads', data),
  putChunk: (uploadId: number, index: number, data: Blob) =>
    http.put(`/api/v1/artifacts/uploads/${uploadId}/chunks/${index}`, data, {
      headers: { 'Content-Type': 'application/octet-stream' },
    }) as unknown as Promise<{ upload: ArtifactUpload }>,
  completeUpload: (uploadId: number, name?: string) =>
    post<{ artifact: Artifact }>(`/api/v1/artifacts/uploads/${uploadId}/complete`, { name }),
  abortUpload: (uploadId: number) => del<{ ok: boolean }>(`/api/v1/artifacts/uploads/${uploadId}`),
};

// ==================== 指标 ====================

export interface MetricSample {
  id: number;
  agent_id: number;
  metric: string;
  value: number;
  tags: string;
  ts: number;
}

export const metricApi = {
  query: (projectId: number, params: { agent_id?: number; metric?: string; from?: number; to?: number; limit?: number }) =>
    get<{ list: MetricSample[] }>(`/api/v1/projects/${projectId}/metrics`, params as Record<string, unknown>),
  names: (projectId: number) => get<{ list: string[] }>(`/api/v1/projects/${projectId}/metrics/names`),
  latest: (agentId: number) => get<{ list: MetricSample[] }>(`/api/v1/agents/${agentId}/metrics/latest`),
};

// ==================== 审计 / 权限 ====================

export interface AuditLog {
  id: number;
  user_id: number;
  username: string;
  action: string;
  method: string;
  path: string;
  module_id: string;
  resource_type: string;
  resource_id: string;
  status: number;
  ip: string;
  user_agent: string;
  detail: string;
  created_at: number;
}

export interface MenuItem {
  name: string;
  path: string;
  icon?: string;
  children?: MenuItem[];
}

export const auditApi = {
  list: (params: { page?: number; page_size?: number; action?: string; path?: string; keyword?: string; user_id?: number }) =>
    get<PageData<AuditLog>>('/api/v1/audit/logs', params as Record<string, unknown>),
  browse: (path: string) => post<{ ok: boolean }>('/api/v1/audit/browse', { path }),
  menus: () => get<{ list: MenuItem[] }>('/api/v1/permissions/menus'),
  check: (path: string) => get<{ allowed: boolean }>('/api/v1/permissions/check', { path }),
  allow: () => get<{ list: string[] }>('/api/v1/permissions/allow'),
};

// ==================== 仓库扩展 ====================

export interface RepositoryTaskLog {
  id: number;
  level: string;
  message: string;
  created_at: number;
}

export const repositoryExtraApi = {
  remove: (id: number) => del<{ ok: boolean }>(`/api/v1/repositories/${id}`),
  syncAsync: (id: number) => post<{ queued: boolean }>(`/api/v1/repositories/${id}/sync-async`),
  publishAsync: (id: number) => post<{ queued: boolean }>(`/api/v1/repositories/${id}/publish-async`),
  updateSource: (repositoryId: number, sourceId: number, data: Record<string, unknown>) =>
    patch<{ source: UpstreamSource }>(`/api/v1/repositories/${repositoryId}/sources/${sourceId}`, data),
  removeSource: (repositoryId: number, sourceId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/sources/${sourceId}`),
  taskDetail: (repositoryId: number, taskId: number) =>
    get<{ task: RepositoryTask; logs: RepositoryTaskLog[] }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}`),
  cancelTask: (repositoryId: number, taskId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}/cancel`),
  retryTask: (repositoryId: number, taskId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}/retry`),
  getSchedule: (id: number) => get<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule`),
  upsertSchedule: (id: number, data: { interval_sec: number; enabled: boolean }) =>
    put<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule`, data),
  pauseSchedule: (id: number) => post<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule/pause`),
  resumeSchedule: (id: number) => post<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule/resume`),
  listGPGKeys: (id: number) => get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${id}/gpg-keys`),
  createGPGKey: (id: number, data: { name?: string; public_key: string }) =>
    post<{ key: Record<string, unknown> }>(`/api/v1/repositories/${id}/gpg-keys`, data),
  deleteGPGKey: (id: number, keyId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${id}/gpg-keys/${keyId}`),
  listQuarantine: (id: number) => get<{ list: RepositoryPackage[] }>(`/api/v1/repositories/${id}/quarantine`),
  quarantine: (id: number, packageId: number, reason?: string) =>
    post<{ ok: boolean }>(`/api/v1/repositories/${id}/packages/${packageId}/quarantine`, { reason }),
  release: (id: number, packageId: number) =>
    post<{ ok: boolean }>(`/api/v1/repositories/${id}/packages/${packageId}/release`),
  removePackage: (id: number, packageId: number) =>
    del<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/packages/${packageId}`),
  inventoryExportUrl: (id: number) => `/api/v1/repositories/${id}/inventory/export?format=csv`,
  install: (id: number, data: { agent_ids: number[]; packages: string[]; action?: string }) =>
    post<{ task: OpsTask }>(`/api/v1/repositories/${id}/package-install`, data),
};

// ==================== AI ====================

export interface AISession {
  id: number;
  title: string;
  project_id: number;
  created_at: number;
  updated_at: number;
}

export interface AIMessage {
  id: number;
  role: string;
  content: string;
  created_at: number;
}

export const aiApi = {
  config: () => get<{ configured: boolean; model: string }>('/api/v1/ai/config'),
  listSessions: () => get<{ list: AISession[] }>('/api/v1/ai/sessions'),
  createSession: (data: { project_id?: number; title?: string }) =>
    post<{ session: AISession }>('/api/v1/ai/sessions', data),
  searchSessions: (keyword: string) =>
    get<{ list: AISession[] }>('/api/v1/ai/sessions/search', { keyword }),
  cancelSession: (id: number) => post<{ cancelled: boolean }>(`/api/v1/ai/sessions/${id}/cancel`),
  getSession: (id: number) =>
    get<{ session: AISession; messages: AIMessage[] }>(`/api/v1/ai/sessions/${id}`),
  deleteSession: (id: number) => del<{ ok: boolean }>(`/api/v1/ai/sessions/${id}`),
  analyzeRepository: (repositoryId: number) =>
    post<{ session: AISession; answer: string }>(`/api/v1/repositories/${repositoryId}/ai-analysis`),
  chatStream: async (
    payload: { session_id: number; project_id?: number; title?: string; message: string },
    handlers: {
      onSession?: (id: number) => void;
      onDelta: (delta: string) => void;
      onError?: (message: string) => void;
    },
  ) => {
    const response = await fetch(`${BASE_URL}/api/v1/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${manageSession.token()}`,
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok || !response.body) {
      const text = await response.text();
      throw new Error(text || `HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let event = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (line.startsWith('event:')) {
          event = line.slice(6).trim();
          continue;
        }
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        try {
          const parsed = JSON.parse(data);
          if (event === 'session' && parsed.session_id) {
            handlers.onSession?.(parsed.session_id);
          } else if (event === 'error') {
            handlers.onError?.(parsed.error || 'AI 调用失败');
          } else if (parsed.delta) {
            handlers.onDelta(parsed.delta);
          }
        } catch {
          // ignore malformed keep-alive lines
        }
      }
    }
  },
};

// ==================== 存储节点 / 分发 / 业务层级 ====================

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
  created_at: number;
}

export const storageNodeApi = {
  list: (projectId: number) => get<{ list: StorageNode[] }>(`/api/v1/projects/${projectId}/storage-nodes`),
  create: (projectId: number, data: { name: string; kind: string; base_url?: string; root_path?: string }) =>
    post<{ node: StorageNode; token?: string }>(`/api/v1/projects/${projectId}/storage-nodes`, data),
  probe: (nodeId: number) => post<{ node: StorageNode }>(`/api/v1/storage-nodes/${nodeId}/probe`),
  remove: (nodeId: number) => del<{ ok: boolean }>(`/api/v1/storage-nodes/${nodeId}`),
  distribute: (repositoryId: number, data: { node_id: number; revision?: string }) =>
    post<{ distribution: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/storage-distributions`, data),
  listDistributions: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/storage-distributions`),
};

// ==================== 组织 / 业务层级 ====================

export interface BusinessNode {
  id: number;
  project_id: number;
  parent_id: number;
  level: number;
  name: string;
  responser: string;
  cluster_id: number;
}

export interface DepartmentNode {
  id: number;
  parent_id: number;
  level: number;
  name: string;
}

export const orgApi = {
  listBusiness: (projectId: number) =>
    get<{ list: BusinessNode[] }>(`/api/v1/projects/${projectId}/business-hierarchies`),
  createBusiness: (projectId: number, data: { name: string; parent_id?: number; level?: number; responser?: string; cluster_id?: number }) =>
    post<{ business: BusinessNode }>(`/api/v1/projects/${projectId}/business-hierarchies`, data),
  removeBusiness: (id: number) => del<{ ok: boolean }>(`/api/v1/business-hierarchies/${id}`),
  listDepartments: () => get<{ list: DepartmentNode[] }>('/api/v1/departments'),
  createDepartment: (data: { name: string; parent_id?: number; level?: number }) =>
    post<{ department: DepartmentNode }>('/api/v1/departments', data),
  removeDepartment: (id: number) => del<{ ok: boolean }>(`/api/v1/departments/${id}`),
};
