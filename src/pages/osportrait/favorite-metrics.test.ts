import { flushPromises, shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import OSPortrait from './index.vue';

const { errorMock, metricSelectStub, updateListFavoritesMock } = vi.hoisted(() => ({
  errorMock: vi.fn(),
  metricSelectStub: {
    name: 'MetricSelect',
    props: ['collectLabels'],
    emits: ['collect'],
    template: '<div />',
  },
  updateListFavoritesMock: vi.fn(),
}));

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue')>()),
  onMounted: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/osportrait/overview', query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/service/index', () => ({
  portraitApi: {
    updateListFavorites: updateListFavoritesMock,
  },
  projectsApi: {},
}));

vi.mock('tdesign-vue-next', () => ({
  MessagePlugin: { error: errorMock },
}));

vi.mock('./components/metric-select.vue', () => ({ default: metricSelectStub }));
vi.mock('./components/lineChartBox.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./components/tableDialog.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./components/tagsDialog.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/cust-date-picker/index.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/utils/func', () => ({ validateIP: vi.fn() }));

vi.mock('echarts/core', () => ({ init: vi.fn(), use: vi.fn() }));
vi.mock('echarts/charts', () => ({ LineChart: {} }));
vi.mock('echarts/components', () => ({ GridComponent: {}, TooltipComponent: {} }));
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {} }));
vi.mock('tvision-color', () => ({ Color: {} }));

describe('favorite metrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('restores the previous favorites when persistence fails', async () => {
    const wrapper = shallowMount(OSPortrait, {
      global: { config: { warnHandler: () => undefined } },
    });
    const metricSelect = wrapper.findComponent({ name: 'MetricSelect' });

    updateListFavoritesMock.mockResolvedValueOnce({});
    metricSelect.vm.$emit('collect', 'cpu_usage');
    await flushPromises();
    expect(metricSelect.props('collectLabels')).toEqual(['cpu_usage']);

    updateListFavoritesMock.mockRejectedValueOnce(new Error('request failed'));
    metricSelect.vm.$emit('collect', 'mem_used');
    await flushPromises();

    expect(metricSelect.props('collectLabels')).toEqual(['cpu_usage']);
    expect(errorMock).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it('serializes saves and does not let an older failure overwrite newer favorites', async () => {
    let rejectFirstRequest: (error: Error) => void;
    const firstRequest = new Promise((_, reject) => {
      rejectFirstRequest = reject;
    });
    updateListFavoritesMock.mockReturnValueOnce(firstRequest).mockResolvedValueOnce({});

    const wrapper = shallowMount(OSPortrait, {
      global: { config: { warnHandler: () => undefined } },
    });
    const metricSelect = wrapper.findComponent({ name: 'MetricSelect' });

    metricSelect.vm.$emit('collect', 'cpu_usage');
    metricSelect.vm.$emit('collect', 'mem_used');
    await Promise.resolve();

    expect(updateListFavoritesMock).toHaveBeenCalledTimes(1);
    rejectFirstRequest!(new Error('request failed'));
    await flushPromises();

    expect(updateListFavoritesMock).toHaveBeenCalledTimes(2);
    expect(updateListFavoritesMock).toHaveBeenLastCalledWith({
      json_value_str: JSON.stringify({ metricCollect: ['cpu_usage', 'mem_used'] }),
    });
    expect(metricSelect.props('collectLabels')).toEqual(['cpu_usage', 'mem_used']);
    wrapper.unmount();
  });

  it('rolls back to the last persisted favorites when consecutive saves fail', async () => {
    updateListFavoritesMock
      .mockRejectedValueOnce(new Error('first failure'))
      .mockRejectedValueOnce(new Error('second failure'));

    const wrapper = shallowMount(OSPortrait, {
      global: { config: { warnHandler: () => undefined } },
    });
    const metricSelect = wrapper.findComponent({ name: 'MetricSelect' });

    metricSelect.vm.$emit('collect', 'cpu_usage');
    metricSelect.vm.$emit('collect', 'mem_used');
    await flushPromises();

    expect(updateListFavoritesMock).toHaveBeenCalledTimes(2);
    expect(metricSelect.props('collectLabels')).toEqual([]);
    wrapper.unmount();
  });
});
