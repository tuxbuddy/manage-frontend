import { describe, expect, it } from 'vitest';
import {
  aggregateCounterRates,
  bucketSeriesBySource,
  chartScale,
  COUNTER_METRICS,
  formatChartValue,
  formatDurationText,
  formatMetric,
  formatMetricRaw,
  formatMetricRawCell,
  formatMetricValue,
  formatRate,
  groupMetricsByCatalog,
  groupSeriesBySource,
  isCounterMetric,
  latestCounterValue,
  latestRowsFromSeries,
  mergeMetricChunks,
  metricCatalogItem,
  metricDisplayGroup,
  metricDisplayName,
  metricDisplayUnit,
  metricUnit,
  parseCounterSource,
  parseSourceTags,
  pickCurrentSource,
  scaleBytes,
  sourceLabel,
  summarizePoints,
  toCounterRates,
  toEpochSeconds,
} from './metric-format';
import type { MetricSample } from '@/manage/api';

function sample(metric: string, value: number, ts: number): MetricSample {
  return { id: 0, agent_id: 1, metric, value, tags: '', ts };
}

describe('跨时间分片合并原始样本', () => {
  it('ClickHouse 无行号时按内容和片内重数去重，同秒异源和不同节点不能合并', () => {
    const a = { ...sample('cpu_usage', 71, 121), tags: 'boot_id=A' };
    const b = { ...a, tags: 'boot_id=B' };
    const c = { ...a, agent_id: 9 };
    const d = { ...a, ts: 119 };
    const e = { ...a, value: 0 };
    expect(mergeMetricChunks([[a, a, b, d], [a, b, e, c]])).toEqual([d, a, a, b, e, c]);
  });

  it('关系库沿用主键，按实际时间排序', () => {
    const first = { ...sample('mem_usage', 12, 111), id: 3 };
    const last = { ...first, id: 1, ts: 123 };
    expect(mergeMetricChunks([[last, first], [last]])).toEqual([first, last]);
  });
});

describe('节点快照与累计字节', () => {
  const point = sample('net_rx_bytes', 5000, 1060);
  const start = { ...point, value: 2000, ts: 1000, tags: 'boot_id=A' };
  const end = { ...point, tags: 'boot_id=A' };

  it('保持累计值，使用同一节点同一来源在该时刻的差分，零速率可以显示', () => {
    expect(latestCounterValue(point, [end, start])).toBe(50);
    expect(latestCounterValue(point, [{ ...start, value: 5000 }, end])).toBe(0);
    expect(point.value).toBe(5000);
  });

  it('单点、较早速率、取样后修正和重启不能代替当前速率', () => {
    expect(latestCounterValue(point, [end])).toBeUndefined();
    expect(latestCounterValue({ ...point, ts: 1070 }, [start, end])).toBeUndefined();
    expect(latestCounterValue({ ...point, value: 10000 }, [start, end])).toBeUndefined();
    expect(latestCounterValue(point, [start, { ...end, tags: 'boot_id=B' }])).toBeUndefined();
    expect(latestCounterValue(point, [start, { ...end, agent_id: 4 }])).toBeUndefined();
    expect(latestCounterValue(point, [start, { ...end, metric: 'net_tx_bytes' }])).toBeUndefined();
  });

  it('同秒多来源必须明确选中其中之一', () => {
    const rows = [start, end, { ...end, tags: 'boot_id=B' }];
    expect(latestCounterValue(point, rows)).toBeUndefined();
    expect(latestCounterValue(end, rows)).toBe(50);
  });
});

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
  it('同来源连续两点累计字节不变时速率为零，重启首点不跨来源求差', () => {
    const start = { ...sample('net_rx_bytes', 9000, 120), tags: 'boot_id=a,node=one' };
    const rates = toCounterRates([start, { ...start, ts: 135 }, { ...start, value: 40000, ts: 155, tags: 'boot_id=b,node=one' }]);
    expect(rates.map(({ ts, value }) => [ts, value])).toEqual([[135, 0]]);
  });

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


describe('指标目录（中文名 / 单位 / 分组兜底）', () => {
  it('后端元数据优先于内置目录', () => {
    expect(metricDisplayName('cpu_usage', '处理器占用')).toBe('处理器占用');
    expect(metricDisplayUnit('cpu_usage', '百分比')).toBe('百分比');
    expect(metricDisplayGroup('cpu_usage', '处理器')).toBe('处理器');
  });

  it('元数据缺失时用内置目录兜底，保证中文名与单位可读', () => {
    // 43 环境 metrics_description 只维护了 2 条，其余指标必须靠目录兜底
    expect(metricDisplayName('mem_used_kb')).toBe('已用内存');
    expect(metricDisplayName('disk_total_kb')).toBe('磁盘总容量');
    expect(metricDisplayName('net_rx_bytes')).toBe('网络接收速率');
    expect(metricDisplayUnit('mem_used_kb')).toBe('KB');
    expect(metricDisplayUnit('disk_usage')).toBe('%');
    expect(metricDisplayUnit('net_rx_bytes')).toBe('B/s');
    expect(metricDisplayGroup('mem_used_kb')).toBe('内存');
    expect(metricDisplayGroup('disk_usage')).toBe('磁盘');
    expect(metricDisplayGroup('net_tx_bytes')).toBe('网络');
  });

  it('目录里没有的指标按命名规则推断保守默认值', () => {
    expect(metricCatalogItem('custom_usage').kind).toBe('percent');
    expect(metricCatalogItem('custom_kb').kind).toBe('kilobytes');
    expect(metricCatalogItem('custom_other').kind).toBe('number');
    expect(metricDisplayName('custom_other')).toBe('custom_other');
  });
});

