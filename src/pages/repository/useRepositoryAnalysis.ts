import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';
import type { RepositoryAIAnalysis, RepositoryAIContext } from './types';

export type RepositoryAnalysisPhase = 'idle' | 'preparing' | 'streaming' | 'completed' | 'failed';
/** RepositoryAnalysisUpdate：AI 会话更新结果。 */
export type RepositoryAnalysisUpdate = {
  analysisId: string;
  sessionId: string;
  phase: RepositoryAnalysisPhase;
};

/** AnalysisOptions：任务分析构建、请求和页面更新回调。 */
type AnalysisOptions = {
  taskId: Readonly<Ref<string>>;
  visible: Readonly<Ref<boolean>>;
  buildContext: (taskId: string) => Promise<{ context?: RepositoryAIContext }>;
  createAnalysis: (taskId: string) => Promise<{ analysis?: RepositoryAIAnalysis; instruction?: string }>;
  errorText: (error: unknown, fallback: string) => string;
  reveal: () => void;
};

type AnalysisState = ReturnType<typeof createRepositoryAnalysisState>;

/** 为每个任务抽屉创建独立状态，关闭或切换任务时可使旧请求失效。 */
function createRepositoryAnalysisState() {
  const previewVisible = ref(false);
  const previewLoading = ref(false);
  const creating = ref(false);
  const context = ref<RepositoryAIContext | null>(null);
  const analysis = ref<RepositoryAIAnalysis | null>(null);
  const instruction = ref('');
  const phase = ref<RepositoryAnalysisPhase>('idle');
  const error = ref('');

  return {
    previewVisible,
    previewLoading,
    creating,
    context,
    analysis,
    instruction,
    phase,
    error,
    generation: 0,
    revealAfterClose: false,
  };
}

/** 保证异步响应仍属于当前可见任务，避免旧 SSE 会话回填新抽屉。 */
function isCurrentAnalysisRequest(options: AnalysisOptions, state: AnalysisState, request: number, taskId: string) {
  return request === state.generation && options.visible.value && taskId === options.taskId.value;
}

/** 从状态计算入口文案，保持准备、流式分析与已有结果的反馈一致。 */
function repositoryAnalysisLabels(state: AnalysisState) {
  const { previewLoading, creating, phase, analysis } = state;
  const busy = computed(
    () => previewLoading.value || creating.value || ['preparing', 'streaming'].includes(phase.value),
  );
  const entryLabel = computed(() => {
    if (previewLoading.value || creating.value || phase.value === 'preparing') return '正在准备';
    if (phase.value === 'streaming') return '分析中';
    return analysis.value ? '查看分析' : 'AI 分析';
  });
  return { busy, entryLabel };
}

/** 预览入口只准备上下文，确认前不创建分析会话。 */
function repositoryAnalysisPreview(options: AnalysisOptions, state: AnalysisState) {
  const { previewVisible, previewLoading, creating, context, analysis, instruction, phase, error } = state;
  /** reset：重置本页面的临时状态。 */
  function reset() {
    state.generation += 1;
    state.revealAfterClose = false;
    previewVisible.value = false;
    previewLoading.value = false;
    creating.value = false;
    context.value = null;
    analysis.value = null;
    instruction.value = '';
    phase.value = 'idle';
    error.value = '';
  }
  /** open：打开操作入口并准备其所需上下文。 */
  async function open() {
    if (!options.visible.value || !options.taskId.value || previewLoading.value || creating.value) return;
    if (analysis.value) {
      options.reveal();
      return;
    }
    const taskId = options.taskId.value;
    state.generation += 1;
    const request = state.generation;
    previewVisible.value = true;
    previewLoading.value = true;
    error.value = '';
    context.value = null;
    try {
      const response = await options.buildContext(taskId);
      if (!isCurrentAnalysisRequest(options, state, request, taskId) || !previewVisible.value) return;
      if (!response.context || response.context.task_id !== taskId) throw new Error('分析上下文与当前任务不一致');
      context.value = response.context;
    } catch (cause) {
      if (isCurrentAnalysisRequest(options, state, request, taskId))
        error.value = options.errorText(cause, '生成 AI 分析上下文失败');
    } finally {
      if (isCurrentAnalysisRequest(options, state, request, taskId)) previewLoading.value = false;
    }
  }

  return { reset, open };
}

/** 确认创建会话后再展开结果，并只接受该会话的阶段更新。 */
function repositoryAnalysisCreation(options: AnalysisOptions, state: AnalysisState) {
  const { previewVisible, previewLoading, creating, context, analysis, instruction, phase, error } = state;
  /** confirm：确认已经准备好的操作，并保留后端错误用于排障。 */
  async function confirm() {
    const taskId = options.taskId.value;
    if (!previewVisible.value || previewLoading.value || creating.value || context.value?.task_id !== taskId) return;
    const request = state.generation;
    creating.value = true;
    error.value = '';
    try {
      const response = await options.createAnalysis(taskId);
      if (!isCurrentAnalysisRequest(options, state, request, taskId) || !previewVisible.value) return;
      if (
        !response.analysis?.id ||
        !response.analysis.session_id ||
        response.analysis.task_id !== taskId ||
        !response.instruction
      ) {
        throw new Error('AI 分析会话返回不完整或任务不匹配');
      }
      analysis.value = response.analysis;
      instruction.value = response.instruction;
      phase.value = 'preparing';
      state.revealAfterClose = true;
      previewVisible.value = false;
    } catch (cause) {
      if (isCurrentAnalysisRequest(options, state, request, taskId))
        error.value = options.errorText(cause, '创建 AI 分析会话失败');
    } finally {
      if (isCurrentAnalysisRequest(options, state, request, taskId)) creating.value = false;
    }
  }
  /** previewClosed：请求服务端预览，确认前不提交实际变更。 */
  function previewClosed() {
    if (!state.revealAfterClose || !analysis.value || !options.visible.value) return;
    state.revealAfterClose = false;
    options.reveal();
  }
  /** update：封装本页面复用的数据转换或交互步骤。 */
  function update(value: RepositoryAnalysisUpdate) {
    if (
      !options.visible.value ||
      analysis.value?.id !== value.analysisId ||
      analysis.value.session_id !== value.sessionId
    )
      return;
    phase.value = value.phase;
  }

  return { confirm, previewClosed, update };
}

/** 将现有上下文预览、会话创建和关闭清理绑定到任务抽屉生命周期。 */
export function useRepositoryAnalysis(options: AnalysisOptions) {
  const state = createRepositoryAnalysisState();
  const { previewVisible, previewLoading, creating, context, analysis, instruction, phase, error } = state;
  const { busy, entryLabel } = repositoryAnalysisLabels(state);
  const { reset, open } = repositoryAnalysisPreview(options, state);
  const { confirm, previewClosed, update } = repositoryAnalysisCreation(options, state);
  watch([options.taskId, options.visible], reset, { flush: 'sync' });
  watch(
    previewVisible,
    (visible) => {
      if (!visible && !analysis.value) {
        state.generation += 1;
        previewLoading.value = false;
        creating.value = false;
        context.value = null;
      }
    },
    { flush: 'sync' },
  );
  onScopeDispose(reset);

  return {
    previewVisible,
    previewLoading,
    creating,
    context,
    analysis,
    instruction,
    phase,
    error,
    busy,
    entryLabel,
    open,
    confirm,
    previewClosed,
    update,
    reset,
  };
}
