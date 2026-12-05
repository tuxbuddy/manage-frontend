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
  hostname: string;
  ip: string;
  mac: string;
  os_name: string;
  os_family: string;
  os_version_id: string;
  arch: string;
  agent_version: string;
  status: string;
  online: string;
  registered_at: number;
  last_seen_at: number;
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

export const manageApi = {
  login: (username: string, password: string) =>
    post<{ token: string; user: ManageUser }>('/api/v1/auth/login', { username, password }),
  me: () => get<{ user: ManageUser }>('/api/v1/auth/me'),

  listUsers: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<ManageUser>>('/api/v1/users', params as Record<string, unknown>),
  createUser: (data: { username: string; password: string; display_name?: string; is_super_admin?: boolean }) =>
    post<{ user: ManageUser }>('/api/v1/users', data),

  listProjects: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<Project>>('/api/v1/projects', params as Record<string, unknown>),
  createProject: (data: { name: string; en_name?: string; description?: string }) =>
    post<{ project: Project }>('/api/v1/projects', data),
  updateProject: (id: number, data: { name?: string; description?: string }) =>
    patch<{ project: Project }>(`/api/v1/projects/${id}`, data),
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
};