describe('formatMetricValue', () => {
  it('百分比指标数值与单位分开返回', () => {
    expect(formatMetricValue('cpu_usage', 6.684)).toEqual({ text: '6.68', unit: '%' });
  });

  it('KB 指标按量级换算成 GB / MB', () => {
    expect(formatMetricValue('mem_used_kb', 15581504)).toEqual({ text: '14.86', unit: 'GB' });
    expect(formatMetricValue('mem_total_kb', 512)).toEqual({ text: '0.5', unit: 'MB' });
  });

  it('累计计数器按速率单位换算', () => {
    expect(formatMetricValue('net_rx_bytes', 1024 * 1024)).toEqual({ text: '1.00', unit: 'MB/s' });
  });

  it('计数指标取整，时长指标转成可读文本', () => {
    expect(formatMetricValue('cpu_count', 15.6)).toEqual({ text: '16', unit: '核' });
    expect(formatMetricValue('uptime', 90061)).toEqual({ text: '1 天 1 小时', unit: '' });
    expect(formatDurationText(3600)).toBe('1 小时 0 分钟');
    expect(formatDurationText(120)).toBe('2 分钟');
  });

  it('非有限值展示为占位符', () => {
    expect(formatMetricValue('cpu_usage', Number.NaN).text).toBe('-');
  });
});

describe('scaleBytes', () => {
  it('按量级切换单位', () => {
    expect(scaleBytes(1024)).toEqual({ value: 1, unit: 'KB' });
    expect(scaleBytes(1024 ** 3)).toEqual({ value: 1, unit: 'GB' });
    expect(scaleBytes(2048, 'KB')).toEqual({ value: 2, unit: 'MB' });
  });
});

describe('parseSourceTags / sourceLabel', () => {
  it('标签顺序不影响解析结果', () => {
    expect(parseSourceTags('boot_id=aaa,node=worker1')).toEqual({ bootId: 'aaa', node: 'worker1' });
    expect(parseSourceTags('node=worker1,boot_id=aaa')).toEqual({ bootId: 'aaa', node: 'worker1' });
  });

  it('来源展示名优先用节点名，其次 boot_id 前缀', () => {
    expect(sourceLabel('boot_id=abcdef123456,node=worker1')).toBe('worker1');
    expect(sourceLabel('boot_id=abcdef123456')).toBe('abcdef12');
    expect(sourceLabel('')).toBe('历史数据（无来源标记）');
  });
});

describe('groupSeriesBySource / bucketSeriesBySource', () => {
  const multi = (): MetricSample[] => {
    // 两台克隆机的上报在时间轴上交织，量级差异明显
    const rows: MetricSample[] = [];
    for (let i = 0; i < 4; i += 1) {
      rows.push({ ...sample('disk_usage', 7.5, 1000 + i * 30), tags: 'boot_id=aaa,node=host-a' });
      rows.push({ ...sample('disk_usage', 2.1, 1015 + i * 30), tags: 'boot_id=bbb,node=host-b' });
    }
    return rows;
  };

  it('按来源拆成多条序列，源内不再互相穿插', () => {
    const series = groupSeriesBySource(multi());
    expect(series).toHaveLength(2);
    const hostA = series.find((item) => item.label === 'host-a')!;
    const hostB = series.find((item) => item.label === 'host-b')!;
    expect(hostA.points.every((point) => point.value === 7.5)).toBe(true);
    expect(hostB.points.every((point) => point.value === 2.1)).toBe(true);
  });

  it('同一来源内单条曲线的极差不会被其它来源拉大', () => {
    const series = groupSeriesBySource(multi());
    const spread = series.map((item) => {
      const values = item.points.map((point) => point.value);
      return Math.max(...values) - Math.min(...values);
    });
    expect(Math.max(...spread)).toBe(0);
  });

  it('分桶降采样按来源分别求均值', () => {
    const rows: MetricSample[] = [
      { ...sample('cpu_usage', 10, 1000), tags: 'boot_id=aaa,node=host-a' },
      { ...sample('cpu_usage', 20, 1010), tags: 'boot_id=aaa,node=host-a' },
      { ...sample('cpu_usage', 99, 1005), tags: 'boot_id=bbb,node=host-b' },
    ];
    const series = bucketSeriesBySource(rows, 60);
    expect(series).toHaveLength(2);
    const hostA = series.find((item) => item.label === 'host-a')!;
    expect(hostA.points).toHaveLength(1);
    expect(hostA.points[0].value).toBe(15);
    const hostB = series.find((item) => item.label === 'host-b')!;
    expect(hostB.points[0].value).toBe(99);
  });

  it('没有来源标记的历史数据归为同一组', () => {
    const series = groupSeriesBySource([
      sample('cpu_usage', 5, 1000),
      sample('cpu_usage', 6, 1030),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0].label).toBe('历史数据（无来源标记）');
  });
});

