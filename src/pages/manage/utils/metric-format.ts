/**
 * 监控指标展示工具：累计计数器的速率换算与数值格式化。
 *
 * 背景：agent 内置采集器上报 net_rx_bytes/net_tx_bytes（/proc/net/dev 的累计字节数），
 * os-monitor 插件上报 rx_bytes/tx_bytes（/sys/class/net/<dev>/statistics 的累计字节数）。
 * 这类指标自开机起单调累加，直接当瞬时值展示会出现「当前 16214.28 GB」这类误导数据，
 * 还会参与最大/最小/平均统计，必须按相邻采样点差分换算成速率（字节/秒）后再展示。
 */
import type { MetricSample } from '@/manage/api';

/** 累计型字节计数器指标（展示前需要差分换算速率）。 */
export const COUNTER_METRICS: string[] = ['rx_bytes', 'tx_bytes', 'net_rx_bytes', 'net_tx_bytes'];

/** 是否累计计数器指标。 */
export function isCounterMetric(metric: string): boolean {
  return COUNTER_METRICS.includes(metric);
}

/**
 * 时间戳归一化：接口可能返回秒级时间戳（聚合序列）或 RFC3339 字符串（原始采样点），
 * 统一换算成秒。
 */
export function toEpochSeconds(ts: number | string): number {
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
  const parsed = Date.parse(ts);
  return Number.isNaN(parsed) ? 0 : Math.floor(parsed / 1000);
}

/**
 * 累计值序列换算成速率序列（字节/秒）。
 *
 * - 速率 = (当前值 - 上一个值) / (当前时间 - 上一个时间)，按真实时间戳间隔计算，
 *   服务端降采样出现空桶时依然能算准；
 * - 首个采样点没有前值，无法差分，直接丢弃；
 * - 计数器回绕（agent 重启导致数值变小）时速率按 0 处理，避免出现负尖峰；
 * - 时间戳相同的相邻点无法差分，跳过。
 */
export function toRateSamples(samples: MetricSample[]): MetricSample[] {
  const sorted = samples
    .map((row) => ({ ...row, ts: toEpochSeconds(row.ts) }))
    .sort((a, b) => a.ts - b.ts);
  const out: MetricSample[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const span = cur.ts - prev.ts;
    if (span <= 0) continue;
    const delta = cur.value - prev.value;
    out.push({ ...cur, value: delta > 0 ? delta / span : 0 });
  }
  return out;
}

/**
 * 累计计数器的速率序列：先在每个节点内部差分成速率，再对各节点的速率做平均。
 *
 * 累计值在不同节点之间不可直接比较：各节点自开机累计的字节数差异可达十倍
 * （实测 17.4TB / 2.15TB / 24.1TB）。若先对跨节点平均累计值做差分，
 * 「每个时间桶参与聚合的节点集合变化」会被放大成几百 GB/s 的假尖峰，
 * 因此必须先按节点差分，再聚合速率（与瞬时指标跨节点取平均的口径一致）。
 */
export function aggregateCounterRates(samples: MetricSample[], step: number, metric = ''): MetricSample[] {
  const perAgent = new Map<number, MetricSample[]>();
  samples.forEach((row) => {
    const list = perAgent.get(row.agent_id) || [];
    list.push(row);
    perAgent.set(row.agent_id, list);
  });
  const bucketByAgent = new Map<number, Map<number, number[]>>();
  perAgent.forEach((rows, agentID) => {
    toRateSamples(rows).forEach((point) => {
      const bucket = Math.floor(point.ts / step) * step;
      const byBucket = bucketByAgent.get(agentID) || new Map<number, number[]>();
      const values = byBucket.get(bucket) || [];
      values.push(point.value);
      byBucket.set(bucket, values);
      bucketByAgent.set(agentID, byBucket);
    });
  });
  const bucketAgg = new Map<number, number[]>();
  bucketByAgent.forEach((byBucket) => {
    byBucket.forEach((values, bucket) => {
      const agentAvg = values.reduce((acc, value) => acc + value, 0) / values.length;
      const list = bucketAgg.get(bucket) || [];
      list.push(agentAvg);
      bucketAgg.set(bucket, list);
    });
  });
  return Array.from(bucketAgg.keys())
    .sort((a, b) => a - b)
    .map((bucket) => {
      const values = bucketAgg.get(bucket) || [];
      return {
        id: 0,
        agent_id: 0,
        metric,
        value: values.reduce((acc, value) => acc + value, 0) / values.length,
        tags: '',
        ts: bucket,
      };
    });
}

/** 字节速率格式化：B/s → KB/s → MB/s → GB/s。 */
export function formatRate(bytesPerSecond: number): string {
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  const sign = bytesPerSecond < 0 ? '-' : '';
  let value = Math.abs(bytesPerSecond);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${sign}${value.toFixed(2)} ${units[unit]}`;
}

/** 指标数值展示：累计计数器按速率展示，其余按原始单位展示。 */
export function formatMetric(metric: string, value: number): string {
  if (!Number.isFinite(value)) return '-';
  if (isCounterMetric(metric)) return formatRate(value);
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

/** 指标单位：累计计数器展示速率单位，其余用元数据单位。 */
export function metricUnit(metric: string, metaUnit?: string): string {
  if (isCounterMetric(metric)) return 'B/s';
  return metaUnit || '';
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
