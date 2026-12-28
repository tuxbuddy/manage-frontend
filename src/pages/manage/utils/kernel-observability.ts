/**
 * 内核可观测看板（issue #5）的纯展示层工具：直方图桶分布 → 柱状数据、
 * 延迟单位换算、质量降级汇总、事件时间线分组。
 *
 * 只做展示层换算，不发请求、不改接口契约。证据质量规则（对齐 Evidence
 * Contract）：0 桶 / unsupported / stale 必须如实呈现为「无数据或降级」，
 * 绝不画成 0 值柱或 0 值平线。
 */
import type { BPFHistogramBucketPoint, BPFHistogramDistribution, BPFKernelEvent } from '@/manage/api';
import {
  KERNEL_QUALITY_HINT,
  KERNEL_QUALITY_LABEL,
  qualityTagTheme,
  type KernelTagTheme,
} from './kernel-events';

/** 时间类单位（直方图分布柱）；count 类是事件计数，桶上界按次数格式化。 */
export function isLatencyUnit(unit: string): boolean {
  return unit === 'nanoseconds' || unit === 'microseconds';
}

/** 分布分组（页面展示顺序）：延迟直方图在前，计数分布在后，组内按 kind 排序。 */
export interface DistributionGroup {
  name: string;
  distributions: BPFHistogramDistribution[];
}

export function groupDistributions(distributions: BPFHistogramDistribution[]): DistributionGroup[] {
  const sorted = [...distributions].sort((a, b) => a.kind.localeCompare(b.kind));
  const latency = sorted.filter((dist) => isLatencyUnit(dist.unit));
  const counters = sorted.filter((dist) => !isLatencyUnit(dist.unit));
  const groups: DistributionGroup[] = [];
  if (latency.length) groups.push({ name: '延迟直方图', distributions: latency });
  if (counters.length) groups.push({ name: '计数分布', distributions: counters });
  return groups;
}

export interface LatencyValueView {
  text: string;
  unit: string;
}

/** 时间单位换算链（ns 与 μs 两种起点）。 */
function unitChain(unit: string): Array<{ divisor: number; unit: string }> {
  if (unit === 'nanoseconds') {
    return [
      { divisor: 1, unit: 'ns' },
      { divisor: 1e3, unit: 'μs' },
      { divisor: 1e6, unit: 'ms' },
      { divisor: 1e9, unit: 's' },
    ];
  }
  return [
    { divisor: 1, unit: 'μs' },
    { divisor: 1e3, unit: 'ms' },
    { divisor: 1e6, unit: 's' },
  ];
}

/** 数值小数位：0 取整，≥100 一位不再细分，其余按量级给 1~2 位。 */
function scaledDigits(scaled: number): number {
  if (scaled === 0) return 0;
  if (scaled >= 100) return 0;
  if (scaled >= 10) return 1;
  return 2;
}

/**
 * bpf 值格式化：nanoseconds/microseconds 沿单位链取最大可读单位，count 按次数。
 * 0 值落在最小单位（0 ns / 0 μs / 0 次），负值与非数值返回「-」。
 */
export function formatLatencyValue(value: number, unit: string): LatencyValueView {
  if (!Number.isFinite(value)) return { text: '-', unit: '' };
  if (unit === 'count') return { text: String(Math.round(value)), unit: '次' };
  const chain = unitChain(unit);
  const abs = Math.abs(value);
  let picked = chain[0];
  chain.forEach((step) => {
    if (abs >= step.divisor) picked = step;
  });
  const scaled = value / picked.divisor;
  return { text: scaled.toFixed(scaledDigits(scaled)), unit: picked.unit };
}

/** 桶上界 + 数值的组合文本（图表 tooltip / 事件摘要用）。 */
export function formatLatencyText(value: number, unit: string): string {
  const view = formatLatencyValue(value, unit);
  if (!view.unit) return view.text;
  return `${view.text} ${view.unit}`;
}

/** 桶柱数据：柱高为桶区间频次（累计计数差分），le 为累计桶上界。 */
export interface BucketBar {
  /** 累计桶上界（原始单位）。 */
  le: number;
  /** 桶上界展示文本（带换算单位）。 */
  leText: string;
  /** 该桶区间频次（首桶 = 累计值，其余 = 相邻差分，负差分按 0 处理）。 */
  delta: number;
  /** API 原值：窗口内累计计数。 */
  count: number;
  /** 柱高百分比（0~100，按最大区间频次归一）。 */
  height: number;
  /** 区间频次占总频次的比例文本（如 "12.5%"）。 */
  percent: string;
}