describe('pickCurrentSource', () => {
  it('取最后仍在上报的来源作为当前来源', () => {
    const series = [
      { key: 'a', label: 'host-a', points: [{ ts: 1000, value: 1 }, { ts: 1100, value: 2 }] },
      { key: 'b', label: 'host-b', points: [{ ts: 1200, value: 3 }] },
    ];
    expect(pickCurrentSource(series)?.label).toBe('host-b');
  });

  it('空序列返回 null', () => {
    expect(pickCurrentSource([])).toBeNull();
  });
});

describe('summarizePoints', () => {
  it('统计当前 / 最大 / 最小 / 平均', () => {
    const stats = summarizePoints([
      { ts: 1, value: 10 },
      { ts: 2, value: 30 },
      { ts: 3, value: 20 },
    ]);
    expect(stats.current).toBe(20);
    expect(stats.max).toBe(30);
    expect(stats.min).toBe(10);
    expect(stats.avg).toBe(20);
    expect(stats.count).toBe(3);
  });

  it('空序列返回 NaN 与 0', () => {
    const stats = summarizePoints([]);
    expect(stats.count).toBe(0);
    expect(Number.isNaN(stats.current)).toBe(true);
  });
});

describe('groupMetricsByCatalog', () => {
  it('按目录分组并保持组内顺序', () => {
    const groups = groupMetricsByCatalog(['net_rx_bytes', 'cpu_usage', 'mem_used_kb']);
    expect(groups.map((item) => item.group)).toEqual(['CPU', '内存', '网络']);
    expect(groups[0].metrics).toEqual(['cpu_usage']);
    expect(groups[1].metrics).toEqual(['mem_used_kb']);
  });

  it('可由外部元数据覆盖分组', () => {
    const groups = groupMetricsByCatalog(['cpu_usage', 'mem_used_kb'], () => '自定义');
    expect(groups).toHaveLength(1);
    expect(groups[0].group).toBe('自定义');
  });
});


describe('chartScale / formatChartValue（图表单位与刻度必须同源）', () => {
  it('KB 指标按量级固定换算单位，整条曲线共用一个单位', () => {
    const scale = chartScale('mem_used_kb', [15581504]);
    expect(scale).toEqual({ divisor: 1024 * 1024, unit: 'GB' });
    // 坐标轴刻度用紧凑位数：>=10 保留 1 位小数
    expect(formatChartValue('mem_used_kb', 15581504, scale)).toBe('14.9');
  });

  it('容量不足 1 GB 时统一用 MB，避免同图内混用单位', () => {
    const scale = chartScale('mem_used_kb', [512 * 1024]);
    expect(scale.unit).toBe('MB');
    expect(formatChartValue('mem_used_kb', 512 * 1024, scale)).toBe('512');
  });

  it('速率指标按量级选 B/s ~ GB/s', () => {
    expect(chartScale('net_rx_bytes', [1024]).unit).toBe('KB/s');
    expect(chartScale('net_rx_bytes', [1024 ** 2 * 5]).unit).toBe('MB/s');
    expect(chartScale('net_rx_bytes', [1024 ** 3 * 2]).unit).toBe('GB/s');
  });

  it('百分比与普通指标不做换算', () => {
    expect(chartScale('cpu_usage', [6.68])).toEqual({ divisor: 1, unit: '%' });
    expect(chartScale('load1', [1.2])).toEqual({ divisor: 1, unit: '' });
  });
});

describe('formatMetricRaw（原始值保留基础单位）', () => {
  it('KB 指标保留 KB，不做换算', () => {
    expect(formatMetricRaw('mem_used_kb', 15581504)).toEqual({ text: '15581504', unit: 'KB' });
  });

  it('累计计数器的原始值是字节数', () => {
    expect(formatMetricRaw('net_rx_bytes', 300244691712)).toEqual({ text: '300244691712', unit: 'B' });
  });

  it('百分比保留百分号', () => {
    expect(formatMetricRaw('cpu_usage', 6.684)).toEqual({ text: '6.68', unit: '%' });
  });
});

describe('formatMetricRawCell（明细表原始值单元格）', () => {
  it('原始单位与展示单位不同才追加单位', () => {
    // KB → GB：展示单位是 GB，原始值必须带 KB 才能核对量级。
    expect(formatMetricRawCell('mem_used_kb', 13804864, 'GB')).toBe('13804864 KB');
    // 展示单位是 B/s，原始值是字节数。
    expect(formatMetricRawCell('net_rx_bytes', 300244691712, 'MB/s')).toBe('300244691712 B');
  });

  it('原始单位与展示单位一致时不重复单位', () => {
    expect(formatMetricRawCell('cpu_usage', 6.684, '%')).toBe('6.68');
  });

  it('无单位指标只给数值', () => {
    expect(formatMetricRawCell('load1', 1.234, '')).toBe('1.23');
  });
});
