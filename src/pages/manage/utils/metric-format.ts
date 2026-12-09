/**
 * 监控指标展示工具。
 */
import type { MetricSample } from '@/manage/api';

/** 指标数值展示。 */
export function formatMetric(metric: string, value: number): string {
  if (!Number.isFinite(value)) return '-';
  if (metric.endsWith('_usage') || metric === 'cpu_usage') return `${value.toFixed(2)}%`;
  if (metric.endsWith('_kb')) {
    const gb = value / 1024 / 1024;
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(value / 1024).toFixed(1)} MB`;
  }
  if (metric.endsWith('_bytes')) {
    const gb = value / 1024 / 1024 / 1024;
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
  if (metric === 'cpu_count') return value.toFixed(0);
  return value.toFixed(2);
}

/**
 * 由展示序列的末点生成「最新值」表格行。
 * 聚合模式（未选择具体节点）没有单节点快照，用各指标序列末点回填，避免表格恒为空。
 */
export function latestRowsFromSeries(series: Array<{ metric: string; samples: MetricSample[] }>): MetricSample[] {
  const rows: MetricSample[] = [];
  series.forEach((item) => {
    const last = item.samples[item.samples.length - 1];
    if (!last) return;
    rows.push({ ...last, metric: item.metric });
  });
  return rows;
}
