// 内核可观测看板的纯展示层工具（issue #5）。
//
// 重点锁两条规则：
//   1. 桶分布差分（累计 LE 计数 → 桶区间频次），0 桶 / 全 0 必须返回空数组，
//      不允许把「无数据」画成 0 值柱；
//   2. 质量降级（stale / unsupported / error）必须显式输出徽标，不冒充正常数据。
import { describe, expect, it } from 'vitest';
import type { BPFHistogramDistribution, BPFKernelEvent } from '@/manage/api';
import {
  bucketBars,
  eventSummary,
  formatLatencyText,
  formatLatencyValue,
  groupDistributions,
  groupEventsByDay,
  hasDegradedQuality,
  isLatencyUnit,
  qualityChips,
  sortEventsDesc,
} from './kernel-observability';

const dist = (overrides: Partial<BPFHistogramDistribution> = {}): BPFHistogramDistribution => ({
  kind: 'sched.runqlat',
  unit: 'nanoseconds',
  sample_count: 2,
  total_count: 100,
  sum: 0,
  min: 0,
  max: 0,
  p50: 0,
  p95: 0,
  p99: 0,
  buckets: [],
  ...overrides,
});

const event = (overrides: Partial<BPFKernelEvent> = {}): BPFKernelEvent => ({
  id: 1,
  event_id: 'evt-1',
  agent_id: 42,
  kind: 'memory.oom',
  severity: 'critical',
  value: 1,
  unit: 'count',
  labels: '',
  payload_json: '',
  quality: 'valid',
  observed_at: '2026-12-13T10:02:11Z',
  ingested_at: '2026-12-13T10:02:12Z',
  ...overrides,
});

describe('formatLatencyValue 单位换算', () => {
  it('nanoseconds 沿 ns→μs→ms→s 链取最大可读单位', () => {
    expect(formatLatencyValue(500, 'nanoseconds')).toEqual({ text: '500', unit: 'ns' });
    expect(formatLatencyValue(4096, 'nanoseconds')).toEqual({ text: '4.10', unit: 'μs' });
    expect(formatLatencyValue(4_096_000, 'nanoseconds')).toEqual({ text: '4.10', unit: 'ms' });
    expect(formatLatencyValue(1_500_000_000, 'nanoseconds')).toEqual({ text: '1.50', unit: 's' });
    expect(formatLatencyValue(250_000_000, 'nanoseconds')).toEqual({ text: '250', unit: 'ms' });
  });

  it('microseconds 沿 μs→ms→s 链', () => {
    expect(formatLatencyValue(820, 'microseconds')).toEqual({ text: '820', unit: 'μs' });
    expect(formatLatencyValue(82_000, 'microseconds')).toEqual({ text: '82.0', unit: 'ms' });
    expect(formatLatencyValue(2_000_000, 'microseconds')).toEqual({ text: '2.00', unit: 's' });
  });

  it('count 按次数，非数值返回 -', () => {
    expect(formatLatencyValue(3, 'count')).toEqual({ text: '3', unit: '次' });
    expect(formatLatencyValue(NaN, 'count')).toEqual({ text: '-', unit: '' });
    expect(formatLatencyValue(NaN, 'microseconds')).toEqual({ text: '-', unit: '' });
  });

  it('0 值落在最小单位，formatLatencyText 拼接单位', () => {
    expect(formatLatencyValue(0, 'nanoseconds')).toEqual({ text: '0', unit: 'ns' });
    expect(formatLatencyText(820, 'microseconds')).toBe('820 μs');
    expect(formatLatencyText(3, 'count')).toBe('3 次');
  });
});

describe('bucketBars 桶分布差分', () => {
  it('LE 累计计数差分为桶区间频次，柱高按最大频次归一', () => {
    const bars = bucketBars(
      [
        { le: 1024, count: 10 },
        { le: 2048, count: 60 },
        { le: 4096, count: 100 },
        { le: 8192, count: 100 },
      ],
      'nanoseconds',
    );
    expect(bars.map((bar) => bar.delta)).toEqual([10, 50, 40, 0]);
    expect(bars.map((bar) => bar.count)).toEqual([10, 60, 100, 100]);
    expect(bars[1].height).toBe(100);
    expect(bars[0].height).toBe(20);
    expect(bars[3].height).toBe(0);
    // 比例分母是总频次 100
    expect(bars[1].percent).toBe('50.0%');
    expect(bars[0].leText).toBe('1.02 μs');
  });

  it('0 桶 / undefined / 全 0 频次返回空数组（不画 0 值柱）', () => {
    expect(bucketBars([], 'microseconds')).toEqual([]);
    expect(bucketBars(undefined, 'microseconds')).toEqual([]);
    expect(bucketBars([{ le: 1024, count: 0 }], 'microseconds')).toEqual([]);
    expect(
      bucketBars(
        [
          { le: 1024, count: 0 },
          { le: 2048, count: 0 },
        ],
        'microseconds',
      ),
    ).toEqual([]);
  });

  it('负差分（乱序累计）按 0 处理，非法桶被过滤', () => {
    const bars = bucketBars(
      [
        { le: Number.NaN, count: 5 },
        { le: 1024, count: 50 },
        { le: 2048, count: 40 },
      ],
      'microseconds',
    );
    expect(bars).toHaveLength(2);
    expect(bars.map((bar) => bar.delta)).toEqual([50, 0]);
  });
});

