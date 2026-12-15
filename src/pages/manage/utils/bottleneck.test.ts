// 系统瓶颈分布 / 最热主机纯计算层的回归测试。
// 重点锁定：阈值与标签同源、无采样不出假行、单主机展示峰值、按 agent_id 去重与 top 折叠。
import { describe, expect, it } from 'vitest';
import {
  RESOURCE_LEVEL_LABEL,
  RESOURCE_LEVEL_THEME,
  isUsageMetric,
  metricLevel,
  summarizeHotHosts,
  type HotHostMetricInput,
} from './bottleneck';

const agents = [
  { id: 1, hostname: 'host-a', ip: '10.0.0.1' },
  { id: 2, hostname: 'host-b', ip: '10.0.0.2' },
  { id: 3, hostname: 'host-c', ip: '10.0.0.3' },
  { id: 4, hostname: 'host-d', ip: '10.0.0.4' },
];

const samples = (rows: Array<[number, number]>) =>
  rows.map(([agent_id, value]) => ({ agent_id, value }));

describe('metricLevel 分档阈值', () => {
  it('占用类指标 70 偏高、90 高危，边界取等号', () => {
    expect(metricLevel('cpu_usage', 69.99)).toBe('ok');
    expect(metricLevel('cpu_usage', 70)).toBe('warn');
    expect(metricLevel('mem_usage', 89.99)).toBe('warn');
    expect(metricLevel('mem_usage', 90)).toBe('danger');
    expect(metricLevel('disk_usage', 100)).toBe('danger');
  });

  it('非占用类指标与非法数值不分档', () => {
    expect(isUsageMetric('rx_bytes')).toBe(false);
    expect(metricLevel('rx_bytes', 99)).toBe('ok');
    expect(metricLevel('cpu_usage', Number.NaN)).toBe('ok');
  });

  it('标签与主题映射覆盖三档', () => {
    expect(RESOURCE_LEVEL_LABEL).toEqual({ ok: '正常', warn: '偏高', danger: '高危' });
    expect(RESOURCE_LEVEL_THEME.danger).toBe('danger');
  });
});

describe('summarizeHotHosts', () => {
  it('无采样时不产出「0 台主机」分档行，并标记无数据资源', () => {
    const inputs: HotHostMetricInput[] = [
      { metric: 'cpu_usage', label: 'CPU 使用率', samples: [] },
      { metric: 'mem_usage', label: '内存使用率', samples: [] },
    ];
    const summary = summarizeHotHosts(inputs, agents, { singleHost: true });
    expect(summary.rows).toEqual([]);
    expect(summary.noDataLabels).toEqual(['CPU 使用率', '内存使用率']);
    expect(summary.hotHosts).toEqual({});
    expect(summary.flagged).toBe(0);
  });

  it('按 agent 取窗口最高值，并产出最热主机', () => {
    const inputs: HotHostMetricInput[] = [
      { metric: 'cpu_usage', label: 'CPU 使用率', samples: samples([[1, 10], [1, 55], [2, 72], [3, 91]]) },
    ];
    const summary = summarizeHotHosts(inputs, agents, { singleHost: false });
    expect(summary.hotHosts.cpu_usage).toEqual({ host: 'host-c', value: 91 });
    expect(summary.rows[0]).toMatchObject({ total: 3, ok: 1, warn: 1, danger: 1 });
  });

  it('全项目模式只展示偏高及以上主机，超过 3 台折叠并给出隐藏数', () => {
    const inputs: HotHostMetricInput[] = [
      {
        metric: 'disk_usage',
        label: '磁盘使用率',
        samples: samples([[1, 75], [2, 80], [3, 85], [4, 95]]),
      },
    ];
    const summary = summarizeHotHosts(inputs, agents, { singleHost: false });
    expect(summary.rows[0].top.map((host) => host.agentId)).toEqual([4, 3, 2]);
    expect(summary.rows[0].topHidden).toBe(1);
    expect(summary.flagged).toBe(4);
  });

  it('单主机模式即使正常档也展示当前主机峰值', () => {
    const inputs: HotHostMetricInput[] = [
      { metric: 'cpu_usage', label: 'CPU 使用率', samples: samples([[2, 32.5]]) },
    ];
    const summary = summarizeHotHosts(inputs, agents, { singleHost: true });
    expect(summary.rows[0]).toMatchObject({ total: 1, ok: 1, warn: 0, danger: 0, topHidden: 0 });
    expect(summary.rows[0].top).toEqual([{ agentId: 2, host: 'host-b', value: 32.5 }]);
    expect(summary.hotHosts.cpu_usage).toEqual({ host: 'host-b', value: 32.5 });
    expect(summary.flagged).toBe(0);
  });

  it('重名主机按 agent_id 区分，不互相覆盖计数', () => {
    const dupAgents = [
      { id: 1, hostname: 'clone', ip: '10.0.0.1' },
      { id: 2, hostname: 'clone', ip: '10.0.0.2' },
    ];
    const inputs: HotHostMetricInput[] = [
      { metric: 'mem_usage', label: '内存使用率', samples: samples([[1, 75], [2, 82]]) },
    ];
    const summary = summarizeHotHosts(inputs, dupAgents, { singleHost: false });
    expect(summary.rows[0].total).toBe(2);
    expect(summary.rows[0].top.map((host) => host.agentId)).toEqual([2, 1]);
    expect(summary.flagged).toBe(2);
  });

  it('忽略非法数值样本，缺 agent 时回退 #id', () => {
    const inputs: HotHostMetricInput[] = [
      {
        metric: 'mem_usage',
        label: '内存使用率',
        samples: samples([[9, 50], [9, Number.NaN]]),
      },
    ];
    const summary = summarizeHotHosts(inputs, agents, { singleHost: false });
    expect(summary.rows[0].total).toBe(1);
    expect(summary.rows[0].top).toEqual([]);
    expect(summary.hotHosts.mem_usage).toEqual({ host: '#9', value: 50 });
    expect(summary.rows[0].ok).toBe(1);
  });
});
