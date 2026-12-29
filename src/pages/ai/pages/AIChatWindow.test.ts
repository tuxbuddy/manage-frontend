import { ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiHttpError } from '@/pages/ai/utils/aiErrors';
import AIChatWindow from './AIChatWindow.vue';

const currentProject = ref(1);

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  describeTask: vi.fn(),
  start: vi.fn(),
  prepared: vi.fn(),
  loadSession: vi.fn(),
  resumeSession: vi.fn(),
  doNewChat: vi.fn(),
  resetForProject: vi.fn(),
  discardPending: vi.fn(),
  clearSelection: vi.fn(),
  getVisibleSessionId: vi.fn(),
  restoreSelection: vi.fn(),
  replace: vi.fn(),
  warn: vi.fn(),
  query: { project_id: '1', asset_agent: '2', asset_resource: 'host-2', alert_id: '4', repository_analysis_id: '' },
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/manage/ai', query: mocks.query }),
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@/manage/projectScope', async () => {
  const { ref } = await import('vue');
  return { useProjectScope: () => ({ projects: ref([{ id: 1 }, { id: 3 }]), projectId: currentProject, bindScope: vi.fn() }) };
});
vi.mock('@/service/ai', () => ({
  default: { getSession: mocks.getSession },
  normalizeApiBody: (data: unknown) => data,
}));
vi.mock('@/service/repository', () => ({ default: { describeRepositoryAIAnalysis: mocks.describeTask } }));
vi.mock('tdesign-vue-next', () => ({ MessagePlugin: { warning: mocks.warn, error: mocks.warn } }));
vi.mock('tdesign-icons-vue-next', () => ({
  ChatAddIcon: { template: '<span />' },
  SearchIcon: { template: '<span />' },
  TimeIcon: { template: '<span />' },
}));
vi.mock('./Chat.vue', () => ({
  default: {
    name: 'Chat',
    template: '<div />',
    methods: {
      loadSession: mocks.loadSession,
      startPreparedAnalysis: mocks.start,
      loadPreparedAnalysis: mocks.prepared,
      doNewChat: mocks.doNewChat,
      resetForProject: mocks.resetForProject,
      resumeSession: mocks.resumeSession,
      getVisibleSessionId: mocks.getVisibleSessionId,
    },
  },
}));
vi.mock('./History.vue', () => ({
  default: {
    name: 'History',
    template: '<div />',
    methods: { clearSelection: mocks.clearSelection, restoreSelection: mocks.restoreSelection, discardPending: mocks.discardPending },
  },
}));
vi.mock('./Progress.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/pages/ai/components/ChatToastHost.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/pages/ai/components/PanelHeader.vue', () => ({ default: { template: '<div><slot name="actions"/></div>' } }));

function mountWindow() {
  const wrapper = mount(AIChatWindow, {
    global: {
      stubs: {
        TLoading: { template: '<div class="test-loading" :data-busy="String(loading)"><slot/></div>', props: ['loading'] },
        TButton: { template: '<button><slot/></button>' },
        TInput: true,
        TSelect: { name: 'TSelect', template: '<div />' },
        TOption: true,
        TSpace: true,
        TTag: true,
      },
    },
  });
  const history = wrapper.getComponent({ name: 'History' });
  const select = (id: string) => history.vm.$emit('select', id, id);
  return { wrapper, history, select };
}

