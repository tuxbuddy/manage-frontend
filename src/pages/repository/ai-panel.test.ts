import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Panel from './components/RepositoryAIAnalysisPanel.vue';

const mocks = vi.hoisted(() => ({ start: vi.fn(), push: vi.fn() }));
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { project_id: '1' } }),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/pages/ai/components/ChatToastHost.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/pages/ai/pages/Chat.vue', async () => {
  const { defineComponent: component, h: render } = await import('vue');
  return {
    default: component({
      name: 'ChatStub',
      emits: ['session-finished', 'session-failed'],
      /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
      setup(_props, { expose }) {
        expose({ startPreparedAnalysis: mocks.start });
        return () => render('div', 'stream result');
      },
    }),
  };
});
const Button = defineComponent({
  props: ['disabled'],
  emits: ['click'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { slots, emit }) {
    return () => h('button', { disabled: props.disabled, onClick: () => emit('click') }, slots.default?.());
  },
});
/** createPanel：为当前契约测试准备数据或验证结果，保留原有断言。 */
function createPanel() {
  return mount(Panel, {
    props: { analysisId: 'analysis-a', sessionId: 'session-a', instruction: 'bounded context' },
    global: {
      stubs: {
        TButton: Button,
        TSpace: { template: '<div><slot /></div>' },
        TTag: { template: '<span><slot /></span>' },
        TAlert: { template: '<div role="alert"><slot /></div>' },
      },
    },
  });
}
afterEach(() => {
  vi.clearAllMocks();
});

describe('repository AI result panel', () => {
  it('can reveal the submitted context without starting a second analysis', async () => {
    const panel = createPanel();
    await flushPromises();
    expect(panel.find('.analysis-chat').classes()).toContain('analysis-chat--context-hidden');
    const toggle = panel.findAll('button').find((button) => button.text() === '查看发送上下文');
    await toggle?.trigger('click');
    expect(panel.find('.analysis-chat').classes()).not.toContain('analysis-chat--context-hidden');
    expect(mocks.start).toHaveBeenCalledTimes(1);
    panel.unmount();
  });

  it('starts once and disables retry while streaming', async () => {
    const panel = createPanel();
    await flushPromises();
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(panel.find('button').attributes('disabled')).toBeDefined();
    expect(panel.emitted('state-change')?.at(-1)).toEqual([
      { analysisId: 'analysis-a', sessionId: 'session-a', phase: 'streaming' },
    ]);
    panel.unmount();
  });

  it('distinguishes completion, foreign events and an explicit new analysis', async () => {
    const panel = createPanel();
    await flushPromises();
    const chat = panel.findComponent({ name: 'ChatStub' });
    chat.vm.$emit('session-finished', { sessionId: 'other' });
    await flushPromises();
    expect(panel.text()).toContain('分析中');
    chat.vm.$emit('session-finished', { sessionId: 'session-a' });
    await flushPromises();
    expect(panel.text()).toContain('分析完成');
    expect(panel.find('button').text()).toBe('重新分析');
    await panel.find('button').trigger('click');
    await flushPromises();
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(panel.emitted('reveal')).toHaveLength(1);
    panel.unmount();
  });

  it('keeps a stream error beside the result and retries only on request', async () => {
    const panel = createPanel();
    await flushPromises();
    panel
      .findComponent({ name: 'ChatStub' })
      .vm.$emit('session-failed', { sessionId: 'session-a', message: 'service unavailable' });
    await flushPromises();
    expect(panel.find('[role="alert"]').text()).toBe('service unavailable');
    expect(panel.text()).toContain('分析失败');
    expect(mocks.start).toHaveBeenCalledTimes(1);
    await panel.find('button').trigger('click');
    await flushPromises();
    expect(mocks.start).toHaveBeenCalledTimes(2);
    panel.unmount();
  });

  it('shows model initialization failure and opens the existing full-page session', async () => {
    mocks.start.mockRejectedValueOnce(new Error('model unavailable'));
    const panel = createPanel();
    await flushPromises();
    expect(panel.text()).toContain('model unavailable');
    await panel.findAll('button')[1].trigger('click');
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/ai/chat',
      query: { project_id: '1', repository_analysis_id: 'analysis-a' },
    });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    panel.unmount();
  });
});
