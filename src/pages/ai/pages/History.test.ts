// 历史会话侧栏搜索防抖生命周期：
// 1. 关键词变化后延迟触发一次搜索请求；
// 2. 组件卸载时撤销未触发的定时器，销毁后不再补发请求。
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import History from './History.vue';

const mocks = vi.hoisted(() => ({
  getSessionsList: vi.fn(),
  searchSessions: vi.fn(),
}));

vi.mock('@/service/ai', () => ({
  default: {
    getSessionsList: mocks.getSessionsList,
    searchSessions: mocks.searchSessions,
    pinSession: vi.fn(),
    deleteSession: vi.fn(),
    renameSession: vi.fn(),
    getSession: vi.fn(),
  },
}));

vi.mock('@/pages/ai/components/HistorySessionTitle.vue', () => ({
  default: { props: ['text'], template: '<div>{{ text }}</div>' },
}));

vi.mock('tdesign-vue-next', () => ({
  MessagePlugin: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock('tdesign-icons-vue-next', () => ({
  DeleteIcon: { template: '<span />' },
  DownloadIcon: { template: '<span />' },
  EditIcon: { template: '<span />' },
  StarFilledIcon: { template: '<span />' },
  StarIcon: { template: '<span />' },
}));

function mountHistory(keyword = '') {
  return shallowMount(History, {
    props: { keyword },
    global: {
      stubs: {
        't-loading': true,
        't-input': true,
        't-tooltip': true,
        't-button': true,
        't-popconfirm': true,
      },
    },
  });
}

describe('history keyword debounce lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mocks.getSessionsList.mockResolvedValue({ sessions: [] });
    mocks.searchSessions.mockResolvedValue({ sessions: [] });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('binding a background response never selects it over the active placeholder', async () => {
    const wrapper = mountHistory();
    await flushPromises();
    const history = wrapper.vm as unknown as {
      addPlaceholderSession(key: string): void;
      bindPlaceholderToRealId(key: string, id: string): void;
      getCurrentSessionId(): string;
    };
    history.addPlaceholderSession('pending-one');
    history.addPlaceholderSession('pending-two');
    history.bindPlaceholderToRealId('pending-one', 'one');
    expect(history.getCurrentSessionId()).toBe('pending-two');
    history.bindPlaceholderToRealId('pending-two', 'two');
    expect(history.getCurrentSessionId()).toBe('two');
    wrapper.unmount();
  });

  it('fires one debounced search after the keyword settles', async () => {
    const wrapper = mountHistory();
    await flushPromises();
    expect(mocks.getSessionsList).toHaveBeenCalledTimes(1);

    await wrapper.setProps({ keyword: 'rpm' });
    await vi.advanceTimersByTimeAsync(299);
    expect(mocks.searchSessions).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(mocks.searchSessions).toHaveBeenCalledTimes(1);
    expect(mocks.searchSessions).toHaveBeenCalledWith({ keyword: 'rpm', limit: 50 });
    wrapper.unmount();
  });

  it('cancels the pending debounce timer when unmounted', async () => {
    const wrapper = mountHistory();
    await flushPromises();

    await wrapper.setProps({ keyword: 'rpm' });
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(mocks.searchSessions).not.toHaveBeenCalled();
    expect(mocks.getSessionsList).toHaveBeenCalledTimes(1);
  });
});
