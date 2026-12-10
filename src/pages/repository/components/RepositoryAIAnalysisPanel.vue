<template>
  <section class="repository-ai-panel" aria-label="AI 辅助分析" :aria-busy="streaming">
    <header>
      <div>
        <strong ref="titleRef" tabindex="-1">AI 辅助分析</strong>
        <span>任务日志、规则诊断和脱敏上下文</span>
      </div>
      <t-space size="small">
        <t-tag :theme="statusTheme" variant="light" role="status" aria-live="polite">{{ statusLabel }}</t-tag>
        <t-button size="small" variant="outline" :disabled="streaming" @click="retryAnalysis">
          {{ completed ? '重新分析' : '重试分析' }}
        </t-button>
        <t-button v-if="!hideFullPage" size="small" variant="text" @click="openFullPage">
          完整页面
        </t-button>
      </t-space>
    </header>

    <t-button variant="text" size="small" :aria-pressed="showContext" @click="showContext = !showContext">
      {{ showContext ? '收起发送上下文' : '查看发送上下文' }}
    </t-button>

    <t-alert v-if="errorMessage" theme="error" close>
      {{ errorMessage }}
    </t-alert>
    <div class="analysis-chat" :class="{ 'analysis-chat--context-hidden': !showContext }">
      <ai-chat ref="chatRef" @session-finished="analysisFinished" @session-failed="analysisFailed" />
    </div>
    <chat-toast-host />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AiChat from '@/pages/ai/pages/Chat.vue';
import ChatToastHost from '@/pages/ai/components/ChatToastHost.vue';
import focusRepositoryAnalysis from '../analysis-focus';
import type { RepositoryAnalysisPhase, RepositoryAnalysisUpdate } from '../useRepositoryAnalysis';

const props = defineProps<{
  analysisId: string;
  sessionId: string;
  instruction: string;
  /** 新控制台没有独立的"完整页面"路由，嵌入方可以关掉这个入口。 */
  hideFullPage?: boolean;
}>();

const route = useRoute();
const router = useRouter();
const emit = defineEmits<{
  'state-change': [value: RepositoryAnalysisUpdate];
  reveal: [];
}>();
const chatRef = ref<InstanceType<typeof AiChat> | null>(null);
const titleRef = ref<HTMLElement | null>(null);
const streaming = ref(false);
const completed = ref(false);
const errorMessage = ref('');
const showContext = ref(false);
let disposed = false;

/** reportState：封装本页面复用的数据转换或交互步骤。 */
function reportState(phase: RepositoryAnalysisPhase) {
  if (!disposed) emit('state-change', { analysisId: props.analysisId, sessionId: props.sessionId, phase });
}

/** focusAnalysis：封装本页面复用的数据转换或交互步骤。 */
async function focusAnalysis() {
  await nextTick();
  if (!disposed) focusRepositoryAnalysis(titleRef.value);
}

const statusLabel = computed(() => {
  if (errorMessage.value) return '分析失败';
  if (streaming.value) return '分析中';
  if (completed.value) return '分析完成';
  return '准备中';
});

const statusTheme = computed(() => {
  if (errorMessage.value) return 'danger';
  if (completed.value) return 'success';
  return 'primary';
});

/** startAnalysis：封装本页面复用的数据转换或交互步骤。 */
async function startAnalysis() {
  if (streaming.value || disposed) return;
  errorMessage.value = '';
  completed.value = false;
  streaming.value = true;
  reportState('preparing');
  await nextTick();
  try {
    if (disposed) return;
    if (!chatRef.value) throw new Error('AI 分析组件尚未就绪');
    reportState('streaming');
    await chatRef.value.startPreparedAnalysis(props.sessionId, props.instruction);
  } catch (error: any) {
    if (disposed) return;
    streaming.value = false;
    errorMessage.value = error?.message || '启动 AI 分析失败';
    reportState('failed');
  }
}

/** retryAnalysis：封装本页面复用的数据转换或交互步骤。 */
function retryAnalysis() {
  if (streaming.value || disposed) return;
  emit('reveal');
  startAnalysis();
}

/** analysisFinished：封装本页面复用的数据转换或交互步骤。 */
function analysisFinished(payload: { sessionId: string }) {
  if (disposed || payload.sessionId !== props.sessionId) return;
  streaming.value = false;
  completed.value = true;
  reportState('completed');
}

/** analysisFailed：封装本页面复用的数据转换或交互步骤。 */
function analysisFailed(payload: { sessionId: string; message?: string }) {
  if (disposed || payload.sessionId !== props.sessionId) return;
  streaming.value = false;
  errorMessage.value = payload?.message || 'AI 分析失败，请重试';
  reportState('failed');
}

/** openFullPage：打开操作入口并准备其所需上下文。 */
function openFullPage() {
  router.push({
    path: '/ai/chat',
    query: {
      project_id: route.query.project_id,
      repository_analysis_id: props.analysisId,
    },
  });
}

onMounted(startAnalysis);
onBeforeUnmount(() => {
  disposed = true;
});
defineExpose({ focusAnalysis });
</script>

<style scoped lang="less">
.repository-ai-panel {
  display: grid;
  min-width: 0;
  gap: 12px;
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid var(--td-component-stroke);
}

.repository-ai-panel strong:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 4px;
}

.repository-ai-panel > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.repository-ai-panel > header > div:first-child {
  display: grid;
  gap: 3px;
}

.repository-ai-panel > header span {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.analysis-chat {
  height: min(560px, 58vh);
  min-height: 240px;
  overflow: hidden;
  border: 1px solid var(--td-component-stroke);
  border-radius: 4px;
}

.analysis-chat :deep(.chat-list-with-scroll-btn) {
  position: relative;
  height: 100%;
  overflow: hidden;
}

.analysis-chat :deep(.t-chat) {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.analysis-chat :deep(.t-chat__list) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.analysis-chat--context-hidden :deep(.t-chat__message--user:first-child) {
  display: none;
}

@media (max-width: 900px) {
  .repository-ai-panel > header {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
