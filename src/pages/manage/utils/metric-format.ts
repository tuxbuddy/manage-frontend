/**
 * 监控指标展示工具：累计计数器的速率换算与数值格式化。
 *
 * 背景：agent 内置采集器上报 net_rx_bytes/net_tx_bytes（/proc/net/dev 的累计字节数），
 * os-monitor 插件上报 rx_bytes/tx_bytes（/sys/class/net/<dev>/statistics 的累计字节数）。
 * 这类指标自开机起单调累加，直接当瞬时值展示会出现「当前 16214.28 GB」这类误导数据，
 * 还会参与最大/最小/平均统计，必须换算成速率（字节/秒）后再展示。
 *
 * 多源交织：一台 agent 记录可能同时承载多台克隆机的上报（克隆虚拟机共用 machine-id，
 * 注册到控制面的同一条 agent 记录）。这些物理机各自开机累计的字节数基线不同，
 * 采样点在时间轴上交织到达；若按时间相邻差分，「从 A 机基线跳到 B 机基线」
 * 会被当成一次流量爆发，算出数百 GB/s 的假速率（实测 agent 18 峰值 728 GB/s）。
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

/** 同源前驱回溯的时间窗（秒）：超出该窗口不再向前寻找前驱。 */
export const COUNTER_LOOKBACK_SECONDS = 900;

/** 同源前驱回溯时最多向前检查的采样条数。 */
export const COUNTER_LOOKBACK_SAMPLES = 30;

/** 预热窗口（秒）：拉取原始采样点时额外向前取的历史长度，保证窗口起点也能配到同源前驱。 */
export const COUNTER_WARMUP_SECONDS = 900;

/** 离群判定倍数：正候选速率的下侧中位数超过该倍数，判为跨源基线切换并剔除。 */
const COUNTER_OUTLIER_FACTOR = 1000;

/** 离群判定绝对下限（字节/秒，1 GiB/s）：超过该速率只可能是基线切换而非真实流量。 */
const COUNTER_OUTLIER_FLOOR = 1024 ** 3;

/**
 * 从 tags 字符串解析来源标识。
 *
 * 控制面把 agent 上报的 tags 原样落库（k=v,k=v，顺序由 map 遍历决定，不固定），
 * 前端按「来源」把交织在同一条 agent 记录里的多台机器拆开：
 * 优先用 boot_id（每次启动重新生成，克隆机之间互不相同），
 * 没有 boot_id 时退回 node（节点名）。
 *
 * @param tags tags 字符串，例如 "boot_id=xxx,node=worker22622"。
 * @returns 来源标识；没有可用来源时返回空串。
 */
export function parseCounterSource(tags: string): string {
  if (!tags) return '';
  let bootID = '';
  let node = '';
  tags.split(',').forEach((pair) => {
    const sep = pair.indexOf('=');
    if (sep <= 0) return;
    const key = pair.slice(0, sep).trim();
    const value = pair.slice(sep + 1).trim();
    if (!value) return;
    if (key === 'boot_id') bootID = value;
    if (key === 'node') node = value;
  });
  return bootID || node;
}

/**
 * 累计计数器的速率序列（字节/秒）。
 *
 * 一条 agent 记录可能承载多台克隆机的上报（克隆虚拟机共用 machine-id，
 * 注册到控制面的同一条 agent 记录）。这些物理机各自开机累计的字节数基线不同，
 * 采样点在时间轴上交织到达；若按时间相邻差分，「从 A 机基线跳到 B 机基线」
 * 会被当成一次流量爆发，算出数百 GB/s 的假速率（实测 agent 18 峰值 728 GB/s）。
 *
 * 因此按数据来源分两档处理：
 *
 * 1. **带来源标识**（agent 上报的 tags 里有 boot_id / node）：按来源分组后
 *    各自做相邻差分。这是根治档——分组不依赖任何数值启发式，基线不同、值域重叠
 *    都不会互相干扰。
 * 2. **没有来源标识**（历史数据、尚未升级的 agent）：退回「同源前驱」配对，
 *    见 counterRatesByPredecessor 的说明。
 *
 * 两档之间不做交叉差分，避免把带标签的采样点和历史采样点混在一起算。
 *
 * 只做展示层的速率换算，不改变落库的原始采样点。
 */
export function toCounterRates(samples: MetricSample[]): MetricSample[] {
  const tagged: MetricSample[] = [];
  const untagged: MetricSample[] = [];
  samples.forEach((row) => {
    if (parseCounterSource(row.tags)) tagged.push(row);
    else untagged.push(row);
  });
  const out = [...counterRatesBySource(tagged), ...counterRatesByPredecessor(untagged)];
  return out.sort((a, b) => a.ts - b.ts);
}

/**
 * 来源明确（带 tag）的采样点：按来源分组后各自做相邻差分。
 *
 * 这是最精确的一档：分组靠 agent 上报的来源标识，不依赖任何数值启发式，
 * 因此计数器基线不同、值域重叠都不会互相干扰。计数器回绕（差值为负）时丢弃该点。
 */
