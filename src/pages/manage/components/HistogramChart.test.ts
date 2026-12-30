import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { bucketBars } from '@/pages/manage/utils/kernel-observability';
import HistogramChart from './HistogramChart.vue';

function chart() {
  return mount(HistogramChart, {
    props: {
      kind: 'blockio.latency', title: '块设备延迟', unit: 'microseconds',
      bars: bucketBars([{ le: 10, count: 95 }, { le: 100, count: 100 }], 'microseconds'),
      p50: 10, p95: 10, p99: 100, totalCount: 100, sampleCount: 1,
    },
    global: { stubs: { ElTooltip: true, ElTag: true } },
  });
}

describe('直方图的证据范围', () => {
  it('旧服务没有范围字段时保留显示，原始分布截断时提示核对', async () => {
    const wrapper = chart();
    expect(wrapper.find('[data-testid="histogram-coverage"]').exists()).toBe(false);
    expect(wrapper.get('.hist-chart__count').text()).toBe('1 个批次 / 100 次');
    await wrapper.setProps({ truncated: true, granularity: 'raw' });
    expect(wrapper.get('[data-testid="histogram-coverage"]').text()).toContain('只覆盖部分批次');
    await wrapper.setProps({ truncated: false });
    expect(wrapper.find('[data-testid="histogram-coverage"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('区分残缺批次和有效批次，不把缺失证据显示为零延迟', async () => {
    const wrapper = chart();
    await wrapper.setProps({ truncated: true, incompleteSamples: 3 });
    const coverage = () => wrapper.get('[data-testid="histogram-coverage"]').text();
    expect(coverage()).toContain('已排除 3 个分桶不完整的批次');
    expect(coverage()).toContain('仅代表其余完整批次');
    await wrapper.setProps({ bars: [], totalCount: 0, sampleCount: 0 });
    expect(coverage()).toContain('无法确认延迟');
    expect(wrapper.get('.hist-chart__empty-hint').text()).toContain('已收到批次');
    expect(wrapper.text()).not.toContain('节点未上报');
    expect(wrapper.get('.hist-chart__count').text()).toBe('无完整批次');
    expect(wrapper.findAll('.hist-chart__stats b').map(x => x.text())).toEqual(['-', '-', '-']);
    wrapper.unmount();
  });

  it.each([['1m', '1 分钟'], ['5m', '5 分钟'], ['1h', '1 小时']])('标明 %s 汇总，不伪造零批次', async (granularity, label) => {
    const wrapper = chart();
    await wrapper.setProps({ granularity, sampleCount: 0 });
    expect(wrapper.get('[data-testid="histogram-coverage"]').text()).toContain(`${label}汇总`);
    expect(wrapper.get('.hist-chart__count').text()).toBe('100 次观测');
    const coverage = () => wrapper.get('[data-testid="histogram-coverage"]');
    expect(coverage().text()).toContain('整个时间桶');
    expect(coverage().text()).not.toContain('旧版');
    await wrapper.setProps({ legacyRollup: true });
    expect(coverage().text()).toContain('汇总包含旧版数据');
    expect(coverage().text()).toContain('可能偏高');
    expect(coverage().classes()).toContain('partial');
    expect(wrapper.text()).not.toContain('0 个批次');
    wrapper.unmount();
  });
});
