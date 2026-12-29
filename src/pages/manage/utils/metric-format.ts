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
      const delta = sorted[i].value - sorted[i - 1].value;
      if (span > 0 && delta >= 0) out.push({ ...sorted[i], value: delta / span });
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
    if (best && cur.ts > best.ts) {
      paired.push({ index: i, rate: (cur.value - best.value) / (cur.ts - best.ts) });
    }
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
 * 相邻查询的预热区间会重叠。关系库使用行号，ClickHouse 的 id 为 0，
 * 对同一采样内容取各片内的最大出现次数，保留单片中的重复记录。
 */
export function mergeMetricChunks(chunks: MetricSample[][]): MetricSample[] {
  const merged = new Map<string | number, MetricSample>();
  chunks.forEach((rows) => {
    const seen = new Map<string, number>();
    rows.forEach((row) => {
      if (row.id > 0) {
        merged.set(row.id, row);
        return;
      }
      const key = JSON.stringify([row.agent_id, row.metric, row.ts, row.tags, row.value]);
      const count = (seen.get(key) || 0) + 1;
      seen.set(key, count);
      merged.set(`${key}#${count}`, row);
    });
  });
  return Array.from(merged.values()).sort((a, b) => a.ts - b.ts || a.id - b.id);
}

/**
 * 节点快照里是累计字节数。只有末点与快照一致，才能把差分结果标为当前速率。
 * 同一秒有多个来源而快照没有来源信息时，宁可留空。
 */
