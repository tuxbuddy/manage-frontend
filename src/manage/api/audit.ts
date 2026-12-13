// ==================== 审计 / 权限 ====================
//
// issue #1 从 api.ts 拆出：操作审计日志、页面访问打点、菜单权限与
// 用户级权限覆盖（userPermissionApi）。
import { del, get, post, put } from './client';
import type { PageData } from './types';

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
