import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import DiskChart from '../components/lineChartBox.vue';

vi.mock('@/components/card-info/index.vue', () => ({
  default: { template: '<section><slot name="title" /><slot /></section>' },
}));
vi.mock('@/components/charts/chart-line/index.vue', () => ({
  default: { name: 'LineChart', props: ['options'], template: '<div data-test="chart" />' },
}));

/** mountChart：挂载磁盘图表测试组件。 */
function mountChart(series: object[]) {
  return mount(DiskChart, {
    props: {
      data: { name: 'disk_usage', data: series },
      metricData: [{ metric_name: 'disk_usage', unit: '%', tags: ['name'] }],
    },
    global: {
      stubs: {
        TLoading: { template: '<div><slot /></div>' },
        TTooltip: true, TTag: true, TIcon: true, TRadioGroup: true, TRadioButton: true,
      },
    },
  });
}

const optical = { tags: { name: '/dev/sr0' }, data_series: ['100', '100'], time_series: ['1', '2'] };
const fullDisk = { tags: { name: '/dev/mapper/data' }, data_series: ['100', '99'], time_series: ['1', '2'] };

describe('disk capacity chart integration', () => {
  it('uses only data disks for chart and peak alarm while preserving a truly full disk', async () => {
    const raw = [optical, fullDisk];
    const wrapper = mountChart(raw);
    await nextTick();
    const options = wrapper.findComponent({ name: 'LineChart' }).props('options');
    expect(options.series).toHaveLength(1);
    expect(options.series[0].name).toBe('/dev/mapper/data');
    expect(options.series[0].data).toEqual([[1000, 100], [2000, 99]]);
    expect(wrapper.find('.status-dot').classes()).toContain('danger');
    expect(wrapper.text()).toContain('已排除 1 个光盘设备');
    expect(raw).toHaveLength(2);
    wrapper.unmount();
  });

  it('clears stale chart and alarm when refreshed data contains only optical devices', async () => {
    const wrapper = mountChart([optical, fullDisk]);
    await nextTick();
    await wrapper.setProps({ data: { name: 'disk_usage', data: [optical] } });
    expect(wrapper.findComponent({ name: 'LineChart' }).exists()).toBe(false);
    expect(wrapper.text()).toContain('当前仅有光盘设备数据');
    expect(wrapper.find('.status-dot').classes()).not.toContain('danger');
    expect(wrapper.find('.box-footer').exists()).toBe(false);
    wrapper.unmount();
  });
});
