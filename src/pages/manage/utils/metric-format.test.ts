import { describe, expect, it } from 'vitest';
import {
  aggregateCounterRates,
  COUNTER_METRICS,
  formatMetric,
  formatRate,
  isCounterMetric,
  latestRowsFromSeries,
  metricUnit,
  parseCounterSource,
  toCounterRates,
  toEpochSeconds,
} from './metric-format';
import type { MetricSample } from '@/manage/api';

function sample(metric: string, value: number, ts: number): MetricSample {
  return { id: 0, agent_id: 1, metric, value, tags: '', ts };
}

describe('isCounterMetric', () => {
  it('识别累计型字节计数器', () => {
    COUNTER_METRICS.forEach((metric) => {
      expect(isCounterMetric(metric)).toBe(true);
    });
  });

  it('普通指标不是累计计数器', () => {
    expect(isCounterMetric('cpu_usage')).toBe(false);
    expect(isCounterMetric('mem_used_kb')).toBe(false);
    expect(isCounterMetric('disk_usage')).toBe(false);
  });
});

describe('toCounterRates', () => {
  it('按真实时间间隔差分成速率', () => {
    const samples = [
      sample('net_rx_bytes', 1000, 1000),
      sample('net_rx_bytes', 2000, 1060),
      sample('net_rx_bytes', 5000, 1120),
    ];
    const rates = toCounterRates(samples);
    expect(rates).toHaveLength(2);
    expect(rates[0].value).toBeCloseTo(1000 / 60, 6);
    expect(rates[1].value).toBeCloseTo(3000 / 60, 6);
    expect(rates[1].ts).toBe(1120);
  });

  it('缺桶（时间间隔变大）时速率仍按真实间隔计算', () => {
    const rates = toCounterRates([sample('net_rx_bytes', 0, 1000), sample('net_rx_bytes', 600, 1060)]);
    expect(rates[0].value).toBeCloseTo(10, 6);
  });

  it('输入乱序时先按时间排序再差分', () => {
    const rates = toCounterRates([sample('net_rx_bytes', 2000, 1060), sample('net_rx_bytes', 1000, 1000)]);
    expect(rates).toHaveLength(1);
    expect(rates[0].value).toBeCloseTo(1000 / 60, 6);
  });

  it('计数器回绕（数值变小）时不产出速率', () => {
    // 回绕后当前值低于此前所有采样点，找不到同源前驱，
    // 宁可丢弃该点，也不能与别的物理机做差分。
    const rates = toCounterRates([sample('net_rx_bytes', 5000, 1000), sample('net_rx_bytes', 10, 1060)]);
    expect(rates).toHaveLength(0);
  });

  it('时间戳相同的相邻点无法配对', () => {
    const rates = toCounterRates([sample('net_rx_bytes', 1000, 1000), sample('net_rx_bytes', 2000, 1000)]);
    expect(rates).toHaveLength(0);
  });

  it('单个采样点无法差分，返回空序列', () => {
    expect(toCounterRates([sample('net_rx_bytes', 1000, 1000)])).toHaveLength(0);
  });

  it('空序列返回空序列', () => {
    expect(toCounterRates([])).toHaveLength(0);
  });

  it('多台克隆机交织上报时不产生基线级假尖峰', () => {
    // 同一 agent 记录承载两台克隆机，累计基线相差 1e12（1 TB），时间上交织上报。
    // 按时间相邻差分会把基线切换当成流量，产生 TB/s 级假尖峰。
    const samples: MetricSample[] = [];
    for (let i = 0; i < 8; i += 1) {
      const ts = 1000 + i * 60;
      samples.push(sample('net_rx_bytes', 1e12 + i * 600, ts));
      samples.push(sample('net_rx_bytes', 2e12 + i * 600, ts + 30));
    }
    const rates = toCounterRates(samples);
    expect(rates.length).toBeGreaterThan(0);
    const max = Math.max(...rates.map((row) => row.value));
    expect(max).toBeLessThan(600);
  });

  it('两台克隆机的值域在窗口内重叠时同样不产生假尖峰', () => {
    // 基线差（500）小于窗口内单台的累计增长，两台机器的值域会重叠，
    // 任何按值域切分的做法都会把它们混在一起。
    const samples: MetricSample[] = [];
    for (let i = 0; i < 10; i += 1) {
      const ts = 1000 + i * 60;
      samples.push(sample('net_rx_bytes', 1e12 + i * 600, ts));
      samples.push(sample('net_rx_bytes', 1e12 + 500 + i * 600, ts + 30));
    }
    const rates = toCounterRates(samples);
    expect(rates.length).toBeGreaterThan(0);
    const max = Math.max(...rates.map((row) => row.value));
    // 真实速率为 10 B/s，重叠场景允许少量错配，但不能出现基线级跳变
    expect(max).toBeLessThan(1000);
  });

  it('样本极少时的跨源跳变被剔除', () => {
    // 只有 3 个采样点：第 2 个点与第 1 个点不同源（基线相差 1e12），
    // 该次差分是基线切换而不是流量，必须被剔除。
    const samples = [
      sample('net_rx_bytes', 1000, 1000),
      sample('net_rx_bytes', 1e12, 1060),
      sample('net_rx_bytes', 1e12 + 100, 1120),
    ];
    const rates = toCounterRates(samples);
    expect(rates).toHaveLength(1);
    expect(rates[0].value).toBeCloseTo(100 / 60, 6);
  });

  it('同一台机器的真实大流量不被误剔除', () => {
    const samples = [
      sample('net_rx_bytes', 0, 1000),
      sample('net_rx_bytes', 1e6, 1060),
      sample('net_rx_bytes', 5e8, 1120),
    ];
    const rates = toCounterRates(samples);
    expect(rates).toHaveLength(2);
    expect(rates[1].value).toBeCloseTo((5e8 - 1e6) / 60, 3);
  });
});

