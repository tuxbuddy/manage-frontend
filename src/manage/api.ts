// manage-service API 客户端：独立于旧控制面的请求封装与会话管理。
//
// 约定：
//   - 后端响应统一为 { code, message, data }；code === 0 成功；
//   - 会话由 src/manage/auth.ts 统一管理（issue #3）：默认 storage 模式沿用
//     localStorage manage_token + Bearer 头；VITE_AUTH_MODE=cookie 切换为
//     HttpOnly Cookie / BFF 会话（credentials + CSRF 双提交），令牌不再落地前端；
//   - 401 / code 1002 时清理会话并跳转 /manage/login。
import axios from 'axios';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  AUTH_MODE,
  CSRF_HEADER_NAME,
  authFetchOptions,
  manageSession,
  readCsrfToken,
  type ManageUser,
} from './auth';

// 会话能力对外统一从 api.ts 出口（历史调用方 import 自这里），实现收敛到 auth.ts。
export { manageSession, AUTH_MODE, authFetchOptions, buildAuthHeaders, AUTH_FETCH_CREDENTIALS } from './auth';
export type { ManageUser } from './auth';

const BASE_URL = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVICE_API ?? '').replace(/\/$/, '');

export interface Project {
  id: number;
  name: string;
  en_name: string;
  organization: string;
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

function redirectToLogin(): void {
  if (!window.location.hash.startsWith('#/manage/login')) {
    window.location.hash = '#/manage/login';
  }
}

const http = axios.create({
  baseURL: BASE_URL,
  timeout: 20000,
  // cookie 模式：会话在 HttpOnly Cookie 里，跨域访问 manage-service 时必须携带。
  // 同源（BFF）部署下该开关无副作用；storage 模式保持 axios 默认。
  withCredentials: AUTH_MODE === 'cookie',
});

/** 同一错误在 2 秒内只弹一次：一个页面常并发拉多个列表，5xx 会同时失败。 */
let lastToast = { text: '', at: 0 };
function toastOnce(text: string): boolean {
  const now = Date.now();
  if (lastToast.text === text && now - lastToast.at < 2000) return false;
  lastToast = { text, at: now };
  MessagePlugin.error(text);
  return true;
}

http.interceptors.request.use((config) => {
  if (AUTH_MODE === 'cookie') {
    // CSRF 双提交：回显非 HttpOnly 的 csrf_token Cookie（GET/HEAD 不需要）。
    const method = (config.method || 'get').toLowerCase();
    const csrf = readCsrfToken();
    if (csrf && method !== 'get' && method !== 'head') {
      config.headers[CSRF_HEADER_NAME] = csrf;
    }
    return config;
  }
  const token = manageSession.token();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (response) => {
    const body = response.data as Envelope<unknown>;
    if (body && typeof body === 'object' && 'code' in body && typeof body.code === 'number') {
      if (body.code !== 0) {
        if (body.code === 1002) {
          manageSession.clear();
          redirectToLogin();
        }
        return Promise.reject(new Error(body.message || '请求失败'));
      }
      return body.data as never;
    }
    // 文件下载（blob/arraybuffer）不是统一 envelope，原样返回。
    return body as never;
  },
  (error) => {
    const status = error?.response?.status;
    const message = error?.response?.data?.message || error?.message || '网络错误';
    const url = String(error?.config?.url || '');
    const isLogin = url.includes('/api/v1/auth/login');
    if (status === 401) {
      if (!isLogin) {
        manageSession.clear();
        redirectToLogin();
      }
    }
    const rejected = new Error(message) as Error & { notified?: boolean };
    if (!isLogin && status !== 401) {
      // 列表页原来把 5xx 吞成"暂无数据"，用户分不清"没有"和"加载失败"。
      // 这里统一提示一次，并给 Error 打标记，页面 catch 里的提示会自动让位。
      if (status >= 500) {
        rejected.notified = toastOnce(`服务暂时不可用（HTTP ${status}），请稍后重试`);
      } else if (!error?.response) {
        const isTimeout =
          error?.code === 'ECONNABORTED' || String(error?.message || '').toLowerCase().includes('timeout');
        rejected.notified = toastOnce(
          isTimeout ? '请求超时（超过 20 秒），请稍后重试' : '网络异常，请检查网络后重试',
        );
      }
    }
    return Promise.reject(rejected);
  },
);

// 响应拦截器已把 data 解包出来，这里收窄类型。
function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  return http.get(url, { params }) as unknown as Promise<T>;
}
function post<T>(url: string, data?: unknown, config?: { timeout?: number }): Promise<T> {
  return http.post(url, data ?? {}, config) as unknown as Promise<T>;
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

// downloadFile 用带鉴权的请求下载文件，避免 <a href> 直链丢失凭据
// （storage 模式为 Authorization 头，cookie 模式为 HttpOnly Cookie）。
export async function downloadFile(url: string, filename: string): Promise<void> {
  const blob = (await http.get(url, { responseType: 'blob' })) as unknown as Blob;
  const objectURL = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectURL;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectURL);
}

export const manageApi = {
  login: (username: string, password: string) =>
    // storage 模式返回 { token, user }；cookie 模式令牌经 Set-Cookie 下发，
    // data.token 为空，前端不得持久化。
    post<{ token?: string; user: ManageUser }>('/api/v1/auth/login', { username, password }),
  /** 登出：cookie 模式必须调服务端吊销会话（否则复制的 Cookie 仍有效）；storage 模式仅本地清理。 */
  logout: (): Promise<{ ok: boolean }> =>
    AUTH_MODE === 'cookie' ? post<{ ok: boolean }>('/api/v1/auth/logout', {}) : Promise.resolve({ ok: true }),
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
  getProject: (id: number) => get<{ project: Project }>(`/api/v1/projects/${id}/profile`),
  createProject: (data: { name: string; en_name?: string; description?: string }) =>
    post<{ project: Project }>('/api/v1/projects', data),
  updateProject: (id: number, data: { name?: string; description?: string }) =>
    patch<{ project: Project }>(`/api/v1/projects/${id}`, data),
  updateProjectProfile: (id: number, data: { en_name?: string; organization?: string }) =>
    patch<{ project: Project }>(`/api/v1/projects/${id}/profile`, data),
  deleteProject: (id: number) => del<{ ok: boolean }>(`/api/v1/projects/${id}`),
  listMembers: (id: number) => get<{ list: ProjectMember[] }>(`/api/v1/projects/${id}/members`),
  addMember: (id: number, data: { user_id: number; role: string }) =>
    post<{ member: ProjectMember }>(`/api/v1/projects/${id}/members`, data),
  // 移除成员只解除部门成员关系，不删除用户账号。
  removeMember: (id: number, userId: number) =>
    del<{ ok: boolean }>(`/api/v1/projects/${id}/members/${userId}`),

  listAgents: (params: { page?: number; page_size?: number; status?: string; keyword?: string }) =>
    get<PageData<Agent>>('/api/v1/agents', params as Record<string, unknown>),
  updateAgentStatus: (id: number, status: 'allowed' | 'blocked') =>
    patch<{ agent: Agent }>(`/api/v1/agents/${id}/status`, { status }),
  agentConnection: (id: number) => get<{ connected: boolean }>(`/api/v1/agents/${id}/connection`),
  kickAgent: (id: number) => post<{ ok: boolean }>(`/api/v1/agents/${id}/kick`),
};

export const favoriteApi = {
  list: () => get<{ list: Array<{ page_key: string; value: unknown }> }>('/api/v1/favorites'),
  upsert: (pageKey: string, value: unknown) =>
    put<{ ok: boolean }>('/api/v1/favorites', { page_key: pageKey, value }),
  remove: (pageKey: string) =>
    del<{ ok: boolean }>(`/api/v1/favorites?page_key=${encodeURIComponent(pageKey)}`),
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
  system_product?: string;
  product_version?: string;
  type?: string;
  gpg_policy?: string;
  sync_mode?: string;
  bandwidth_limit_bytes?: number;
  max_parallel_downloads?: number;
  metadata_signing_key_ref?: string;
  allow_upload?: boolean;
  primary_storage_node_id?: string;
  // 列表聚合（后端 repository_stats 提供）。
  package_count?: number;
  content_bytes?: number;
  last_sync_at?: string;
  published_revision?: string;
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
  // 包来源：sync（同步自上游）/ upload（手动上传）。原版仓库详情的「来源」列。
  origin?: string;
  // 入库时间（epoch 秒）；历史数据没有值，接口返回 0，界面显示 '-'。
  created_at?: number;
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
  // 原版任务总览的「执行节点 / 失败摘要」。
  storage_node_id?: number;
  storage_node_name?: string;
  failure_summary?: string;
  // 原版任务总览的「开始时间 / 触发方式」。
  started_at?: number;
  trigger?: string;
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
  // 按 id 单查：详情页直接打开/刷新时 URL 上没有 project_id，不能依赖列表接口。
  get: (id: number) => get<{ repository: Repository }>(`/api/v1/repositories/${id}`),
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
  gcRevisions: (id: number) => post<{ removed: number }>(`/api/v1/repositories/${id}/revisions/gc`),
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
  preview: (projectId: number, commandId: number, params: Record<string, string>) =>
    post<{ command_line: string; timeout_sec: number }>(
      `/api/v1/projects/${projectId}/commands/${commandId}/preview`, { params }),
  // 归档清理：只删终态记录，dry_run 默认 true（先看数再删）。
  cleanupActions: (projectId: number, data: CleanupPayload) =>
    post<CleanupResult>(`/api/v1/projects/${projectId}/command-actions/cleanup`, data),
};

// ==================== 实例 / 集群 / 清单 ====================

export interface Cluster {
  id: number;
  project_id: number;
  name: string;
  description: string;
  agent_count: number;
  // 原版环境列表「创建人」列。
  created_by?: number;
  creator_name?: string;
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

export interface InventoryPlugin {
  id: number;
  agent_id: number;
  name: string;
  version: string;
  status: string;
  description: string;
  enabled: boolean;
  cron: string;
  run_on_boot: boolean;
  running: boolean;
  pid: number;
  last_run_at?: number;
  last_exit_code?: number;
  last_message: string;
  collected_at: number;
}

export interface ProjectPlugin extends InventoryPlugin {
  project_id: number;
  hostname: string;
  ip: string;
}

export interface InventoryPatch {
  id: number;
  agent_id: number;
  kernel: string;
  name: string;
  status: string;
  size?: number;
  load_count?: number;
  dependencies?: string;
  offset?: string;
  collected_at?: number;
}

export interface InventoryView {
  agent_id: number;
  packages: InventoryPackage[];
  patches: InventoryPatch[];
  plugins: InventoryPlugin[];
  system_args: Array<{ id: number; agent_id: number; name: string; value: string }>;
  // 主机资产四类（原版主机详情页签）；老 agent 不上报时为空数组。
  users?: InventoryUser[];
  nics?: InventoryNIC[];
  disks?: InventoryDisk[];
  pci?: InventoryPCIDevice[];
}

export interface InventoryUser {
  id: number;
  agent_id: number;
  name: string;
  uid: string;
  gid: string;
  group: string;
  home: string;
  shell: string;
  last_login?: string;
  collected_at?: number;
}

export interface InventoryNIC {
  id: number;
  agent_id: number;
  name: string;
  mac: string;
  mtu: number;
  state: string;
  ips: string;
  collected_at?: number;
}

export interface InventoryDisk {
  id: number;
  agent_id: number;
  device: string;
  mount_point: string;
  filesystem: string;
  total_bytes: number;
  used_bytes: number;
  avail_bytes: number;
  collected_at?: number;
}

export interface InventoryPCIDevice {
  id: number;
  agent_id: number;
  slot: string;
  type: string;
  vendor: string;
  collected_at?: number;
}

export interface PluginDatum {
  id: number;
  agent_id: number;
  plugin: string;
  version: string;
  group_name: string;
  metric_name: string;
  num_value?: number;
  str_value?: string;
  tags: string;
  ts: number;
}

export interface PluginGroup {
  plugin: string;
  group_name: string;
  count: number;
  last_ts: string;
}

export const instanceApi = {
  get: (agentId: number) => get<{ agent: Agent }>(`/api/v1/agents/${agentId}`),
  listClusters: (projectId: number) => get<{ list: Cluster[] }>(`/api/v1/projects/${projectId}/clusters`),
  createCluster: (projectId: number, data: { name: string; description?: string }) =>
    post<{ cluster: Cluster }>(`/api/v1/projects/${projectId}/clusters`, data),
  updateCluster: (clusterId: number, data: { name?: string; description?: string }) =>
    patch<{ cluster: Cluster }>(`/api/v1/clusters/${clusterId}`, data),
  deleteCluster: (clusterId: number) => del<{ ok: boolean }>(`/api/v1/clusters/${clusterId}`),
  overview: (projectId: number) => get<ProjectOverview>(`/api/v1/projects/${projectId}/overview`),
  // 筛选维度彼此独立：status=准入状态(allowed/blocked)，online_state=设备在线状态(online/offline)，
  // server_sub_type=设备类型(physical/virtual)，asset_id=固资编号，keyword=IP/主机名/MAC。
  listInstances: (projectId: number,
    params: { page?: number; page_size?: number; status?: string; keyword?: string; cluster_id?: number; os_name?: string; os_kernel?: string; asset_id?: string; server_sub_type?: string; online_state?: string }) =>
    get<PageData<Agent>>(`/api/v1/projects/${projectId}/instances`, params as Record<string, unknown>),
  quickSearch: (keyword: string) =>
    get<{ list: Agent[] }>('/api/v1/instances/quick-search', { keyword }),
  updateAsset: (agentId: number, data: Record<string, unknown>) =>
    patch<{ agent: Agent }>(`/api/v1/agents/${agentId}/asset`, data),
  remove: (agentId: number) => del<{ ok: boolean }>(`/api/v1/agents/${agentId}`),
  batchRemove: (projectId: number, agentIds: number[]) =>
    post<{ deleted: number }>(`/api/v1/projects/${projectId}/agents/batch-delete`, { agent_ids: agentIds }),
  importAgents: (projectId: number, agents: Array<Record<string, unknown>>) =>
    post<{ created: number; list: Agent[]; failures: Array<{ index: number; error: string }> }>(
      `/api/v1/projects/${projectId}/agents/import`, { agents }),
  importClusterMappings: (projectId: number,
    data: { cluster_id: number; instances: Array<{ agent_uuid?: string; ip?: string; asset_id?: string }> }) =>
    post<{ assigned: number; failures: string[] }>(
      `/api/v1/projects/${projectId}/cluster-instance-mappings/import`, data),
  inventory: (agentId: number) => get<InventoryView>(`/api/v1/agents/${agentId}/inventory`),
  pluginGroups: (agentId: number) =>
    get<{ list: PluginGroup[] }>(`/api/v1/agents/${agentId}/plugin-groups`),
  pluginData: (agentId: number,
    params: { plugin?: string; group?: string; keyword?: string; latest?: boolean; limit?: number }) =>
    get<{ list: PluginDatum[] }>(`/api/v1/agents/${agentId}/plugin-data`, {
      ...params,
      latest: params.latest ? 1 : undefined,
    } as Record<string, unknown>),
  packages: (agentId: number, keyword?: string) =>
    get<{ list: InventoryPackage[] }>(`/api/v1/agents/${agentId}/packages`, keyword ? { keyword } : undefined),
  listIPs: (agentId: number) =>
    get<{ list: Array<{ id: number; agent_id: number; ip: string; is_primary: boolean; created_at: string }> }>(
      `/api/v1/agents/${agentId}/ips`),
  addIP: (agentId: number, data: { ip: string; is_primary?: boolean }) =>
    post<{ ip: { id: number; ip: string; is_primary: boolean } }>(`/api/v1/agents/${agentId}/ips`, data),
  removeIP: (agentId: number, mappingId: number) =>
    del<{ ok: boolean }>(`/api/v1/agents/${agentId}/ips/${mappingId}`),
  agentPlugins: (agentId: number) => get<{ list: InventoryPlugin[] }>(`/api/v1/agents/${agentId}/plugins`),
  projectPlugins: (projectId: number) =>
    get<{ list: ProjectPlugin[] }>(`/api/v1/projects/${projectId}/plugins`),
  pluginAction: (agentId: number, plugin: string, action: string, extra?: Record<string, unknown>) =>
    post<{ task: OpsTask }>(`/api/v1/agents/${agentId}/plugins/actions`, { plugin, action, ...extra }),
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
  list: (params: { page?: number; page_size?: number; action?: string; path?: string; keyword?: string; user_id?: number; from?: string; to?: string }) =>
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
  // 批量创建/更新：按 mirror_path 匹配已有仓库（对应原版「批量 Repo 配置」）。
  batchApply: (projectId: number, items: Array<Record<string, unknown>>) =>
    post<{ list: Repository[]; failures: Array<{ index: number; error: string }> }>(
      `/api/v1/projects/${projectId}/repositories/batch-apply`, { items }),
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

export interface LegacyAISession {
  id: number;
  title: string;
  project_id: number;
  created_at: number;
  updated_at: number;
}

export interface LegacyAIAttachment {
  id: number;
  session_id: number;
  message_id: number;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  created_at: number;
}

export interface LegacyAIMessage {
  id: number;
  role: string;
  content: string;
  created_at: number;
  attachments?: LegacyAIAttachment[];
}

export const aiLegacyApi = {
  config: () => get<{ configured: boolean; model: string }>('/api/v1/ai/config'),
  listSessions: () => get<{ list: LegacyAISession[] }>('/api/v1/ai/sessions'),
  createSession: (data: { project_id?: number; title?: string }) =>
    post<{ session: LegacyAISession }>('/api/v1/ai/sessions', data),
  searchSessions: (keyword: string) =>
    get<{ list: LegacyAISession[] }>('/api/v1/ai/sessions/search', { keyword }),
  cancelSession: (id: number) => post<{ cancelled: boolean }>(`/api/v1/ai/sessions/${id}/cancel`),
  getSession: (id: number) =>
    get<{ session: LegacyAISession; messages: LegacyAIMessage[] }>(`/api/v1/ai/sessions/${id}`),
  summary: (id: number) =>
    get<{ session: LegacyAISession; message_count: number; last_message: string }>(
      `/api/v1/ai/sessions/${id}/summary`),
  suggestions: () => get<{ list: string[] }>('/api/v1/ai/suggestions'),
  deleteSession: (id: number) => del<{ ok: boolean }>(`/api/v1/ai/sessions/${id}`),
  uploadAttachment: (sessionId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return http.post(`/api/v1/ai/sessions/${sessionId}/attachments`, form) as unknown as Promise<{
      attachment: LegacyAIAttachment;
    }>;
  },
  listAttachments: (sessionId: number) =>
    get<{ list: LegacyAIAttachment[] }>(`/api/v1/ai/sessions/${sessionId}/attachments`),
  deleteAttachment: (attachmentId: number) =>
    del<{ ok: boolean }>(`/api/v1/ai/attachments/${attachmentId}`),
  downloadAttachment: async (attachmentId: number): Promise<Blob> => {
    const response = await http.get(`/api/v1/ai/attachments/${attachmentId}/download`, {
      responseType: 'blob',
    });
    return response as unknown as Blob;
  },
  // AI 分析由上游模型生成，单次调用 20~60s，必须放宽超时，否则会被全局 20s 打断。
  analyzeRepository: (repositoryId: number) =>
    post<{ session: LegacyAISession; answer: string }>(`/api/v1/repositories/${repositoryId}/ai-analysis`, {}, { timeout: 180000 }),
  chatStream: async (
    payload: {
      session_id: number;
      project_id?: number;
      title?: string;
      message: string;
      attachment_ids?: number[];
    },
    handlers: {
      onSession?: (id: number) => void;
      onDelta: (delta: string) => void;
      onError?: (message: string) => void;
    },
  ) => {
    const response = await fetch(`${BASE_URL}/api/v1/ai/chat`, {
      ...authFetchOptions({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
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

// ==================== 指标聚合 / 元数据 ====================

export interface MetricMeta {
  id: number;
  plugin_name: string;
  group_name: string;
  group_ch_name: string;
  metrics_name: string;
  metrics_ch_name: string;
  unit: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface MetricSeriesPoint {
  bucket: number;
  avg: number;
  min: number;
  max: number;
  sum: number;
  count: number;
}

export interface MetricTagMeta {
  id: number;
  plugin_name: string;
  metrics_name: string;
  convert_unit: string;
  tags: string;
  default_tag: string;
  default_tag_value: string;
}

export const metricMetaApi = {
  meta: (metric?: string) => get<{ list: MetricMeta[] }>('/api/v1/metrics/meta', metric ? { metric } : undefined),
  tagMeta: (metric?: string) =>
    get<{ list: MetricTagMeta[] }>('/api/v1/metrics/tag-meta', metric ? { metric } : undefined),
  saveMeta: (metric: string, data: Partial<MetricMeta>) =>
    put<{ meta: MetricMeta }>(`/api/v1/metrics/meta/${encodeURIComponent(metric)}`, data),
  series: (
    projectId: number,
    params: { agent_id?: number; metric?: string; from?: number; to?: number; step?: number; agg?: string },
  ) => get<{ list: MetricSeriesPoint[] }>(`/api/v1/projects/${projectId}/metrics/series`, params as Record<string, unknown>),
  tagValues: (
    projectId: number,
    params: { agent_id?: number; metric?: string; tag: string; from?: number; to?: number },
  ) => get<{ list: string[] }>(`/api/v1/projects/${projectId}/metrics/tags`, params as Record<string, unknown>),
};

// ==================== 实例统计 ====================

export interface KernelStat {
  kernel: string;
  count: number;
}

export interface BusinessCount {
  business_level1: string;
  business_level2: string;
  business_level3: string;
  count: number;
}

export const instanceStatsApi = {
  kernelStats: (projectId: number, params: { cluster_id?: number; kernel?: string }) =>
    get<{ list: KernelStat[] }>(`/api/v1/projects/${projectId}/cluster-kernel-stats`, params as Record<string, unknown>),
  businessCounts: (projectId: number, params: { level1?: string; level2?: string; level3?: string }) =>
    get<{ list: BusinessCount[] }>(`/api/v1/projects/${projectId}/business-instance-counts`, params as Record<string, unknown>),
};

// ==================== 仓库 AI / 节点物料 / 上传控制 ====================

export interface RepositoryUpload {
  id: number;
  repository_id: number;
  filename: string;
  name: string;
  version: string;
  release: string;
  arch: string;
  size: number;
  chunk_size: number;
  total_chunks: number;
  status: string;
}

export interface RepositoryAIAnalysis {
  id: number;
  repository_id: number;
  session_id: number;
  question: string;
  answer: string;
  feedback: string;
  rating: number;
  created_at: string;
}

export const repositoryAIApi = {
  // 同 analyzeRepository：仓库 AI 分析耗时明显超过默认 20s，单独放宽到 180s。
  analyze: (repositoryId: number) =>
    post<{ session: LegacyAISession; answer: string; analysis?: RepositoryAIAnalysis }>(
      `/api/v1/repositories/${repositoryId}/ai-analysis`,
      {},
      { timeout: 180000 },
    ),
  context: (repositoryId: number) =>
    get<{ context: string }>(`/api/v1/repositories/${repositoryId}/ai-context`),
  analyses: (repositoryId: number) =>
    get<{ list: RepositoryAIAnalysis[] }>(`/api/v1/repositories/${repositoryId}/ai-analyses`),
  feedback: (analysisId: number, data: { feedback: string; rating: number }) =>
    post<{ analysis: RepositoryAIAnalysis }>(`/api/v1/ai-analyses/${analysisId}/feedback`, data),
};

export interface NodeArtifact {
  id: number;
  repository_id: number;
  node_id: number;
  name: string;
  version: string;
  arch: string;
  filename: string;
  size: number;
  sha256: string;
  created_at: string;
}

export const repositoryContentApi = {
  beginUpload: (repositoryId: number, data: {
    filename: string; size: number; name?: string; version?: string; release?: string; arch?: string;
    chunk_size?: number;
  }) => post<{ upload: RepositoryUpload }>(`/api/v1/repositories/${repositoryId}/uploads`, data),
  putChunk: (repositoryId: number, uploadId: number, index: number, data: Blob) =>
    http.put(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/chunks/${index}`, data, {
      headers: { 'Content-Type': 'application/octet-stream' },
    }) as unknown as Promise<{ upload: RepositoryUpload }>,
  completeUpload: (repositoryId: number, uploadId: number) =>
    post<{ package: RepositoryPackage }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/complete`),
  abortUpload: (repositoryId: number, uploadId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}`),
  pauseUpload: (repositoryId: number, uploadId: number) =>
    post<{ upload: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/pause`),
  resumeUpload: (repositoryId: number, uploadId: number) =>
    post<{ upload: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/resume`),
  distribution: (repositoryId: number, distributionId: number) =>
    get<{ distribution: Record<string, unknown> }>(
      `/api/v1/repositories/${repositoryId}/distributions/${distributionId}`,
    ),
  distributionsExportUrl: (repositoryId: number) =>
    `/api/v1/repositories/${repositoryId}/distributions/export`,
  nodeArtifacts: (repositoryId: number) =>
    get<{ list: NodeArtifact[] }>(`/api/v1/repositories/${repositoryId}/node-artifacts`),
  uploadNodeArtifact: (repositoryId: number, form: FormData) =>
    http.post(`/api/v1/repositories/${repositoryId}/node-artifacts`, form) as unknown as Promise<{
      artifact: NodeArtifact;
    }>,
  deleteNodeArtifact: (repositoryId: number, artifactId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/node-artifacts/${artifactId}`),
  nodeArtifactDownloadUrl: (repositoryId: number, artifactId: number) =>
    `/api/v1/repositories/${repositoryId}/node-artifacts/${artifactId}/download`,
  previewInventory: (repositoryId: number, rows: Array<Record<string, unknown>>) =>
    post<{ total: number; matched: number; missing: Array<Record<string, unknown>>;
      updates: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/inventory/import/preview`, { rows }),
  confirmInventory: (repositoryId: number, rows: Array<Record<string, unknown>>, mode = 'missing') =>
    post<{ updated: number; missing: number }>(
      `/api/v1/repositories/${repositoryId}/inventory/import/confirm`, { rows, mode }),
  diagnosisDownloadUrl: (repositoryId: number, taskId: number) =>
    `/api/v1/repositories/${repositoryId}/tasks/${taskId}/diagnosis?download=1`,
  taskLogsUrl: (repositoryId: number, taskId: number) =>
    `/api/v1/repositories/${repositoryId}/tasks/${taskId}/logs/download`,
  taskLogs: (repositoryId: number, taskId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}/logs`),
  uploadChunks: (repositoryId: number, uploadId: number) =>
    get<{ upload: Record<string, unknown>; list: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/uploads/${uploadId}/chunks`),
  quarantineHistory: (repositoryId: number, limit = 200) =>
    get<{ list: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/quarantine/history`, { limit }),
  signingKeys: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/signing-keys`),
  nodeTasks: (repositoryId: number, limit = 100) =>
    get<{ list: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/node-tasks`, { limit }),
  validationReportUrl: (repositoryId: number) =>
    `/api/v1/repositories/${repositoryId}/validation-report?format=csv`,
};

// ==================== 仓库上游模板 / 过滤 / 预检 / 导入 ====================

export interface UpstreamProfile {
  id: number;
  project_id: number;
  name: string;
  system_product: string;
  product_version: string;
  channel: string;
  url_template: string;
  package_format: string;
  arch: string;
  include_packages: string;
  exclude_packages: string;
  description: string;
  enabled: boolean;
}

export const repositoryProfileApi = {
  list: (projectId: number) =>
    get<{ list: UpstreamProfile[] }>(`/api/v1/projects/${projectId}/upstream-profiles`),
  create: (projectId: number, data: Record<string, unknown>) =>
    post<{ profile: UpstreamProfile }>(`/api/v1/projects/${projectId}/upstream-profiles`, data),
  update: (profileId: number, data: Record<string, unknown>) =>
    patch<{ profile: UpstreamProfile }>(`/api/v1/upstream-profiles/${profileId}`, data),
  remove: (profileId: number) => del<{ ok: boolean }>(`/api/v1/upstream-profiles/${profileId}`),
  setFilters: (repositoryId: number, data: { include_packages: string; exclude_packages: string }) =>
    put<{ repository: Repository }>(`/api/v1/repositories/${repositoryId}/filters`, data),
  batchApply: (projectId: number, data: Record<string, unknown>) =>
    post<{ list: Repository[] }>(`/api/v1/projects/${projectId}/repositories/batch-apply`, data),
  preflight: (repositoryId: number, nodeId: number) =>
    post<{ record: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/preflight`, {
      node_id: nodeId,
    }),
  migrate: (repositoryId: number, nodeId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/migrate`, { node_id: nodeId }),
  syncRemote: (repositoryId: number, nodeId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/sync-remote`, { node_id: nodeId }),
  publishRemote: (repositoryId: number, nodeId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/publish-remote`, { node_id: nodeId }),
  enrollments: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/enrollments`),
  createEnrollment: (repositoryId: number, data: Record<string, unknown>) =>
    post<{ enrollment: Record<string, unknown>; token_value: string }>(
      `/api/v1/repositories/${repositoryId}/enrollments`, data),
  installSources: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/install-sources`),
  createInstallSource: (repositoryId: number, data: { name: string; url: string }) =>
    post<{ source: Record<string, unknown> }>(
      `/api/v1/repositories/${repositoryId}/install-sources`, data),
  deleteInstallSource: (repositoryId: number, sourceId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/install-sources/${sourceId}`),
  allowlists: (projectId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/projects/${projectId}/registration-allowlist`),
  createAllowlist: (projectId: number, data: { pattern: string; note?: string }) =>
    post<{ allowlist: Record<string, unknown> }>(
      `/api/v1/projects/${projectId}/registration-allowlist`, data),
  deleteAllowlist: (projectId: number, id: number) =>
    del<{ ok: boolean }>(`/api/v1/projects/${projectId}/registration-allowlist/${id}`),
};

// ==================== 用户权限覆盖 ====================

export interface UserPermission {
  user_id: number;
  path: string;
  actions: string;
}

export const userPermissionApi = {
  list: (userId: number) =>
    get<{ list: UserPermission[] }>(`/api/v1/users/${userId}/permissions`),
  // 控制面契约是 actions: []string（落库时逗号拼接），传字符串会整包解析失败。
  upsert: (userId: number, data: { path: string; actions?: string[] }) =>
    put<{ ok: boolean }>(`/api/v1/users/${userId}/permissions`, data),
  remove: (userId: number, path: string) =>
    del<{ ok: boolean }>(`/api/v1/users/${userId}/permissions?path=${encodeURIComponent(path)}`),
};

// ==================== AI 助手（ai-service，/api/v2/ai）====================
//
// ai-service 独立部署（控制台经 Nginx /ai/ 反代），信封为 { code, msg, data }；
// JWT 与 manage-service 共用同一密钥签发，直接透传 manage_token。

export interface AISession {
  session_id: string;
  user_id?: string;
  user_full_name?: string;
  summary?: string;
  status?: number;
  created_at?: string;
  updated_at?: string;
}

export interface AIMessage {
  id: number;
  session_id?: string;
  message_id?: string;
  role: string;
  content: string;
  reasoning?: string;
  timestamp?: number;
}

const AI_BASE = `${BASE_URL}/ai/api/v2/ai`;

async function aiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${AI_BASE}${path}`, {
    ...authFetchOptions({
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    }),
  });
  const text = await response.text();
  let parsed: { code?: number; msg?: string; data?: T } = {};
  try {
    parsed = JSON.parse(text) as { code?: number; msg?: string; data?: T };
  } catch {
    throw new Error(text || `HTTP ${response.status}`);
  }
  if (!response.ok || (parsed.code !== 0 && parsed.code !== undefined)) {
    throw new Error(parsed.msg || `HTTP ${response.status}`);
  }
  return parsed.data as T;
}

export const aiApi = {
  models: () => aiRequest<{ models?: unknown[] }>('/models'),
  suggestions: () => aiRequest<{ questions: string[] }>('/suggested-questions'),
  listSessions: (limit = 30) => aiRequest<{ sessions: AISession[] }>(`/sessions?limit=${limit}`),
  searchSessions: (keyword: string) =>
    aiRequest<{ sessions: AISession[] }>(`/sessions/search?keyword=${encodeURIComponent(keyword)}`),
  sessionDetail: (sessionId: string) =>
    aiRequest<{ session: AISession; messages: AIMessage[] }>(
      `/sessions/detail?session_id=${encodeURIComponent(sessionId)}`,
    ),
  sessionSummary: (sessionId: string) =>
    aiRequest<{ session_id: string; summary?: string }>(
      `/sessions/summary?session_id=${encodeURIComponent(sessionId)}`,
    ),
  deleteSession: (sessionId: string) =>
    aiRequest<{ ok?: boolean }>('/sessions/delete', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
  cancelChat: (sessionId: string) =>
    aiRequest<{ cancel_requested?: boolean }>('/chat/cancel', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
  chatStream: (
    payload: {
      session_id?: string;
      messages: { role: string; content: string }[];
      stream: boolean;
    },
    handlers: {
      onSession?: (id: string) => void;
      onDelta: (delta: string) => void;
      onThinking?: (delta: string) => void;
      onTool?: (name: string) => void;
      onError?: (message: string) => void;
    },
  ): Promise<void> =>
    new Promise<void>((resolve) => {
      void (async () => {
        const response = await fetch(`${AI_BASE}/chat`, {
          ...authFetchOptions({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }),
          body: JSON.stringify(payload),
        });
        if (!response.ok || !response.body) {
          const text = await response.text();
          handlers.onError?.(text || `HTTP ${response.status}`);
          resolve();
          return;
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
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(data) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (event === 'data' && typeof parsed.session_id === 'string') {
            handlers.onSession?.(parsed.session_id);
          } else if (event === 'text' && typeof parsed.delta === 'string') {
            handlers.onDelta(parsed.delta);
          } else if (event === 'thinking' && typeof parsed.delta === 'string') {
            handlers.onThinking?.(parsed.delta);
          } else if (event === 'tool_call' && typeof parsed.tool_name === 'string') {
            handlers.onTool?.(parsed.tool_name);
          } else if (event === 'error') {
            handlers.onError?.(String(parsed.message ?? '对话失败'));
          }
        }
      }
      resolve();
        })();
  }),
};

