// ==================== 账号 / 项目 / 收藏 ====================
//
// issue #1 从 api.ts 拆出：登录会话、用户与部门（项目）管理、成员、
// 节点准入（Agent 允许列表）以及页面收藏位。
// Agent 资产契约在 instances.ts（准入列表与主机列表共用同一结构）。
import { del, get, patch, post, put } from './client';
import type { PageData } from './types';
import { AUTH_MODE, type ManageUser } from '../auth';
import { OIDC_LOGOUT_URL } from '../oidc';
import type { Agent } from './instances';

export interface OidcStatus {
  enabled: boolean;
  issuer?: string;
  session_source?: 'none' | 'oidc' | 'password';
}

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

// 升级通道状态（GET /api/v1/agent-releases/status，issue #13）：
// manifest.latest 是控制面已发布清单的各平台最新版本，作为「推荐版本」
// 的权威来源；未配置升级清单时 configured=false，前端回落机群最高版本。
export interface AgentReleaseLatest {
  os: string;
  arch: string;
  version: string;
}

export interface AgentReleaseManifest {
  configured: boolean;
  source?: string;
  channel?: string;
  release_count?: number;
  latest?: AgentReleaseLatest[];
}

export interface AgentReleaseStatus {
  manifest: AgentReleaseManifest;
  events?: {
    total?: number;
    by_event?: Record<string, number>;
    agents_reporting?: number;
  };
}

export const manageApi = {
  login: (username: string, password: string) =>
    // storage 模式返回 { token, user }；cookie 模式令牌经 Set-Cookie 下发，
    // data.token 为空，前端不得持久化。
    post<{ token?: string; user: ManageUser }>('/api/v1/auth/login', { username, password }),
  /** 登出：cookie 模式必须调服务端吊销会话（否则复制的 Cookie 仍有效）；storage 模式仅本地清理。 */
  logout: (): Promise<{ ok: boolean }> =>
    AUTH_MODE === 'cookie' ? post<{ ok: boolean }>('/api/v1/auth/logout', {}) : Promise.resolve({ ok: true }),
  /** OIDC 登录入口是否可用（后端 status.enabled；不可用时登录页不渲染 SSO 按钮）。 */
  oidcStatus: () => get<OidcStatus>('/api/v1/auth/oidc/status'),
  /** 统一身份登出地址（全页跳转；服务端先清本地会话再跳 zeus endsession）。 */
  oidcLogoutUrl: (): string => OIDC_LOGOUT_URL,
  me: () => get<{ user: ManageUser }>('/api/v1/auth/me'),
  changePassword: (oldPassword: string, newPassword: string) =>
    post<{ ok: boolean }>('/api/v1/auth/password', { old_password: oldPassword, new_password: newPassword }),

  listUsers: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<ManageUser>>('/api/v1/users', params as Record<string, unknown>),
  listUserOIDCBindings: () =>
    get<{ bindings: Record<string, string> }>('/api/v1/auth/oidc/user-bindings'),
  createUser: (data: { username: string; password: string; display_name?: string; is_super_admin?: boolean }) =>
    post<{ user: ManageUser }>('/api/v1/users', data),
  updateUser: (id: number, data: { username?: string; display_name?: string; is_super_admin?: boolean; status?: number }) =>
    patch<{ user: ManageUser }>(`/api/v1/users/${id}`, data),
  deleteUser: (id: number) => del<{ ok: boolean }>(`/api/v1/users/${id}`),
  resetUserPassword: (id: number, newPassword: string) =>
    post<{ ok: boolean }>(`/api/v1/users/${id}/password`, { new_password: newPassword }),
  /** 把已有本地账号显式绑定到当前统一身份 issuer 下的 Zeus 用户编号（sub）。 */
  bindUserOIDC: (id: number, sub: string) =>
    put<{ user: ManageUser }>(`/api/v1/users/${id}/oidc-binding`, { sub }),
  /** 解除已有本地账号的统一身份绑定，保留本地口令与部门权限。 */
  unbindUserOIDC: (id: number) =>
    del<{ user: ManageUser }>(`/api/v1/users/${id}/oidc-binding`),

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
  // 升级通道状态（清单最新版本 / fleet 升级事件）：版本漂移视图的推荐版本来源。
  releaseStatus: () => get<AgentReleaseStatus>('/api/v1/agent-releases/status'),
};

export const favoriteApi = {
  list: () => get<{ list: Array<{ page_key: string; value: unknown }> }>('/api/v1/favorites'),
  upsert: (pageKey: string, value: unknown) =>
    put<{ ok: boolean }>('/api/v1/favorites', { page_key: pageKey, value }),
  remove: (pageKey: string) =>
    del<{ ok: boolean }>(`/api/v1/favorites?page_key=${encodeURIComponent(pageKey)}`),
};