describe('parseCounterSource', () => {
  it('优先用 boot_id，其次用 node', () => {
    expect(parseCounterSource('boot_id=aaa-111,node=worker22622')).toBe('aaa-111');
    expect(parseCounterSource('node=worker22622')).toBe('worker22622');
  });

  it('tag 顺序由服务端 map 遍历决定，解析结果不受影响', () => {
    expect(parseCounterSource('node=worker22622,boot_id=aaa-111')).toBe('aaa-111');
    expect(parseCounterSource('boot_id=aaa-111,node=worker22622')).toBe('aaa-111');
  });

  it('没有可用来源时返回空串', () => {
    expect(parseCounterSource('')).toBe('');
    expect(parseCounterSource('foo=bar')).toBe('');
    expect(parseCounterSource('boot_id=')).toBe('');
  });

  it('值里带等号时按第一个等号切分', () => {
    expect(parseCounterSource('node=a=b')).toBe('a=b');
  });
});

describe('toCounterRates（按来源标识分源）', () => {
  it('带来源标识时按来源分别差分，不产生跨源假尖峰', () => {
    // 两台克隆机共用一条 agent 记录，累计基线相差 1e12，时间上交织上报。
    const samples: MetricSample[] = [];
    for (let i = 0; i < 8; i += 1) {
      const ts = 1000 + i * 60;
      samples.push({ ...sample('net_rx_bytes', 1e12 + i * 600, ts), tags: 'boot_id=aaa,node=host-a' });
      samples.push({ ...sample('net_rx_bytes', 2e12 + i * 600, ts + 30), tags: 'boot_id=bbb,node=host-b' });
    }
    const rates = toCounterRates(samples);
    // 每个来源各 8 个点，首点无前驱 → 各产出 7 个速率
    expect(rates).toHaveLength(14);
    rates.forEach((row) => {
      expect(row.value).toBeCloseTo(600 / 60, 6);
    });
  });

  it('两个来源的值域重叠时也各自独立差分', () => {
    const samples: MetricSample[] = [];
    for (let i = 0; i < 4; i += 1) {
      const ts = 1000 + i * 60;
      samples.push({ ...sample('net_rx_bytes', 1000 + i * 600, ts), tags: 'boot_id=aaa,node=host-a' });
      samples.push({ ...sample('net_rx_bytes', 1005 + i * 600, ts + 30), tags: 'boot_id=bbb,node=host-b' });
    }
    const rates = toCounterRates(samples);
    expect(rates).toHaveLength(6);
    const max = Math.max(...rates.map((row) => row.value));
    expect(max).toBeCloseTo(600 / 60, 6);
  });

  it('带标签与无标签的采样点分区处理，不跨区差分', () => {
    const samples: MetricSample[] = [
      { ...sample('net_rx_bytes', 1e12, 1000), tags: 'boot_id=aaa,node=host-a' },
      { ...sample('net_rx_bytes', 1e12 + 600, 1060), tags: 'boot_id=aaa,node=host-a' },
      { ...sample('net_rx_bytes', 5e12, 1000), tags: '' },
      { ...sample('net_rx_bytes', 5e12 + 600, 1060), tags: '' },
    ];
    const rates = toCounterRates(samples);
    expect(rates).toHaveLength(2);
    rates.forEach((row) => {
      expect(row.value).toBeCloseTo(600 / 60, 6);
    });
  });

  it('来源内计数器回绕时丢弃该点', () => {
    const samples: MetricSample[] = [
      { ...sample('net_rx_bytes', 5000, 1000), tags: 'boot_id=aaa,node=host-a' },
      { ...sample('net_rx_bytes', 10, 1060), tags: 'boot_id=aaa,node=host-a' },
      { ...sample('net_rx_bytes', 610, 1120), tags: 'boot_id=aaa,node=host-a' },
    ];
    const rates = toCounterRates(samples);
    expect(rates).toHaveLength(1);
    expect(rates[0].value).toBeCloseTo(600 / 60, 6);
  });
});