function counterRatesBySource(samples: MetricSample[]): MetricSample[] {
  const groups = new Map<string, MetricSample[]>();
  samples.forEach((row) => {
    const key = parseCounterSource(row.tags);
    const list = groups.get(key) || [];
    list.push(row);
    groups.set(key, list);
  });
  const out: MetricSample[] = [];
  groups.forEach((rows) => {
    const sorted = rows
      .map((row) => ({ ...row, ts: toEpochSeconds(row.ts) }))
      .sort((a, b) => a.ts - b.ts);
    for (let i = 1; i < sorted.length; i += 1) {
      const span = sorted[i].ts - sorted[i - 1].ts;
      if (span <= 0) continue;
      const delta = sorted[i].value - sorted[i - 1].value;
      if (delta <= 0) continue;
      out.push({ ...sorted[i], value: delta / span });
    }
  });
  return out;
}

/**
 * 没有来源标识的采样点（历史数据、尚未升级的 agent）：按「同源前驱」配对换算速率。
 *
 * 单机场景等价于「按时间相邻差分」：
 *   速率 = (当前值 - 前一个值) / (当前时间 - 前一个时间)，按真实时间戳间隔计算，
 *   服务端降采样出现空桶时依然能算准。
 *
 * 多源场景（一条 agent 记录承载多台克隆机）不能按相邻差分：交织上报会让相邻两点
 * 来自不同物理机，差分结果就是两台机器的基线差（实测可达数百 GB/s）。这里改用
 * 「同源前驱」配对：
 *   1. 对每个采样点，在时间上向前回溯有限个样本，取其中「值不超过当前值且值最大」
 *      的那个作为前驱。同一台机器的累计值单调递增、相邻增量极小，因此它的前驱必然
 *      落在候选集里且最贴近当前值；跨机器的基线差远大于同机增量，不会抢占前驱。
 *      即使两台机器的值域在窗口内发生重叠，该规则依然成立（增量小者胜出）。
 *   2. 前驱缺失（窗口起点、采样丢失、计数器回绕）时该点不产出速率，而不是退化成
 *      与别的机器做差分。
 *   3. 仍可能残留少量跨源错配（比正常速率大几个数量级），用「正候选速率的下侧
 *      中位数 × 1000」作为剔除阈值（并设 1 GiB/s 绝对下限），把这些点丢掉。
 */
function counterRatesByPredecessor(samples: MetricSample[]): MetricSample[] {
  const sorted = samples
    .map((row) => ({ ...row, ts: toEpochSeconds(row.ts) }))
    .sort((a, b) => a.ts - b.ts);

  const paired: Array<{ index: number; rate: number }> = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    let best: (typeof sorted)[number] | null = null;
    for (let j = i - 1; j >= 0 && i - j <= COUNTER_LOOKBACK_SAMPLES; j -= 1) {
      const prev = sorted[j];
      if (cur.ts - prev.ts > COUNTER_LOOKBACK_SECONDS) break;
      if (prev.value <= cur.value && (best === null || prev.value > best.value)) best = prev;
    }
    if (!best) continue;
    const span = cur.ts - best.ts;
    if (span <= 0) continue;
    paired.push({ index: i, rate: (cur.value - best.value) / span });
  }

  const positives = paired.map((item) => item.rate).filter((rate) => rate > 0).sort((a, b) => a - b);
  // 下侧中位数：偶数个候选时取较小的一侧，避免个别离群把阈值抬高
  const median = positives.length ? positives[Math.floor((positives.length - 1) / 2)] : 0;
  const limit = positives.length ? Math.max(median * COUNTER_OUTLIER_FACTOR, COUNTER_OUTLIER_FLOOR) : Infinity;

  const out: MetricSample[] = [];
  paired.forEach((item) => {
    if (item.rate > limit) return;
    out.push({ ...sorted[item.index], value: item.rate });
  });
  return out;
}

/**
 * 累计计数器的速率序列：先在每个节点内部换算速率，再对各节点的速率做平均。
 *
 * 累计值在不同节点之间不可直接比较：各节点自开机累计的字节数差异可达十倍
 * （实测 17.4TB / 2.15TB / 24.1TB）。若先对跨节点平均累计值做差分，
 * 「每个时间桶参与聚合的节点集合变化」会被放大成几百 GB/s 的假尖峰，
 * 因此必须先按节点换算速率，再聚合速率（与瞬时指标跨节点取平均的口径一致）。
 *
 * 一个节点内部还可能承载多台克隆机的上报（见 toCounterRates），
 * 其速率按「每台机器的速率」口径取平均。
 *
 * @param since 只保留该时间点（秒）之后的速率，用于剔除预热窗口的数据。
 */
export function aggregateCounterRates(
  samples: MetricSample[],
  step: number,
  metric = '',
  since = 0,
): MetricSample[] {
  const perAgent = new Map<number, MetricSample[]>();
  samples.forEach((row) => {
    const list = perAgent.get(row.agent_id) || [];
    list.push(row);
    perAgent.set(row.agent_id, list);
  });
  const bucketByAgent = new Map<number, Map<number, number[]>>();
  perAgent.forEach((rows, agentID) => {
    toCounterRates(rows).forEach((point) => {
      if (point.ts < since) return;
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
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(value / 1024).toFixed(1)} MB`;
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
