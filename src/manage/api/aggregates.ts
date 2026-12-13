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