describe('formatMetric', () => {
  it('累计计数器按速率展示', () => {
    expect(formatMetric('net_rx_bytes', 1024)).toBe('1.00 KB/s');
    expect(formatMetric('net_tx_bytes', 1024 * 1024)).toBe('1.00 MB/s');
    expect(formatMetric('rx_bytes', 1024 * 1024 * 1024)).toBe('1.00 GB/s');
    expect(formatMetric('tx_bytes', 512)).toBe('512.00 B/s');
  });

  it('百分比指标保持百分比', () => {
    expect(formatMetric('cpu_usage', 12.345)).toBe('12.35%');
    expect(formatMetric('mem_usage', 66)).toBe('66.00%');
  });

  it('KB 指标按内存单位展示', () => {
    expect(formatMetric('mem_used_kb', 1024 * 1024)).toBe('1.00 GB');
    expect(formatMetric('mem_total_kb', 512)).toBe('0.5 MB');
  });

  it('非累计字节指标保持原单位', () => {
    expect(formatMetric('some_bytes', 1024 * 1024 * 1024)).toBe('1.00 GB');
  });

  it('cpu_count 取整，其余保留两位小数', () => {
    expect(formatMetric('cpu_count', 8)).toBe('8');
    expect(formatMetric('load1', 1.234)).toBe('1.23');
  });

  it('非有限值展示为占位符', () => {
    expect(formatMetric('cpu_usage', Number.NaN)).toBe('-');
    expect(formatMetric('net_rx_bytes', Number.POSITIVE_INFINITY)).toBe('-');
  });
});

describe('formatRate', () => {
  it('按量级切换单位', () => {
    expect(formatRate(0)).toBe('0.00 B/s');
    expect(formatRate(1023)).toBe('1023.00 B/s');
    expect(formatRate(1024)).toBe('1.00 KB/s');
    expect(formatRate(1024 ** 3)).toBe('1.00 GB/s');
  });

  it('负速率保留符号', () => {
    expect(formatRate(-2048)).toBe('-2.00 KB/s');
  });
});

describe('metricUnit', () => {
  it('累计计数器单位为速率单位', () => {
    expect(metricUnit('net_rx_bytes', 'bytes')).toBe('B/s');
  });

  it('其他指标沿用元数据单位', () => {
    expect(metricUnit('cpu_usage', '%')).toBe('%');
    expect(metricUnit('load1')).toBe('');
  });
});

