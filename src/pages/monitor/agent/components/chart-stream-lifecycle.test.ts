import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Chart from './chart.vue';

const { createMonitorAgentTaskMock, fetchEventSourceMock } = vi.hoisted(() => ({
  createMonitorAgentTaskMock: vi.fn(),
  fetchEventSourceMock: vi.fn(),
}));

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: fetchEventSourceMock,
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/monitor', query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/service/index', () => ({
  monitorApi: {
    createMonitorAgentTask: createMonitorAgentTaskMock,
  },
}));

vi.mock('@/store/modules/user', () => ({
  getUserStore: () => ({ userInfo: {} }),
}));

vi.mock('@/hooks/useDynamicTableHeight', () => ({
  useDynamicTableHeight: () => ({ tableHeight: { value: '600px' } }),
}));

vi.mock('@/utils/func', () => ({
  formatDate: (value: string) => value,
}));

vi.mock('tdesign-vue-next', () => ({
  DialogPlugin: { confirm: vi.fn() },
  MessagePlugin: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('tdesign-icons-vue-next', () => ({
  ChatBubbleHistoryFilledIcon: { template: '<span />' },
  CheckCircleIcon: { template: '<span />' },
  LoadingIcon: { template: '<span />' },
  SearchIcon: { template: '<span />' },
  TaskFilledIcon: { template: '<span />' },
}));

vi.mock('./chart-send.vue', () => ({
  default: { name: 'ChartSend', template: '<div />' },
}));

vi.mock('./counts.vue', () => ({
  default: { name: 'Counts', template: '<div />' },
}));

describe('monitor agent chart stream lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('stops the active event stream when the component unmounts', async () => {
    const toggleMock = vi.fn();
    let streamOptions: {
      signal: AbortSignal;
      onmessage: (event: { data: string }) => void;
    };
    fetchEventSourceMock.mockImplementation((_url, options) => {
      streamOptions = options;
      return new Promise(() => {});
    });
    createMonitorAgentTaskMock.mockResolvedValue({ task_id: 'task-1', task_count: 1 });

    const wrapper = shallowMount(Chart, {
      props: {
        casesList: [{ case_id: 'case-1', type: 'analysis', content: 'check stream cleanup' }],
      },
      attrs: {
        onToggle: toggleMock,
      },
      global: {
        directives: { loading: () => {} },
        stubs: {
          TIcon: true,
          TInput: true,
          TInputAdornment: true,
          TTag: true,
        },
      },
    });

    await wrapper.find('.history-item').trigger('click');
    await flushPromises();

    const sendEvent = (data: string) => {
      if (!streamOptions.signal.aborted) streamOptions.onmessage({ data });
    };
    sendEvent('{"event_type":"output","payload":{"output":[{"content":"before unmount"}]}}');
    expect(toggleMock).toHaveBeenCalledTimes(1);

    wrapper.unmount();

    expect.soft(streamOptions.signal.aborted).toBe(true);
    sendEvent('{"event_type":"output","payload":{"output":[{"content":"after unmount"}]}}');
    expect.soft(toggleMock).toHaveBeenCalledTimes(1);
  });

  it('does not start an event stream when task creation finishes after unmount', async () => {
    let resolveTask: (value: { task_id: string; task_count: number }) => void;
    createMonitorAgentTaskMock.mockReturnValue(new Promise((resolve) => {
      resolveTask = resolve;
    }));

    const wrapper = shallowMount(Chart, {
      props: {
        casesList: [{ case_id: 'case-1', type: 'analysis', content: 'check pending task cleanup' }],
      },
      global: {
        directives: { loading: () => {} },
        stubs: {
          TIcon: true,
          TInput: true,
          TInputAdornment: true,
          TTag: true,
        },
      },
    });

    await wrapper.find('.history-item').trigger('click');
    expect(createMonitorAgentTaskMock).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    resolveTask!({ task_id: 'task-after-unmount', task_count: 1 });
    await flushPromises();

    expect(fetchEventSourceMock).not.toHaveBeenCalled();
  });

  it('stops the previous event stream before starting another one', async () => {
    const streamSignals: AbortSignal[] = [];
    fetchEventSourceMock.mockImplementation((_url, options) => {
      streamSignals.push(options.signal);
      return new Promise(() => {});
    });
    createMonitorAgentTaskMock
      .mockResolvedValueOnce({ task_id: 'task-1', task_count: 1 })
      .mockResolvedValueOnce({ task_id: 'task-2', task_count: 1 });

    const wrapper = shallowMount(Chart, {
      props: {
        casesList: [
          { case_id: 'case-1', type: 'analysis', content: 'check first stream cleanup' },
          { case_id: 'case-2', type: 'analysis', content: 'check second stream cleanup' },
        ],
      },
      global: {
        directives: { loading: () => {} },
        stubs: {
          TIcon: true,
          TInput: true,
          TInputAdornment: true,
          TTag: true,
        },
      },
    });

    const historyItems = wrapper.findAll('.history-item');
    await historyItems[0].trigger('click');
    await flushPromises();
    await historyItems[1].trigger('click');
    await flushPromises();

    expect(streamSignals).toHaveLength(2);
    expect(streamSignals[0].aborted).toBe(true);
    expect(streamSignals[1].aborted).toBe(false);

    wrapper.unmount();
  });

  it('clears the active stream reference when the stream ends normally', async () => {
    let streamOptions: {
      onmessage: (event: { data: string }) => void;
    };
    fetchEventSourceMock.mockImplementation((_url, options) => {
      streamOptions = options;
      return new Promise(() => {});
    });
    createMonitorAgentTaskMock.mockResolvedValue({ task_id: 'task-1', task_count: 1 });

    const wrapper = shallowMount(Chart, {
      props: {
        casesList: [{ case_id: 'case-1', type: 'analysis', content: 'check stream completion cleanup' }],
      },
      global: {
        directives: { loading: () => {} },
        stubs: {
          TIcon: true,
          TInput: true,
          TInputAdornment: true,
          TTag: true,
        },
      },
    });

    await wrapper.find('.history-item').trigger('click');
    await flushPromises();

    streamOptions!.onmessage({ data: '{"event_type":"stream_ended"}' });

    expect((wrapper.vm as unknown as { activeStreamController: AbortController | null }).activeStreamController).toBeNull();

    wrapper.unmount();
  });
});