describe('groupDistributions 延迟/计数分组', () => {
  it('时间单位进延迟直方图组，count 进计数分布组，组内按 kind 排序', () => {
    const groups = groupDistributions([
      dist({ kind: 'net.tcp_retrans', unit: 'count' }),
      dist({ kind: 'vfs.fsync', unit: 'microseconds' }),
      dist({ kind: 'blockio.latency', unit: 'microseconds' }),
    ]);
    expect(groups.map((group) => group.name)).toEqual(['延迟直方图', '计数分布']);
    expect(groups[0].distributions.map((item) => item.kind)).toEqual(['blockio.latency', 'vfs.fsync']);
    expect(groups[1].distributions.map((item) => item.kind)).toEqual(['net.tcp_retrans']);
  });

  it('只有 count 分布时不产出空的延迟组', () => {
    const groups = groupDistributions([dist({ kind: 'memory.oom', unit: 'count' })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe('计数分布');
  });
});

describe('qualityChips 质量降级徽标', () => {
  it('只输出非空项，带中文文案与主题', () => {
    const chips = qualityChips({ valid: 12, stale: 2, unsupported: 0 });
    expect(chips.map((chip) => chip.quality)).toEqual(['valid', 'stale']);
    expect(chips[0].theme).toBe('success');
    expect(chips[1].theme).toBe('warning');
    expect(chips[1].label).toBe('过期补发 2');
    expect(chips[1].hint).toContain('observed_at');
  });

  it('undefined / 全空不产出徽标；hasDegradedQuality 识别降级样本', () => {
    expect(qualityChips(undefined)).toEqual([]);
    expect(hasDegradedQuality({ valid: 5 })).toBe(false);
    expect(hasDegradedQuality({ valid: 5, stale: 1 })).toBe(true);
    expect(hasDegradedQuality({ unsupported: 3 })).toBe(true);
    expect(hasDegradedQuality(undefined)).toBe(false);
  });
});

describe('事件时间线分组', () => {
  it('sortEventsDesc 按 observed_at 倒序', () => {
    const sorted = sortEventsDesc([
      event({ id: 1, observed_at: '2026-12-13T10:02:11Z' }),
      event({ id: 3, observed_at: '2026-12-13T12:00:00Z' }),
      event({ id: 2, observed_at: '2026-12-13T11:00:00Z' }),
    ]);
    expect(sorted.map((row) => row.id)).toEqual([3, 2, 1]);
  });

  it('groupEventsByDay 按本地日期分组，组内倒序，跳过非法时间', () => {
    const groups = groupEventsByDay([
      event({ id: 1, observed_at: '2026-12-13T10:02:11' }),
      event({ id: 2, observed_at: '2026-12-13T22:30:00' }),
      event({ id: 3, observed_at: '2026-12-12T08:00:00' }),
      event({ id: 4, observed_at: 'not-a-time' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].events.map((row) => row.id)).toEqual([2, 1]);
    expect(groups[1].events.map((row) => row.id)).toEqual([3]);
  });

  it('eventSummary：数值按单位换算 + 资源', () => {
    expect(eventSummary(event({ value: 1, unit: 'count', resource_id: 'res-node-1' }))).toBe('1 次 · res-node-1');
    expect(eventSummary(event({ kind: 'vfs.fsync', value: 820, unit: 'microseconds', resource_id: 'vdb' }))).toBe('820 μs · vdb');
    expect(eventSummary(event({ value: 0, unit: 'count', resource_id: '' }))).toBe('');
  });
});

describe('isLatencyUnit', () => {
  it('仅 ns/μs 是延迟单位', () => {
    expect(isLatencyUnit('nanoseconds')).toBe(true);
    expect(isLatencyUnit('microseconds')).toBe(true);
    expect(isLatencyUnit('count')).toBe(false);
    expect(isLatencyUnit('')).toBe(false);
  });
});
