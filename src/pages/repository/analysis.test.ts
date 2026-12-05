import { effectScope, nextTick, ref, type EffectScope } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import focusRepositoryAnalysis from './analysis-focus';
import { useRepositoryAnalysis } from './useRepositoryAnalysis';
import type { RepositoryAIAnalysis, RepositoryAIContext } from './types';

const scopes: EffectScope[] = [];
/** context：为当前契约测试准备数据或验证结果，保留原有断言。 */
const context = (taskId: string) => ({ task_id: taskId }) as RepositoryAIContext;
/** analysis：为当前契约测试准备数据或验证结果，保留原有断言。 */
const analysis = (taskId: string) =>
  ({ id: `analysis-${taskId}`, task_id: taskId, session_id: `session-${taskId}` }) as RepositoryAIAnalysis;
/** deferred：为当前契约测试准备数据或验证结果，保留原有断言。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
/** setup：为当前契约测试准备数据或验证结果，保留原有断言。 */
function setup(overrides: Record<string, unknown> = {}) {
  const taskId = ref('task-a');
  const visible = ref(true);
  const buildContext = vi.fn(async (id: string) => ({ context: context(id) }));
  const createAnalysis = vi.fn(async (id: string) => ({
    analysis: analysis(id),
    instruction: 'analyze bounded context',
  }));
  const reveal = vi.fn();
  const scope = effectScope();
  scopes.push(scope);
  const state = scope.run(() =>
    useRepositoryAnalysis({
      taskId,
      visible,
      buildContext,
      createAnalysis,
      reveal,
      /** errorText：为测试返回稳定错误说明。 */
      errorText: (_cause, fallback) => fallback,
      ...overrides,
    }),
  )!;
  return { taskId, visible, buildContext, createAnalysis, reveal, state };
}
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup1() {
  it('requires preview confirmation and only reveals after the preview closes', async () => {
    const { state, createAnalysis, reveal } = setup();
    await state.open();
    expect(state.previewVisible.value).toBe(true);
    expect(createAnalysis).not.toHaveBeenCalled();
    await state.confirm();
    expect(createAnalysis).toHaveBeenCalledTimes(1);
    expect(state.previewVisible.value).toBe(false);
    expect(reveal).not.toHaveBeenCalled();
    state.previewClosed();
    state.previewClosed();
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('viewing an existing answer does not create a session or resend a prompt', async () => {
    const { state, buildContext, createAnalysis, reveal } = setup();
    await state.open();
    await state.confirm();
    state.update({ analysisId: 'analysis-task-a', sessionId: 'session-task-a', phase: 'completed' });
    expect(state.entryLabel.value).toBe('查看分析');
    await state.open();
    await state.open();
    expect(buildContext).toHaveBeenCalledTimes(1);
    expect(createAnalysis).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it('guards double context requests and confirm clicks', async () => {
    const pendingContext = deferred<{ context: RepositoryAIContext }>();
    const pendingAnalysis = deferred<{ analysis: RepositoryAIAnalysis; instruction: string }>();
    const buildContext = vi.fn(() => pendingContext.promise);
    const createAnalysis = vi.fn(() => pendingAnalysis.promise);
    const { state } = setup({ buildContext, createAnalysis });
    const first = state.open();
    await state.open();
    expect(buildContext).toHaveBeenCalledTimes(1);
    pendingContext.resolve({ context: context('task-a') });
    await first;
    const confirm = state.confirm();
    await state.confirm();
    expect(createAnalysis).toHaveBeenCalledTimes(1);
    pendingAnalysis.resolve({ analysis: analysis('task-a'), instruction: 'analyze' });
    await confirm;
  });

  it('discards a context response after cancel or task switch', async () => {
    const pending = deferred<{ context: RepositoryAIContext }>();
    /** buildContext：构建当前任务的分析上下文。 */
    const { state, taskId } = setup({ buildContext: () => pending.promise });
    const request = state.open();
    state.previewVisible.value = false;
    taskId.value = 'task-b';
    pending.resolve({ context: context('task-a') });
    await request;
    expect(state.context.value).toBeNull();
    expect(state.previewVisible.value).toBe(false);
    expect(state.busy.value).toBe(false);
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup2() {
  it('discards session creation after drawer close and ignores foreign stream events', async () => {
    const pending = deferred<{ analysis: RepositoryAIAnalysis; instruction: string }>();
    /** createAnalysis：创建与当前任务关联的分析会话。 */
    const { state, visible } = setup({ createAnalysis: () => pending.promise });
    await state.open();
    const request = state.confirm();
    visible.value = false;
    pending.resolve({ analysis: analysis('task-a'), instruction: 'analyze' });
    await request;
    state.update({ analysisId: 'analysis-task-a', sessionId: 'session-task-a', phase: 'completed' });
    expect(state.analysis.value).toBeNull();
    expect(state.phase.value).toBe('idle');
  });

  it('keeps creation errors visible and permits explicit retry', async () => {
    const createAnalysis = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ analysis: analysis('task-a'), instruction: 'analyze' });
    const { state } = setup({ createAnalysis });
    await state.open();
    await state.confirm();
    expect(state.error.value).toContain('创建 AI');
    expect(state.previewVisible.value).toBe(true);
    expect(state.busy.value).toBe(false);
    await state.confirm();
    expect(state.analysis.value?.id).toBe('analysis-task-a');
    expect(state.error.value).toBe('');
  });

  it('rejects context/session mismatches and ignores other session state', async () => {
    /** createAnalysis：创建与当前任务关联的分析会话。 */
    const { state } = setup({ createAnalysis: async () => ({ analysis: analysis('task-b'), instruction: 'analyze' }) });
    await state.open();
    await state.confirm();
    expect(state.analysis.value).toBeNull();
    expect(state.error.value).not.toBe('');
    state.update({ analysisId: 'foreign', sessionId: 'foreign', phase: 'completed' });
    expect(state.phase.value).toBe('idle');
  });
}

describe('repository analysis entry', () => {
  registerRepositoryContractGroup1();
  registerRepositoryContractGroup2();
});

describe('repository analysis focus', () => {
  it('scrolls only the drawer and focuses the heading without moving the main page', async () => {
    document.body.innerHTML =
      '<section class="layout"><div class="t-drawer">' +
      '<div class="t-drawer__body" style="overflow-y:auto">' +
      '<strong tabindex="-1">Analysis</strong></div></div></section>';
    const layout = document.querySelector('.layout') as HTMLElement;
    const body = document.querySelector('.t-drawer__body') as HTMLElement;
    const title = document.querySelector('strong')!;
    const scrollTo = vi.fn();
    Object.defineProperty(body, 'scrollTo', { value: scrollTo });
    body.scrollTop = 100;
    layout.scrollTop = 125;
    vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({ top: 100 } as DOMRect);
    vi.spyOn(title, 'getBoundingClientRect').mockReturnValue({ top: 600 } as DOMRect);
    focusRepositoryAnalysis(title);
    await nextTick();
    expect(scrollTo).toHaveBeenCalledWith({ top: 584, behavior: 'smooth' });
    expect(document.activeElement).toBe(title);
    expect(layout.scrollTop).toBe(125);
  });

  it('does not scroll the window when no drawer exists', () => {
    document.body.innerHTML = '<strong tabindex="-1">Analysis</strong>';
    const windowScroll = vi.spyOn(window, 'scrollTo');
    focusRepositoryAnalysis(document.querySelector('strong'));
    expect(windowScroll).not.toHaveBeenCalled();
  });
});