describe('history selection ownership', () => {
  beforeEach(() => {
    currentProject.value = 1;
    mocks.resumeSession.mockReturnValue(false);
    mocks.replace.mockResolvedValue(undefined);
  });
  afterEach(() => {
    mocks.query.repository_analysis_id = '';
    vi.resetAllMocks();
  });

  it('discards old streams and late readings when the selected project changes', async () => {
    const previous = Promise.withResolvers<unknown>();
    mocks.getSession.mockReturnValueOnce(previous.promise).mockResolvedValueOnce({ title: 'checked' });
    const { wrapper, select } = mountWindow();
    select('saved');
    expect(mocks.getSession.mock.calls[0][2]).toBe(1);
    currentProject.value = 3;
    expect(mocks.getSession.mock.calls[0][1].aborted).toBe(true);
    expect(mocks.discardPending).toHaveBeenCalledOnce();
    expect(mocks.resetForProject).toHaveBeenCalledOnce();
    expect(mocks.clearSelection).toHaveBeenCalledOnce();
    previous.resolve({ title: 'stale readings' });
    await flushPromises();
    expect(mocks.loadSession).not.toHaveBeenCalled();
    select('saved');
    await flushPromises();
    expect(mocks.getSession.mock.calls[1][2]).toBe(3);
    expect(mocks.loadSession.mock.calls).toEqual([['saved', { title: 'checked' }]]);
    wrapper.unmount();
  });

  it('never displays a late detail response over the newer selection', async () => {
    const first = Promise.withResolvers<unknown>();
    mocks.getSession.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ title: 'second' });
    const { wrapper, select } = mountWindow();
    select('a');
    select('b');
    await flushPromises();
    first.resolve({ title: 'first' });
    await flushPromises();
    expect(wrapper.get('.header-title-text').text()).toBe('second');
    expect(mocks.loadSession.mock.calls).toEqual([['b', { title: 'second' }]]);
    expect(mocks.getSession.mock.calls[0][1].aborted).toBe(true);
    wrapper.unmount();
  });

  it('ignores the first error while the next selection is loading', async () => {
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    mocks.getSession.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { wrapper, select } = mountWindow();
    select('a');
    select('b');
    first.reject(new Error('cancelled'));
    await flushPromises();
    expect(wrapper.get('.test-loading').attributes('data-busy')).toBe('true');
    expect(mocks.warn).not.toHaveBeenCalled();
    second.resolve({ title: 'final' });
    await flushPromises();
    expect(wrapper.get('.test-loading').attributes('data-busy')).toBe('false');
    wrapper.unmount();
  });

  it('discards the previous result when starting a new conversation or unmounting', async () => {
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    mocks.getSession.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { wrapper, select } = mountWindow();
    select('a');
    await wrapper.findAll('button').find((button) => button.text() === '新增会话')!.trigger('click');
    first.resolve({ title: 'old' });
    await flushPromises();
    expect(mocks.doNewChat).toHaveBeenCalledOnce();
    expect(wrapper.find('.header-title-text').exists()).toBe(false);
    select('b');
    wrapper.unmount();
    expect(mocks.getSession.mock.calls[1][1].aborted).toBe(true);
    second.resolve({ title: 'older' });
    await flushPromises();
    expect(mocks.loadSession).not.toHaveBeenCalled();
  });

  it('restores the visible conversation on failure and never relabels its messages', async () => {
    const { wrapper, select } = mountWindow();
    mocks.getSession.mockResolvedValueOnce({ title: 'visible' }).mockRejectedValueOnce(new Error('offline'));
    mocks.getVisibleSessionId.mockReturnValue('a');
    select('a');
    await flushPromises();
    select('b');
    await flushPromises();
    expect(wrapper.get('.header-title-text').text()).toBe('visible');
    expect(mocks.restoreSelection).toHaveBeenCalledWith('a');
    expect(mocks.warn).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it('can reopen a pending stream without requesting a fake server id', async () => {
    mocks.resumeSession.mockReturnValueOnce(true);
    const { wrapper, select } = mountWindow();
    select('pending-local');
    await flushPromises();
    expect(mocks.resumeSession).toHaveBeenCalledWith('pending-local');
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(wrapper.get('.header-title-text').text()).toBe('新会话');
    wrapper.unmount();
  });

  it('does not start an analysis after navigating away while the task is loading', async () => {
    const task = Promise.withResolvers<unknown>();
    mocks.query.repository_analysis_id = 'analysis';
    mocks.describeTask.mockReturnValueOnce(task.promise);
    const { wrapper, select } = mountWindow();
    mocks.getSession.mockResolvedValueOnce({ title: 'selected' });
    select('other');
    task.resolve({ analysis: { session_id: 'repo' }, instruction: 'read task', context: {} });
    await flushPromises();
    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(mocks.start).not.toHaveBeenCalled();
    expect(wrapper.get('.header-title-text').text()).toBe('selected');
    wrapper.unmount();
  });

  it.each([
    [503, 'unavailable', false],
    [401, 'sign in', false],
    [404, 'route not found', false],
    [404, 'SESSION_NOT_FOUND', true],
  ] as const)('handles task detail errors without an unintended retry (%i %s)', async (status, message, start) => {
    mocks.query.repository_analysis_id = 'analysis';
    mocks.describeTask.mockResolvedValue({ analysis: { session_id: 'repo' }, instruction: 'read task', context: {} });
    mocks.getSession.mockRejectedValueOnce(new AiHttpError(status, message));
    const { wrapper } = mountWindow();
    await flushPromises();
    expect(mocks.start).toHaveBeenCalledTimes(start ? 1 : 0);
    expect(mocks.warn).toHaveBeenCalledTimes(start ? 0 : 1);
    wrapper.unmount();
  });

  it('restores a saved analysis from the session envelope without starting another prompt', async () => {
    mocks.query.repository_analysis_id = 'analysis';
    mocks.describeTask.mockResolvedValue({ analysis: { session_id: 'repo' }, instruction: 'read task', context: {} });
    const detail = { session: { session_id: 'repo' }, messages: [{ role: 'user', content: 'saved' }] };
    mocks.getSession.mockResolvedValueOnce(detail);
    const { wrapper } = mountWindow();
    await flushPromises();
    expect(mocks.prepared).toHaveBeenCalledWith('repo', 'read task', detail, expect.any(AbortSignal));
    expect(mocks.start).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('drops host and alert references on a department change', async () => {
    const { wrapper } = mountWindow();
    wrapper.getComponent({ name: 'TSelect' }).vm.$emit('change', 3);
    await flushPromises();
    expect(mocks.replace).toHaveBeenCalledWith({ path: '/manage/ai', query: { project_id: '3' } });
    wrapper.unmount();
  });
});
