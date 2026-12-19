// ==================== 指标聚合 / 元数据 ====================
//
// issue #1 从 api.ts 拆出：指标时间窗聚合（series）、标签维度取值与
// 指标元数据/中文别名维护。原始样本见 metrics.ts。
import { get, put } from './client';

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

// 指标元数据模块级缓存（issue #25）：全局元数据极少变化（仅超管在监控页维护），
// 每次页面加载 / 切范围都重新拉一遍是纯浪费；saveMeta 成功后失效，保证编辑方自己看到新值。
let metricMetaCache: { list: MetricMeta[] } | null = null;

/** 显式失效元数据缓存（saveMeta 已自动调用；元数据经其它通道变更时也可手动调用）。 */
export function invalidateMetricMetaCache(): void {
  metricMetaCache = null;
}

export const metricMetaApi = {
  meta: (metric?: string) => {
    // 带指标过滤的查询不走全量缓存
    if (metric) return get<{ list: MetricMeta[] }>('/api/v1/metrics/meta', { metric });
    if (metricMetaCache) return Promise.resolve(metricMetaCache);
    return get<{ list: MetricMeta[] }>('/api/v1/metrics/meta').then((data) => {
      metricMetaCache = data;
      return data;
    });
  },
  tagMeta: (metric?: string) =>
    get<{ list: MetricTagMeta[] }>('/api/v1/metrics/tag-meta', metric ? { metric } : undefined),
  saveMeta: (metric: string, data: Partial<MetricMeta>) =>
    put<{ meta: MetricMeta }>(`/api/v1/metrics/meta/${encodeURIComponent(metric)}`, data).then((res) => {
      invalidateMetricMetaCache();
      return res;
    }),
  series: (
    projectId: number,
    params: { agent_id?: number; metric?: string; from?: number; to?: number; step?: number; agg?: string },
  ) => get<{ list: MetricSeriesPoint[] }>(`/api/v1/projects/${projectId}/metrics/series`, params as Record<string, unknown>),
  tagValues: (
    projectId: number,
    params: { agent_id?: number; metric?: string; tag: string; from?: number; to?: number },
  ) => get<{ list: string[] }>(`/api/v1/projects/${projectId}/metrics/tags`, params as Record<string, unknown>),
};
