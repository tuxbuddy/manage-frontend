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
  MoreIcon: { template: '<span />' },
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
        't-popconfirm': {
          name: 'TPopconfirm',
          emits: ['confirm'],
          template: '<button class="test-confirm" @click="$emit(`confirm`)"/>',
        },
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

  it('discards cancelled placeholders without dropping real history on project change', async () => {
    mocks.getSessionsList.mockResolvedValueOnce({ sessions: [{ session_id: 'saved' }] });
    const wrapper = mountHistory();
    await flushPromises();
    const history = wrapper.vm as unknown as { addPlaceholderSession(key: string): void; discardPending(): void };
    history.addPlaceholderSession('pending-one');
    history.addPlaceholderSession('pending-two');
    await wrapper.vm.$nextTick();
    expect(wrapper.findAll('.history-item')).toHaveLength(3);
    history.discardPending();
    await wrapper.vm.$nextTick();
    expect(wrapper.findAll('.history-item')).toHaveLength(1);
    wrapper.unmount();
  });

  it('keeps pending conversations created before the first history response', async () => {
    const initial = Promise.withResolvers<unknown>();
    mocks.getSessionsList.mockReturnValueOnce(initial.promise);
    const wrapper = mountHistory();
    const history = wrapper.vm as unknown as { addPlaceholderSession(key: string): void };
    history.addPlaceholderSession('pending-one');
    initial.resolve({ sessions: [{ session_id: 'saved' }] });
    await flushPromises();
    expect(wrapper.findAll('.history-item')).toHaveLength(2);
    expect(wrapper.findAll('.history-item.active')).toHaveLength(1);
    wrapper.unmount();
  });

  it('deduplicates a real id returned during the first history request', async () => {
    const initial = Promise.withResolvers<unknown>();
    mocks.getSessionsList.mockReturnValueOnce(initial.promise);
    const wrapper = mountHistory();
    const history = wrapper.vm as unknown as {
      addPlaceholderSession(key: string): void;
      bindPlaceholderToRealId(key: string, id: string): void;
    };
    history.addPlaceholderSession('pending-one');
    history.bindPlaceholderToRealId('pending-one', 'one');
    initial.resolve({ sessions: [{ session_id: 'one' }] });
    await flushPromises();
    expect(wrapper.findAll('.history-item')).toHaveLength(1);
    expect(wrapper.findAll('.history-item.active')).toHaveLength(1);
    wrapper.unmount();
  });

  it('does not append a previous page to a new search result', async () => {
    const more = Promise.withResolvers<unknown>();
    mocks.getSessionsList.mockResolvedValueOnce({
      sessions: Array.from({ length: 50 }, (_, index) => ({ session_id: String(index) })),
    }).mockReturnValueOnce(more.promise);
    mocks.searchSessions.mockResolvedValueOnce({ sessions: [{ session_id: 'only-result' }] });
    const wrapper = mountHistory();
    await flushPromises();
    await wrapper.get('.history-list').trigger('scroll');
    expect(mocks.getSessionsList).toHaveBeenCalledTimes(2);
    await wrapper.setProps({ keyword: 'new' });
    await vi.advanceTimersByTimeAsync(301);
    await flushPromises();
    more.resolve({ sessions: [{ session_id: 'old-page' }] });
    await flushPromises();
    expect(wrapper.findAll('.history-item')).toHaveLength(1);
    await wrapper.get('.session-content').trigger('click');
    expect(wrapper.emitted('select')?.[0]?.[0]).toBe('only-result');
    wrapper.unmount();
  });

  it('does not reset the visible conversation when deleting a different row', async () => {
    mocks.getSessionsList.mockResolvedValueOnce({ sessions: [{ session_id: 'a' }, { session_id: 'b' }] });
    const wrapper = mountHistory();
    await flushPromises();
    const [first, second] = wrapper.findAll('.history-item');
    await second.get('.session-content').trigger('click');
    await first.get('.session-more').trigger('click');
    await first.get('.test-confirm').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('delete')).toEqual([['a']]);
    expect(wrapper.emitted('new-chat')).toBeUndefined();
    expect(wrapper.findAll('.history-item.active')).toHaveLength(1);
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
