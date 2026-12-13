// ==================== 组织 / 业务层级 ====================
//
// issue #1 从 api.ts 拆出：业务层级（项目内）与部门树（全局）。
import { del, get, post } from './client';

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