/**
 * 桶分布 → 柱状数据。
 *
 * 后端桶是 LE 累计计数（同一 le 跨批次求和），直接画是单调递增的 CDF；
 * 这里差分出「桶区间频次」再画，才是可读的分布形状（P50/P95/P99 仍用
 * 后端基于累计计数算出的值，口径不变）。
 *
 * 0 桶 / 全 0 频次返回空数组——调用方据此渲染「暂无分布」，绝不画 0 值柱。
 */
export function bucketBars(buckets: BPFHistogramBucketPoint[] | undefined, unit: string): BucketBar[] {
  const usable = (buckets || []).filter((bucket) => Number.isFinite(bucket.le) && bucket.count >= 0);
  if (!usable.length) return [];
  const deltas = usable.map((bucket, index) => {
    if (index === 0) return bucket.count;
    return Math.max(bucket.count - usable[index - 1].count, 0);
  });
  const total = deltas.reduce((acc, value) => acc + value, 0);
  const maxDelta = deltas.reduce((acc, value) => Math.max(acc, value), 0);
  if (total <= 0 || maxDelta <= 0) return [];
  return usable.map((bucket, index) => ({
    le: bucket.le,
    leText: formatLatencyText(bucket.le, unit),
    delta: deltas[index],
    count: bucket.count,
    height: Math.max((deltas[index] / maxDelta) * 100, deltas[index] > 0 ? 2 : 0),
    percent: `${((deltas[index] / total) * 100).toFixed(1)}%`,
  }));
}

/** 质量降级徽标：quality_counts → 非空 chip（含中文文案与主题）。 */
export interface QualityChip {
  quality: string;
  count: number;
  label: string;
  hint: string;
  theme: KernelTagTheme;
}

export function qualityChips(qualityCounts?: Record<string, number>): QualityChip[] {
  if (!qualityCounts) return [];
  return Object.entries(qualityCounts)
    .filter(([, count]) => count > 0)
    .map(([quality, count]) => ({
      quality,
      count,
      label: `${KERNEL_QUALITY_LABEL[quality] || quality} ${count}`,
      hint: KERNEL_QUALITY_HINT[quality] || '',
      theme: qualityTagTheme(quality),
    }));
}

/** 批次中是否存在降级样本（stale / unsupported / error 任一 > 0）。 */
export function hasDegradedQuality(qualityCounts?: Record<string, number>): boolean {
  if (!qualityCounts) return false;
  return Object.entries(qualityCounts).some(
    ([quality, count]) => quality !== 'valid' && count > 0,
  );
}

/** 按 observed_at 倒序（新的在前）；解析失败的时间按 0 处理沉底。 */
export function sortEventsDesc(events: BPFKernelEvent[]): BPFKernelEvent[] {
  const tsOf = (raw: string): number => {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : Math.floor(parsed / 1000);
  };
  return [...events].sort((a, b) => tsOf(b.observed_at) - tsOf(a.observed_at));
}

/** 事件时间线按天分组（组内按 observed_at 倒序，最新在前）；day 为本地日期 YYYY-MM-DD。 */
export interface EventDayGroup {
  day: string;
  label: string;
  events: BPFKernelEvent[];
}

export function groupEventsByDay(events: BPFKernelEvent[]): EventDayGroup[] {
  const groups = new Map<string, BPFKernelEvent[]>();
  const sorted = sortEventsDesc(events);
  sorted.forEach((event) => {
    // observed_at 是 Go time.Time 序列化的 RFC3339；解析失败（脏数据）直接跳过，
    // 不落到 1970 分组里冒充真实时间。
    const parsed = Date.parse(event.observed_at);
    if (Number.isNaN(parsed)) return;
    const date = new Date(parsed);
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const list = groups.get(day) || [];
    list.push(event);
    groups.set(day, list);
  });
  return Array.from(groups.entries()).map(([day, list]) => ({
    day,
    label: day,
    events: list,
  }));
}

/** 时间线条目副标题：数值（按单位换算）+ 资源。 */
export function eventSummary(event: BPFKernelEvent): string {
  const parts: string[] = [];
  if (Number.isFinite(event.value) && event.value !== 0) {
    parts.push(formatLatencyText(event.value, event.unit));
  }
  if (event.resource_id) parts.push(event.resource_id);
  return parts.join(' · ');
}

/** An empty filter clears the scope. Every non-empty clause must have a key and '='. */
export function validHistogramLabels(raw: string): boolean {
  return !raw.trim() || raw.split(',').every((part) => part.trim().indexOf('=') > 0);
}
