// ==================== 指标 ====================
//
// issue #1 从 api.ts 拆出：插件原始指标样本查询（明细/指标名/节点最新值）。
// 聚合与元数据契约见 aggregates.ts（metricMetaApi）。
import { get } from './client';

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