describe('toEpochSeconds', () => {
  it('秒级时间戳原样返回', () => {
    expect(toEpochSeconds(1796790000)).toBe(1796790000);
  });

  it('RFC3339 字符串换算成秒', () => {
    expect(toEpochSeconds('2026-12-09T05:00:00Z')).toBe(Math.floor(Date.parse('2026-12-09T05:00:00Z') / 1000));
  });

  it('非法值返回 0', () => {
    expect(toEpochSeconds('not-a-time')).toBe(0);
    expect(toEpochSeconds(Number.NaN)).toBe(0);
  });
});

describe('aggregateCounterRates', () => {
  it('跨节点累计量级差异很大时仍算出真实速率', () => {
    // 节点 A 自开机累计 17.4TB、节点 B 累计 2.1TB，但两者速率相同
    const samples = [
      sample('net_rx_bytes', 17.4e12, 1000),
      sample('net_rx_bytes', 17.4e12 + 1024, 1060),
      sample('net_rx_bytes', 2.1e12, 1000),
      sample('net_rx_bytes', 2.1e12 + 1024, 1060),
    ];
    samples[2].agent_id = 2;
    samples[3].agent_id = 2;
    const rates = aggregateCounterRates(samples, 60);
    expect(rates).toHaveLength(1);
    expect(rates[0].value).toBeCloseTo(1024 / 60, 6);
    expect(rates[0].ts).toBe(1020);
  });

  it('参与聚合的节点集合变化时不会产生假尖峰', () => {
    // 桶内只有节点 A，下一桶多出累计量级相差 10 倍的节点 B：
    // 直接对跨节点平均累计值差分会算出几百 GB/s 的假尖峰
    const samples = [
      sample('net_rx_bytes', 17.4e12, 1000),
      sample('net_rx_bytes', 17.4e12 + 1024, 1060),
      sample('net_rx_bytes', 2.1e12, 1060),
      sample('net_rx_bytes', 2.1e12 + 1024, 1120),
    ];
    samples[2].agent_id = 2;
    samples[3].agent_id = 2;
    const rates = aggregateCounterRates(samples, 60);
    const max = Math.max(...rates.map((row) => row.value));
    expect(max).toBeLessThan((1024 / 60) * 2);
  });

  it('RFC3339 字符串时间戳同样按秒差分', () => {
    const samples = [
      { id: 0, agent_id: 1, metric: 'net_rx_bytes', value: 0, tags: '', ts: '2026-12-09T05:00:00Z' } as unknown as MetricSample,
      { id: 0, agent_id: 1, metric: 'net_rx_bytes', value: 600, tags: '', ts: '2026-12-09T05:01:00Z' } as unknown as MetricSample,
    ];
    const rates = aggregateCounterRates(samples, 60);
    expect(rates).toHaveLength(1);
    expect(rates[0].value).toBeCloseTo(10, 6);
  });

  it('单个采样点无法差分，返回空序列', () => {
    expect(aggregateCounterRates([sample('net_rx_bytes', 100, 1000)], 60)).toHaveLength(0);
  });

  it('空输入返回空序列', () => {
    expect(aggregateCounterRates([], 60)).toHaveLength(0);
  });

  it('克隆机交织上报聚合后不产生假尖峰', () => {
    const samples: MetricSample[] = [];
    for (let i = 0; i < 8; i += 1) {
      const ts = 1000 + i * 60;
      samples.push(sample('net_rx_bytes', 1e12 + i * 600, ts));
      samples.push(sample('net_rx_bytes', 2e12 + i * 600, ts + 30));
    }
    const rates = aggregateCounterRates(samples, 60);
    const max = Math.max(...rates.map((row) => row.value));
    expect(max).toBeLessThan(600);
  });

  it('since 参数剔除预热窗口的速率', () => {
    const samples = [
      sample('net_rx_bytes', 1000, 1000),
      sample('net_rx_bytes', 2000, 1060),
      sample('net_rx_bytes', 3000, 1120),
    ];
    expect(aggregateCounterRates(samples, 60, 'net_rx_bytes', 1100)).toHaveLength(1);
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
