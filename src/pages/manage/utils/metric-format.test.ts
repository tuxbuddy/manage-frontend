import { describe, expect, it } from 'vitest';
import { formatMetric, latestRowsFromSeries } from './metric-format';
import type { MetricSample } from '@/manage/api';

function sample(metric: string, value: number, ts: number): MetricSample {
  return { id: 0, agent_id: 1, metric, value, tags: '', ts };
}

describe('formatMetric', () => {
  it('百分比指标保持百分比', () => {
    expect(formatMetric('cpu_usage', 12.345)).toBe('12.35%');
    expect(formatMetric('mem_usage', 66)).toBe('66.00%');
  });

  it('KB 指标按内存单位展示', () => {
    expect(formatMetric('mem_used_kb', 1024 * 1024)).toBe('1.00 GB');
    expect(formatMetric('mem_total_kb', 512)).toBe('0.5 MB');
  });

  it('cpu_count 取整，其余保留两位小数', () => {
    expect(formatMetric('cpu_count', 8)).toBe('8');
    expect(formatMetric('load1', 1.234)).toBe('1.23');
  });

  it('非有限值展示为占位符', () => {
    expect(formatMetric('cpu_usage', Number.NaN)).toBe('-');
  });
});

describe('latestRowsFromSeries', () => {
  it('取每个指标序列的末点', () => {
    const rows = latestRowsFromSeries([
      { metric: 'cpu_usage', samples: [sample('cpu_usage', 10, 1000), sample('cpu_usage', 20, 1060)] },
      { metric: 'mem_usage', samples: [sample('mem_usage', 40, 1060)] },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].metric).toBe('cpu_usage');
    expect(rows[0].value).toBe(20);
    expect(rows[0].ts).toBe(1060);
    expect(rows[1].metric).toBe('mem_usage');
  });

  it('空序列的指标被跳过', () => {
    expect(latestRowsFromSeries([{ metric: 'cpu_usage', samples: [] }])).toHaveLength(0);
  });
});