export function latestCounterValue(snapshot: MetricSample, samples: MetricSample[]): number | undefined {
  if (!isCounterMetric(snapshot.metric)) return undefined;
  const source = parseCounterSource(snapshot.tags);
  const rows = samples.filter((item) => item.agent_id === snapshot.agent_id && item.metric === snapshot.metric
    && (!source || parseCounterSource(item.tags) === source) && item.ts <= snapshot.ts);
  const matches = rows.filter((item) => item.ts === snapshot.ts);
  if (matches.length !== 1 || matches[0].value !== snapshot.value) return undefined;
  const rates = toCounterRates(rows);
  const last = rates[rates.length - 1];
  return last?.ts === snapshot.ts && Number.isFinite(last.value) ? last.value : undefined;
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


// ==================== 指标目录：中文名 / 单位 / 分组 ====================

/**
 * 指标中文名与单位的兜底目录。
 *
 * 后端 metrics_description（元数据）由超管在控制台手工维护，线上环境往往只填了
 * 少数几条（实测 43 环境仅有 cpu_usage / ui_mem_usage 两条），其余指标在前台
 * 只能显示英文原始名。这里内置一份与 agent 采集口径一致的目录，保证：
 *   - 任意指标都能显示中文名与单位；
 *   - 后端元数据已维护时仍以后端为准（元数据优先，目录兜底）。
 */
export type MetricValueKind =
  | 'percent'   // 百分比
  | 'kilobytes' // KB 计量
  | 'bytes'     // 字节计量
  | 'rate'      // 速率（累计计数器换算）
  | 'count'     // 计数
  | 'duration'  // 时长
  | 'number';   // 普通数值

export interface MetricCatalogItem {
  /** 中文名。 */
  name: string;
  /** 基础单位（换算前）。 */
  unit: string;
  /** 展示分组。 */
  group: string;
  /** 数值口径，决定换算方式。 */
  kind: MetricValueKind;
  /** 指标说明。 */
  desc: string;
}

/** 展示分组（顺序即页面展示顺序）。 */
export const METRIC_GROUP_ORDER: string[] = ['CPU', '内存', '磁盘', '网络', '系统'];

/** 指标目录：指标名 → 中文名 / 单位 / 分组 / 口径。 */
export const METRIC_CATALOG: Record<string, MetricCatalogItem> = {
  cpu_usage: { name: 'CPU 使用率', unit: '%', group: 'CPU', kind: 'percent', desc: '所有逻辑核的使用率' },
  load1: { name: '1 分钟负载', unit: '', group: 'CPU', kind: 'number', desc: '1 分钟平均运行队列长度' },
  load5: { name: '5 分钟负载', unit: '', group: 'CPU', kind: 'number', desc: '5 分钟平均运行队列长度' },
  load15: { name: '15 分钟负载', unit: '', group: 'CPU', kind: 'number', desc: '15 分钟平均运行队列长度' },
  cpu_count: { name: 'CPU 核数', unit: '核', group: 'CPU', kind: 'count', desc: '逻辑处理器数量' },
  cpus: { name: 'CPU 数量', unit: '个', group: 'CPU', kind: 'count', desc: '物理处理器数量' },
  sockets: { name: 'CPU 插槽数', unit: '个', group: 'CPU', kind: 'count', desc: '主板 CPU 插槽数量' },
  core_per_socket: { name: '每插槽核心数', unit: '核', group: 'CPU', kind: 'count', desc: '单个 CPU 插槽提供的核心数' },
  threads_per_core: { name: '每核心线程数', unit: '个', group: 'CPU', kind: 'count', desc: '每个物理核心的线程数' },
  mhz: { name: 'CPU 主频', unit: 'MHz', group: 'CPU', kind: 'number', desc: '处理器主频' },
  family: { name: 'CPU 型号', unit: '', group: 'CPU', kind: 'number', desc: '处理器型号标识' },
  mem_usage: { name: '内存使用率', unit: '%', group: '内存', kind: 'percent', desc: '已用内存占物理内存的比例' },
  mem_used_kb: { name: '已用内存', unit: 'KB', group: '内存', kind: 'kilobytes', desc: '已使用的物理内存' },
  mem_total_kb: { name: '内存总量', unit: 'KB', group: '内存', kind: 'kilobytes', desc: '物理内存总量' },
  mem_total: { name: '内存总量', unit: 'B', group: '内存', kind: 'bytes', desc: '物理内存总量' },
  mem_used: { name: '已用内存', unit: 'B', group: '内存', kind: 'bytes', desc: '已使用的物理内存' },
  ui_mem_usage: { name: 'UI 内存使用率', unit: '%', group: '内存', kind: 'percent', desc: '采集进程自身的内存使用率' },
  mem_sockets: { name: '内存插槽数', unit: '个', group: '系统', kind: 'count', desc: '内存插槽数量' },
  numa_nodes: { name: 'NUMA 节点数', unit: '个', group: '系统', kind: 'count', desc: 'NUMA 节点数量' },
  disk_usage: { name: '磁盘使用率', unit: '%', group: '磁盘', kind: 'percent', desc: '已用磁盘空间占比' },
  disk_used_kb: { name: '已用磁盘空间', unit: 'KB', group: '磁盘', kind: 'kilobytes', desc: '已使用的磁盘空间' },
  disk_total_kb: { name: '磁盘总容量', unit: 'KB', group: '磁盘', kind: 'kilobytes', desc: '磁盘总容量' },
  net_rx_bytes: { name: '网络接收速率', unit: 'B/s', group: '网络', kind: 'rate', desc: '网卡累计接收字节数换算的速率' },
  net_tx_bytes: { name: '网络发送速率', unit: 'B/s', group: '网络', kind: 'rate', desc: '网卡累计发送字节数换算的速率' },
  rx_bytes: { name: '网络接收速率', unit: 'B/s', group: '网络', kind: 'rate', desc: '网卡累计接收字节数换算的速率' },
  tx_bytes: { name: '网络发送速率', unit: 'B/s', group: '网络', kind: 'rate', desc: '网卡累计发送字节数换算的速率' },
  uptime: { name: '运行时长', unit: '秒', group: '系统', kind: 'duration', desc: '主机持续运行时间' },
  kdump_status: { name: 'kdump 状态', unit: '', group: '系统', kind: 'number', desc: '内核崩溃转储开关状态' },
};

/** 指标目录条目；目录中没有时按命名规则推断一个保守的默认值。 */
export function metricCatalogItem(metric: string): MetricCatalogItem {
  const found = METRIC_CATALOG[metric];
  if (found) return found;
  if (metric.endsWith('_usage')) {
    return { name: metric, unit: '%', group: '其他', kind: 'percent', desc: '' };
  }
  if (metric.endsWith('_kb')) {
    return { name: metric, unit: 'KB', group: '其他', kind: 'kilobytes', desc: '' };
  }
  if (isCounterMetric(metric)) {
    return { name: metric, unit: 'B/s', group: '网络', kind: 'rate', desc: '' };
  }
  return { name: metric, unit: '', group: '其他', kind: 'number', desc: '' };
}

/** 指标中文名：后端元数据优先，目录兜底，最后退回原始指标名。 */
export function metricDisplayName(metric: string, metaName?: string): string {
  const trimmed = (metaName || '').trim();
  if (trimmed) return trimmed;
  return metricCatalogItem(metric).name;
}

/** 指标单位：后端元数据优先，目录兜底；累计计数器固定为速率单位。 */
export function metricDisplayUnit(metric: string, metaUnit?: string): string {
  if (isCounterMetric(metric)) return 'B/s';
  const trimmed = (metaUnit || '').trim();
  if (trimmed) return trimmed;
  return metricCatalogItem(metric).unit;
}

/** 指标分组：后端元数据优先，目录兜底。 */
export function metricDisplayGroup(metric: string, metaGroup?: string): string {
  const trimmed = (metaGroup || '').trim();
  if (trimmed) return trimmed;
  return metricCatalogItem(metric).group;
}

/** 字节量级换算：返回换算后的数值与单位。 */
export function scaleBytes(bytes: number, base: 'B' | 'KB' = 'B'): { value: number; unit: string } {
  const units = base === 'KB' ? ['KB', 'MB', 'GB', 'TB'] : ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.abs(bytes);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return { value, unit: units[index] };
}

/** 数值的小数位：量级越大保留越少。 */
function valueDigits(value: number): number {
  const abs = Math.abs(value);
  if (abs >= 100) return 1;
  if (abs >= 10) return 2;
  return 2;
}

/** 时长文本：秒 → 天/小时/分钟。 */
export function formatDurationText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '-';
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分钟`;
  if (minutes > 0) return `${minutes} 分钟`;
  return `${total} 秒`;
}

export interface MetricValueView {
  /** 换算后的数值文本（不含单位）。 */
  text: string;
  /** 换算后的单位。 */
  unit: string;
}

/**
 * 指标展示值：按目录口径换算成中文用户可读的数值与单位。
 *
 * 与 formatMetric 的区别：formatMetric 返回「数值+单位」的整串，
 * 这里把数值与单位拆开，便于表格分列展示（单位单独一列）。
 */
export function formatMetricValue(metric: string, value: number): MetricValueView {
  if (!Number.isFinite(value)) return { text: '-', unit: metricDisplayUnit(metric) };
  const item = metricCatalogItem(metric);
  if (item.kind === 'percent') {
    return { text: value.toFixed(2), unit: '%' };
  }
  if (item.kind === 'kilobytes') {
    // 与 formatMetric 保持同一口径：够 1 GB 显示 GB，否则显示 MB。
    const gb = value / 1024 / 1024;
    if (gb >= 1) return { text: gb.toFixed(2), unit: 'GB' };
    return { text: (value / 1024).toFixed(1), unit: 'MB' };
  }
  if (item.kind === 'bytes') {
    const gb = value / 1024 / 1024 / 1024;
    if (gb >= 1) return { text: gb.toFixed(2), unit: 'GB' };
    return { text: (value / 1024 / 1024).toFixed(1), unit: 'MB' };
  }
  if (item.kind === 'rate') {
    const scaled = scaleBytes(value, 'B');
    return { text: scaled.value.toFixed(valueDigits(scaled.value)), unit: `${scaled.unit}/s` };
  }
  if (item.kind === 'count') {
    return { text: String(Math.round(value)), unit: item.unit };
  }
  if (item.kind === 'duration') {
    return { text: formatDurationText(value), unit: '' };
  }
  return { text: value.toFixed(2), unit: item.unit };
}

/**
 * 图表展示口径：固定换算单位 + 除数。
 *
 * 背景：指标原始单位（如 KB）与实际绘制的数值（换算后的 GB）不是一回事。
 * 若标题写「单位：KB」而纵轴刻度是 12.43（实际是 12.43 GB），用户会把
 * 容量读错一个量级。因此图表按数据量级选定一个固定单位，整条曲线共用，
 * 标题单位与坐标刻度严格一致。
 */
export interface ChartScale {
  /** 换算除数。 */
  divisor: number;
  /** 换算后的单位。 */
  unit: string;
}

/** 按数据量级为指标选定图表展示单位。 */
export function chartScale(metric: string, values: number[]): ChartScale {
  const item = metricCatalogItem(metric);
  const max = values.length ? Math.max(...values.map((value) => Math.abs(value))) : 0;
  if (item.kind === 'kilobytes') {
    if (max >= 1024 * 1024) return { divisor: 1024 * 1024, unit: 'GB' };
    return { divisor: 1024, unit: 'MB' };
  }
  if (item.kind === 'bytes') {
    if (max >= 1024 ** 3) return { divisor: 1024 ** 3, unit: 'GB' };
    if (max >= 1024 ** 2) return { divisor: 1024 ** 2, unit: 'MB' };
    if (max >= 1024) return { divisor: 1024, unit: 'KB' };
    return { divisor: 1, unit: 'B' };
  }
  if (item.kind === 'rate') {
    if (max >= 1024 ** 3) return { divisor: 1024 ** 3, unit: 'GB/s' };
    if (max >= 1024 ** 2) return { divisor: 1024 ** 2, unit: 'MB/s' };
    if (max >= 1024) return { divisor: 1024, unit: 'KB/s' };
    return { divisor: 1, unit: 'B/s' };
  }
  if (item.kind === 'percent') return { divisor: 1, unit: '%' };
  return { divisor: 1, unit: item.unit };
}

/** 按图表口径格式化数值（只返回数值文本，单位由图表标题给出）。 */
export function formatChartValue(metric: string, value: number, scale: ChartScale): string {
  if (!Number.isFinite(value)) return '-';
  const scaled = value / (scale.divisor || 1);
  const abs = Math.abs(scaled);
  if (abs >= 100) return scaled.toFixed(0);
  return scaled.toFixed(abs >= 10 ? 1 : 2);
}

/**
 * 原始值展示：保留指标的基础单位，不做换算。
 *
 * 表格里「当前值」是换算后的值（GB），「原始值」应给出落库的原始量（KB），
 * 两者单位不同但都要写清楚，否则无法核对。
 */
export function formatMetricRaw(metric: string, value: number): MetricValueView {
  if (!Number.isFinite(value)) return { text: '-', unit: metricDisplayUnit(metric) };
  const item = metricCatalogItem(metric);
  // 累计计数器的原始值是字节数（展示值是速率）。
  const unit = item.kind === 'rate' ? 'B' : item.unit;
  const digits = Math.abs(value) >= 100 ? 0 : 2;
  return { text: value.toFixed(digits), unit };
}

/**
 * 明细表「原始值」单元格文本。
 *
 * 单位列已经单独给出展示单位，原始值只有在单位与展示单位不一致时才追加单位，
 * 避免出现「单位 % / 当前值 7.66 / 原始值 7.66 %」这种重复。
 */
export function formatMetricRawCell(metric: string, value: number, displayUnit?: string): string {
  const raw = formatMetricRaw(metric, value);
  if (!raw.unit) return raw.text;
  if (displayUnit && raw.unit === displayUnit) return raw.text;
  return `${raw.text} ${raw.unit}`;
}

// ==================== 多来源拆分与降采样 ====================

/** 图表序列上的一个点。 */
export interface SeriesPoint {
  /** 时间戳（秒）。 */
  ts: number;
  /** 数值。 */
  value: number;
}

/** 按上报来源拆分后的单条序列。 */
export interface SourceSeries {
  /** 来源标识（boot_id 优先，其次 node，均无则为空串）。 */
  key: string;
  /** 来源展示名（节点名优先，其次 boot_id 前 8 位，均无则标注「历史数据」）。 */
  label: string;
  /** 降采样后的点序列，按时间升序。 */
  points: SeriesPoint[];
}

/** 解析来源标签：boot_id 与 node 顺序不固定，按键名解析。 */
export function parseSourceTags(tags: string): { bootId: string; node: string } {
  const result = { bootId: '', node: '' };
  if (!tags) return result;
  tags.split(',').forEach((pair) => {
    const sep = pair.indexOf('=');
    if (sep <= 0) return;
    const key = pair.slice(0, sep).trim();
    const value = pair.slice(sep + 1).trim();
    if (!value) return;
    if (key === 'boot_id') result.bootId = value;
    if (key === 'node') result.node = value;
  });
  return result;
}

/** 来源展示名。 */
export function sourceLabel(tags: string): string {
  const { bootId, node } = parseSourceTags(tags);
  if (node) return node;
  if (bootId) return bootId.slice(0, 8);
  return '历史数据（无来源标记）';
}

/**
 * 按上报来源把采样点拆成多条序列（不做降采样）。
 *
 * 与 bucketSeriesBySource 的区别：这里保留原始采样点，只做来源拆分与时间排序。
 * 单台机器每个来源每分钟仅上报 1~2 个点，本身已经很稀疏，再分桶会把曲线打成
 * 断线；只有点数过多时才需要分桶求均值。
 */
export function groupSeriesBySource(samples: MetricSample[]): SourceSeries[] {
  const groups = new Map<string, { label: string; points: SeriesPoint[] }>();
  samples.forEach((row) => {
    const { bootId, node } = parseSourceTags(row.tags);
    const key = bootId || node || '';
    const group = groups.get(key) || { label: sourceLabel(row.tags), points: [] };
    group.points.push({ ts: toEpochSeconds(row.ts), value: row.value });
    groups.set(key, group);
  });
  return Array.from(groups.entries()).map(([key, group]) => ({
    key,
    label: group.label,
    points: group.points.sort((a, b) => a.ts - b.ts),
  }));
}

/**
 * 按上报来源拆分采样点，并把每条来源按时间桶取均值降采样。
 *
 * 背景：一条 agent 记录可能承载多台克隆机的上报，各来源的基线与量级差异很大
 * （实测 disk_usage 各来源恒为 7.51 / 3.16 / 3.04 / 2.16），但采样点在时间轴上
 * 交织到达。混在一条 polyline 上画，上下反复穿插，就会画出一片「尖刺」，
 * 完全看不出趋势。按来源拆分后，每条线都是该机器自己的真实曲线。
 *
 * @param samples 原始采样点（累计计数器请先做速率换算）。
 * @param step 时间桶宽度（秒）。
 */
export function bucketSeriesBySource(samples: MetricSample[], step: number): SourceSeries[] {
  const safeStep = Math.max(1, Math.floor(step));
  return groupSeriesBySource(samples).map((series) => {
    const buckets = new Map<number, { sum: number; count: number }>();
    series.points.forEach((point) => {
      const { ts } = point;
      const bucket = Math.floor(ts / safeStep) * safeStep;
      const current = buckets.get(bucket) || { sum: 0, count: 0 };
      current.sum += point.value;
      current.count += 1;
      buckets.set(bucket, current);
    });
    const points = Array.from(buckets.keys())
      .sort((a, b) => a - b)
      .map((bucket) => {
        const current = buckets.get(bucket)!;
        return { ts: bucket, value: current.sum / current.count };
      });
    return { key: series.key, label: series.label, points };
  });
}

/** 序列统计：当前 / 最大 / 最小 / 平均。 */
export function summarizePoints(points: SeriesPoint[]): {
  current: number;
  max: number;
  min: number;
  avg: number;
  count: number;
} {
  if (!points.length) {
    return { current: NaN, max: NaN, min: NaN, avg: NaN, count: 0 };
  }
  let max = -Infinity;
  let min = Infinity;
  let sum = 0;
  points.forEach((point) => {
    if (point.value > max) max = point.value;
    if (point.value < min) min = point.value;
    sum += point.value;
  });
  return {
    current: points[points.length - 1].value,
    max,
    min,
    avg: sum / points.length,
    count: points.length,
  };
}

/**
 * 选出「当前来源」：最后上报采样点所在的那条来源。
 *
 * 一条 agent 记录承载多台克隆机时，agent 自身的 IP / 主机名会随克隆机轮转而漂移
 * （实测同一 agent 先后出现 10.60.226.101 / 103 / 102）。真正代表「这台机器此刻状态」
 * 的是最后仍在上报的那个来源，因此以最后采样时间为口径选取。
 */
export function pickCurrentSource(series: SourceSeries[]): SourceSeries | null {
  let best: SourceSeries | null = null;
  let bestTs = -Infinity;
  series.forEach((item) => {
    const last = item.points[item.points.length - 1];
    if (!last) return;
    if (last.ts > bestTs) {
      bestTs = last.ts;
      best = item;
    }
  });
  return best;
}

/** 按指标分组排序，供表格与图表分组展示。 */
export function groupMetricsByCatalog(metrics: string[], metaGroup?: (metric: string) => string): Array<{
  group: string;
  metrics: string[];
}> {
  const map = new Map<string, string[]>();
  metrics.forEach((metric) => {
    const group = metaGroup ? metaGroup(metric) : metricDisplayGroup(metric);
    const list = map.get(group) || [];
    list.push(metric);
    map.set(group, list);
  });
  const known = METRIC_GROUP_ORDER.filter((group) => map.has(group));
  const others = Array.from(map.keys()).filter((group) => !METRIC_GROUP_ORDER.includes(group));
  return [...known, ...others].map((group) => ({ group, metrics: map.get(group) || [] }));
}
