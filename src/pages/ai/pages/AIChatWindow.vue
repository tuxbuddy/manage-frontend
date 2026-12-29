<template>
  <div class="chat-page">
    <div class="chat-header">
      <div class="header-title">
        <span class="ai-wordmark ai-wordmark--brand header-logo">AI</span>
        <span class="header-sep" />
        <span v-if="currentSummary" class="header-title-text">{{ currentSummary }}</span>
        <!-- 部门作用域：AI 与主机/仓库页共用同一 project_id，切换即写回路由与记忆 -->
        <t-select
          v-if="projects.length > 0"
          :model-value="projectId"
          class="header-project-select"
          size="small"
          borderless
          auto-width
          @change="onProjectChange"
        >
          <t-option v-for="item in projects" :key="item.id" :value="item.id" :label="item.name" />
        </t-select>
        <!-- 页面上下文：让用户看见"AI 正在参考哪个页面/哪个对象"，并可一键取消 -->
        <span v-if="pageContextTip" class="header-context-tip" :title="pageContextTip">
          <span class="header-context-tip__label">参考</span>
          <span class="header-context-tip__text">{{ pageContextTip }}</span>
          <button
            type="button"
            class="header-context-tip__close"
            aria-label="取消参考当前页面"
            @click="dismissPageContext"
          >
            ✕
          </button>
        </span>
      </div>
    </div>

    <div v-if="repositoryAnalysis" class="repository-analysis-bar">
      <div>
        <strong>仓库任务辅助分析</strong>
        <span>
          {{ repositoryAnalysis.context.repository_name }} · {{ repositoryAnalysis.context.error_code || '无错误码' }}
        </span>
      </div>
      <t-space size="small">
        <t-tag variant="light">{{ repositoryAnalysis.analysis.status }}</t-tag>
        <t-button
          v-if="canRetryRepositoryTask"
          size="small"
          variant="outline"
          :loading="repositoryActionLoading"
          @click="retryRepositoryTask"
        >
          由服务端重试
        </t-button>
      </t-space>
    </div>

    <div ref="chatBody" class="chat-body" :class="{ 'is-compact': compact }">
      <div v-show="!historyCollapsed" class="history-sidebar-wrap">
        <div class="history-search-wrap" @keydown.esc="dismissHistory">
          <t-input v-model="historyKeyword" placeholder="搜索历史会话" clearable class="history-search-input">
            <template #suffix-icon>
              <search-icon />
            </template>
          </t-input>
          <button v-if="compact" type="button" class="history-back" @click="dismissHistory">返回对话</button>
        </div>
        <chat-history
          ref="historyRef"
          :keyword="historyKeyword"
          @select="onSelectSession"
          @new-chat="onNewChat"
          @delete="onDeleteSession"
        />
      </div>
      <div v-show="!compact || historyCollapsed" class="chat-right">
        <div class="chat-content">
          <div class="main-content-area">
            <div v-show="!compact || !showProgress" class="chat-panel">
              <panel-header title="" :border="false">
                <template #actions>
                  <t-button class="history-toggle" theme="default" variant="text" size="small" @click="handleHistory">
                    <template #icon><time-icon /></template>
                    历史记录
                  </t-button>
                  <t-button theme="default" variant="text" size="small" @click="handleNewChat">
                    <template #icon><chat-add-icon /></template>
                    新增会话
                  </t-button>
                </template>
              </panel-header>
              <div class="chat-panel-body">
                <t-loading inheritColor :loading="sessionLoading" size="small">
                  <chat-session
                    ref="chatRef"
                    :project-id="projectId"
                    @session-placeholder="onSessionPlaceholder"
                    @session-bound="onSessionBound"
                    @session-finished="onSessionFinished"
                  />
                </t-loading>
              </div>
            </div>
            <div
              v-show="showProgress"
              class="progress-panel"
              role="region"
              aria-label="工具详情"
              @keydown.esc.stop="dismissProgress"
            >
              <chat-progress-panel />
            </div>
          </div>
        </div>
      </div>
    </div>
    <chat-toast-host />
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  SSE_EVENT_DETAIL_OPENER_KEY,
  type SseEventDetailOpenOptions,
  type SseEventDetailFormat,
  PROGRESS_PANEL_TITLE_KEY,
  PROGRESS_PANEL_BODY_KEY,
  PROGRESS_PANEL_FORMAT_KEY,
} from '@/pages/ai/utils/sseEventDetail';
import { ChatAddIcon, SearchIcon, TimeIcon } from 'tdesign-icons-vue-next';
import PanelHeader from '@/pages/ai/components/PanelHeader.vue';
import { AiHttpError } from '@/pages/ai/utils/aiErrors';
import { summaryToTitle } from '@/pages/ai/utils/sessionTitle';
import ChatSession from './Chat.vue';
import ChatHistory from './History.vue';
import ChatProgressPanel from './Progress.vue';
import ChatToastHost from '@/pages/ai/components/ChatToastHost.vue';
import aiApi, { normalizeApiBody } from '@/service/ai';
import repositoryApi from '@/service/repository';
import { RepositoryTaskStatus } from '@/pages/repository/types';
import { useProjectScope } from '@/manage/projectScope';
import { clearPageSelection, pageContextLabel } from '@/manage/pageContext';

const route = useRoute();
const router = useRouter();

// 与其余项目域页面共用作用域：进入 AI 页先把 project_id 回填进 query。
const { projects, projectId, bindScope } = useProjectScope();

/** 页面上下文提示：进入 AI 页时读取上一条业务页面，用户可主动取消参考。 */
const pageContextTip = ref(pageContextLabel(projectId.value));

/** 同时清除选中的页面上下文和提示文字，后续提问不再携带这份上下文。 */
function dismissPageContext() {
  clearPageSelection();
  pageContextTip.value = '';
}

/** 记住选中的部门并更新路由，使后续请求使用同一作用域。 */
function onProjectChange(value: number) {
  const id = Number(value);
  if (id === projectId.value || !projects.value.some((item) => item.id === id)) return;
  // 主机、告警和仓库分析都与原部门绑定，不能带到下一个部门。
  dismissPageContext();
  localStorage.setItem('LAST_PROJECT_ID', String(id));
  router.replace({ path: route.path, query: { project_id: String(id) } });
}
const repositoryAnalysis = ref<any>(null);
const repositoryActionLoading = ref(false);
let repositoryActionPoller: number | undefined;

const canRetryRepositoryTask = computed(() => {
  const status = repositoryAnalysis.value?.context?.task_status;
  return status === 'FAILED' || status === 'PARTIAL_SUCCESS';
});

/** 从会话详情多种响应结构里取短标题（优先 session.title） */
function extractSessionTitle(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const o = data as Record<string, unknown>;
  if (typeof o.title === 'string' && o.title.trim()) return o.title.trim();
  const {session} = o;
  if (session && typeof session === 'object') {
    const t = (session as Record<string, unknown>).title;
    if (typeof t === 'string' && t.trim()) return t.trim();
  }
  const nested = o.data;
  if (nested && typeof nested === 'object') {
    const d = nested as Record<string, unknown>;
    if (typeof d.title === 'string' && d.title.trim()) return d.title.trim();
  }
  return '';
}

/** 从会话详情多种响应结构里取 summary */
function extractSessionSummary(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const o = data as Record<string, unknown>;
  if (typeof o.summary === 'string' && o.summary.trim()) return o.summary.trim();
  const {session} = o;
  if (session && typeof session === 'object') {
    const s = (session as Record<string, unknown>).summary;
    if (typeof s === 'string' && s.trim()) return s.trim();
  }
  const nested = o.data;
  if (nested && typeof nested === 'object') {
    const d = nested as Record<string, unknown>;
    if (typeof d.summary === 'string' && d.summary.trim()) return d.summary.trim();
  }
  return '';
}

/** 进展面板（工具卡片 SSE_EVENT_DETAIL 触发打开） */
const chatBody = ref<HTMLElement>();
const compact = ref(false);
let resize: ResizeObserver | undefined;
let returnTo: HTMLElement | undefined;
const showProgress = ref(false);
const historyCollapsed = ref(true);

/** 按实际聊天区宽度决定能否同时容纳侧栏。 */
function measurePanels() {
  const width = chatBody.value?.clientWidth;
  if (width) compact.value = width < 760;
}

/** 面板切换完成后再将焦点移至可见控件。 */
function focusPanel(selector: string) {
  nextTick(() => chatBody.value?.querySelector<HTMLElement>(selector)?.focus());
}

/** 从历史列表返回对话并恢复入口焦点。 */
function dismissHistory() {
  historyCollapsed.value = true;
  focusPanel('.history-toggle');
}
const progressPanelTitle = ref('');
const progressPanelBody = ref('');
const progressPanelFormat = ref<SseEventDetailFormat>('plaintext');

const openProgress = () => {
  showProgress.value = true;
};

/** 手动打开时记录触发控件，自动出现的结果不占用小屏的主对话。 */
function openProgressWithDetail(opts: SseEventDetailOpenOptions) {
  measurePanels();
  if (opts.automatic && (compact.value || !historyCollapsed.value)) return;
  if (compact.value) {
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  }
  progressPanelTitle.value = opts.title;
  progressPanelBody.value = opts.content;
  progressPanelFormat.value = opts.format ?? 'plaintext';
  openProgress();
  if (compact.value) focusPanel('.progress-header-back');
}

/**
 * 关闭进展侧栏。原浮窗版本还会同步调整窗口宽度并平移 position，
 * 现在路由页里 main + progress 用 flex 比例分配宽度，关掉即可，无需算尺寸。
 */
function closeSidePanel() {
  returnTo = undefined;
  showProgress.value = false;
  progressPanelTitle.value = '';
  progressPanelBody.value = '';
  progressPanelFormat.value = 'plaintext';
}

/** 关闭详情并回到原来的工具卡片。 */
function dismissProgress() {
  const trigger = returnTo;
  closeSidePanel();
  if (compact.value && trigger) nextTick(() => trigger.focus());
}

const chatRef = ref<InstanceType<typeof ChatSession> | null>(null);
const historyRef = ref<InstanceType<typeof ChatHistory> | null>(null);
const sessionLoading = ref(false);
const currentSummary = ref('');
/** 历史会话搜索关键词 */
const historyKeyword = ref('');

// 只允许最后一次选择完成导航。已开始解析的响应即使晚于取消信号到达也会被丢弃。
let selection: AbortController | undefined;

/** 撤销当前详情读取，避免迟到的结果覆盖新会话。 */
function cancelSelection() {
  selection?.abort();
  selection = undefined;
  sessionLoading.value = false;
}

/** 从历史列表回到空会话，保留其他会话的后台响应。 */
function onNewChat() {
  if (compact.value) historyCollapsed.value = true;
  cancelSelection();
  closeSidePanel();
  chatRef.value?.doNewChat();
  currentSummary.value = '';
}

/** 从工具栏新建会话，同时取消历史列表的选中状态。 */
function handleNewChat() {
  historyRef.value?.clearSelection();
  onNewChat();
}

// 切换部门后旧的会话详情必须重新核权，不能从尚在生成的流恢复。
// 首次拉取可见部门时会从 0 初始化，保留本次页面的任务入口。
watch(projectId, (current, previous) => {
  if (!previous || current === previous) return;
  cancelSelection();
  closeSidePanel();
  dismissPageContext();
  if (repositoryActionPoller) window.clearInterval(repositoryActionPoller);
  repositoryActionPoller = undefined;
  repositoryAnalysis.value = null;
  currentSummary.value = '';
  historyRef.value?.clearSelection();
  historyRef.value?.discardPending();
  chatRef.value?.resetForProject();
}, { flush: 'sync' });

/** 释放删除会话对应的本地响应流。 */
function onDeleteSession(id: string) {
  chatRef.value?.forgetSession(id);
}

/** 优先恢复本地会话，历史详情只在仍选中该会话时显示。 */
async function onSelectSession(id: string, titleFromList = '', summaryFromList = '') {
  if (compact.value) dismissHistory();
  cancelSelection();
  closeSidePanel();
  const listTitle = typeof titleFromList === 'string' ? titleFromList.trim() : '';
  const listSummary = typeof summaryFromList === 'string' ? summaryFromList.trim() : '';
  if (chatRef.value?.resumeSession(id)) {
    currentSummary.value = id.startsWith('pending-') ? '新会话' : listTitle || summaryToTitle(listSummary);
    return;
  }
  const request = new AbortController();
  selection = request;
  sessionLoading.value = true;
  try {
    if (id.startsWith('pending-')) throw new Error('临时会话已结束');
    const raw = await aiApi.getSession(id, request.signal, projectId.value);
    if (request.signal.aborted) return;
    const data = normalizeApiBody<Record<string, unknown>>(raw);
    chatRef.value?.loadSession(id, data);
    currentSummary.value = extractSessionTitle(data) || listTitle
      || summaryToTitle(extractSessionSummary(data) || listSummary);
  } catch {
    if (request.signal.aborted) return;
    historyRef.value?.restoreSelection(chatRef.value?.getVisibleSessionId() || '');
    MessagePlugin.warning('无法打开会话，请稍后重试');
  } finally {
    if (selection === request) {
      selection = undefined;
      sessionLoading.value = false;
    }
  }
}

/** 将正在等待服务端编号的会话置顶并选中。 */
function onSessionPlaceholder(payload: { clientKey: string }) {
  cancelSelection();
  closeSidePanel();
  historyRef.value?.addPlaceholderSession?.(payload.clientKey);
  currentSummary.value = '新会话';
}

function onSessionBound(payload: { clientKey: string; sessionId: string }) {
  historyRef.value?.bindPlaceholderToRealId?.(payload.clientKey, payload.sessionId);
}

function parseSummaryFromResponse(json: unknown): string {
  if (!json || typeof json !== 'object') return '';
  const j = json as Record<string, unknown>;
  if (j.code === 0 && j.data && typeof j.data === 'object') {
    const d = j.data as Record<string, unknown>;
    if (typeof d.summary === 'string') return d.summary;
  }
  if (typeof j.summary === 'string') return j.summary;
  return '';
}

/** 兼容不同响应层次，缺少标题时返回空串以保留现有展示。 */
function parseTitleFromResponse(json: unknown): string {
  if (!json || typeof json !== 'object') return '';
  const j = json as Record<string, unknown>;
  if (j.code === 0 && j.data && typeof j.data === 'object') {
    const d = j.data as Record<string, unknown>;
    if (typeof d.title === 'string' && d.title.trim()) return d.title.trim();
  }
  if (typeof j.title === 'string' && j.title.trim()) return j.title.trim();
  return '';
}

/** 在服务端确认会话编号后刷新对应的历史条目。 */
async function onSessionFinished(payload: { sessionId: string }) {
  const sid = payload.sessionId;
  if (!sid || sid.startsWith('pending-')) return;
  try {
    const json = await aiApi.getSessionSummary(sid);
    const title = parseTitleFromResponse(json);
    if (title) {
      historyRef.value?.updateSessionTitle?.(sid, title);
      if (historyRef.value?.getCurrentSessionId?.() === sid) {
        currentSummary.value = title;
      }
    }
    // 摘要只用于后续上下文压缩，不进侧栏/头部展示。
    const summary = parseSummaryFromResponse(json);
    if (!summary) return;
    historyRef.value?.updateSessionSummary?.(sid, summary);
  } catch (e) {
    console.warn('fetch session summary failed', e);
  }
}

/** 仓库详情请求明确报告会话不存在时，才允许从原任务提示启动新分析。 */
async function restorePreparedAnalysis(id: string, instruction: string, signal: AbortSignal) {
  let raw: unknown;
  try {
    raw = await aiApi.getSession(id, signal, projectId.value);
  } catch (error) {
    // 仅在明确返回尚无会话时启动。临时断网或权限错误不能触发重复提交。
    if (signal.aborted) return;
    if (!(error instanceof AiHttpError && error.status === 404 && error.message === 'SESSION_NOT_FOUND')) throw error;
    await chatRef.value?.startPreparedAnalysis(id, instruction, signal);
    return;
  }
  if (signal.aborted) return;
  const session = normalizeApiBody<Record<string, unknown>>(raw);
  if (!session || (!Array.isArray(session.history) && !Array.isArray(session.messages))) {
    throw new Error('invalid session response');
  }
  await chatRef.value?.loadPreparedAnalysis(id, instruction, session, signal);
}

/** loadRepositoryAnalysis：加载仓库分析上下文，并按会话是否存在恢复或启动分析。 */
async function loadRepositoryAnalysis() {
  const analysisId = String(route.query.repository_analysis_id || '').trim();
  if (!analysisId) return;
  const request = new AbortController();
  selection = request;
  const { signal } = request;
  try {
    const response = await repositoryApi.describeRepositoryAIAnalysis({ analysis_id: analysisId });
    if (signal.aborted) return;
    if (!response?.analysis?.session_id || !response?.instruction) throw new Error('analysis response is incomplete');
    const { session_id: id } = response.analysis;
    const { instruction } = response;
    repositoryAnalysis.value = response;
    currentSummary.value = `仓库任务 ${response.context?.error_code || response.context?.task_type || ''}`.trim();
    if (route.query.repository_analysis_start === '1') {
      const query = { ...route.query };
      delete query.repository_analysis_start;
      await router.replace({ path: route.path, query });
      if (!signal.aborted) await chatRef.value?.startPreparedAnalysis(id, instruction, signal);
      return;
    }
    await restorePreparedAnalysis(id, instruction, signal);
  } catch (error: any) {
    if (!signal.aborted) MessagePlugin.error(error?.msg || '加载仓库任务分析失败');
  } finally {
    if (selection === request) selection = undefined;
  }
}

/** appendRepositoryFeedback：将用户确认的执行结果关联到分析会话。 */
async function appendRepositoryFeedback(actionTaskId: string, actionResult: string) {
  const sessionId = repositoryAnalysis.value?.analysis?.session_id;
  if (!sessionId) return;
  const response: any = await repositoryApi.appendRepositoryAIFeedback({
    session_id: sessionId,
    action_task_id: actionTaskId,
    action_result: actionResult,
  });
  if (response?.analysis) repositoryAnalysis.value.analysis = response.analysis;
}

/** trackRepositoryAction：轮询用户创建的任务，并在终态回传反馈。 */
function trackRepositoryAction(taskId: string) {
  if (repositoryActionPoller) window.clearInterval(repositoryActionPoller);
  repositoryActionPoller = window.setInterval(async () => {
    try {
      const response: any = await repositoryApi.describeRepositoryTask({ task_id: taskId });
      const status = response?.task?.status;
      if (![RepositoryTaskStatus.Success, RepositoryTaskStatus.Failed, RepositoryTaskStatus.Canceled,
        RepositoryTaskStatus.PartialSuccess].includes(status)) return;
      if (repositoryActionPoller) window.clearInterval(repositoryActionPoller);
      repositoryActionPoller = undefined;
      const result = RepositoryTaskStatus[status as RepositoryTaskStatus]?.toUpperCase() || 'UNKNOWN';
      await appendRepositoryFeedback(taskId, result);
    } catch {
      // 继续轮询；管理面的短暂错误不得改变仓库任务。
    }
  }, 5000);
}

/** retryRepositoryTask：显式创建仓库重试任务并跟踪其执行反馈。 */
async function retryRepositoryTask() {
  const sourceTaskId = repositoryAnalysis.value?.analysis?.task_id;
  const sessionId = repositoryAnalysis.value?.analysis?.session_id;
  if (!sourceTaskId || !sessionId) return;
  repositoryActionLoading.value = true;
  try {
    const response: any = await repositoryApi.retryRepositoryTask({ task_id: sourceTaskId });
    const task = response?.task;
    if (!task?.id) throw new Error('retry response is incomplete');
    await appendRepositoryFeedback(task.id, 'TASK_CREATED');
    MessagePlugin.success(`重试任务已创建：${task.id}`);
    trackRepositoryAction(task.id);
  } catch (error: any) {
    MessagePlugin.error(error?.msg || '创建重试任务失败');
  } finally {
    repositoryActionLoading.value = false;
  }
}

onMounted(() => {
  measurePanels();
  if (chatBody.value && typeof ResizeObserver !== 'undefined') {
    resize = new ResizeObserver(measurePanels);
    resize.observe(chatBody.value);
  }
  bindScope();
  loadRepositoryAnalysis();
});
onBeforeUnmount(() => {
  resize?.disconnect();
  cancelSelection();
  if (repositoryActionPoller) window.clearInterval(repositoryActionPoller);
});

/** 历史侧栏展开/收起 */
const handleHistory = () => {
  historyCollapsed.value = !historyCollapsed.value;
  if (compact.value && !historyCollapsed.value) focusPanel('.history-search-input input');
};

provide('openProgress', openProgress);
provide('backToChat', dismissProgress);
provide(PROGRESS_PANEL_TITLE_KEY, progressPanelTitle);
provide(PROGRESS_PANEL_BODY_KEY, progressPanelBody);
provide(PROGRESS_PANEL_FORMAT_KEY, progressPanelFormat);
provide(SSE_EVENT_DETAIL_OPENER_KEY, openProgressWithDetail);
</script>

<style lang="less" scoped>
@import '../style/common.less';

/* 部门切换：与主机/仓库页共用 project_id，切换后对话请求即带新部门。
   t-select 默认 width:100%，在 flex 行里会把头部撑出横向滚动（1280 下实测溢出 32px），
   这里按内容宽度收窄并给上限，长部门名走省略。 */
.header-context-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 300px;
  height: 22px;
  margin-left: 10px;
  padding: 0 6px;
  border: 1px solid #ddd;
  border-radius: 3px;
  background: #f5f6f7;
  color: rgba(0, 0, 0, 0.6);
  font-size: 12px;
  line-height: 20px;
}

.header-context-tip__label {
  flex: none;
  color: #0052d9;
}

.header-context-tip__text {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.header-context-tip__close {
  flex: none;
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: rgba(0, 0, 0, 0.4);
  font-size: 11px;
  cursor: pointer;
}

.header-context-tip__close:hover {
  color: #0052d9;
}

.header-project-select {
  margin-left: 8px;
  flex-shrink: 0;
  width: auto;
  max-width: 200px;

  :deep(.t-select__wrap),
  :deep(.t-select-input) {
    width: auto !important;
    max-width: 200px;
  }

  :deep(.t-input__inner) {
    text-overflow: ellipsis;
  }
}

/**
 * 聊天窗卡片化：白底 + 细边 + 圆角 + 轻阴影，跟主框架灰底背景区隔；
 * overflow:hidden 让内部 chat-header 顶部圆角自动继承。
 * 高度策略：flex:1 + min-height:0 让卡片在 .ai-route 弹性容器里精确填满。
 */
.chat-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--td-bg-color-container, #fff);
  border: 1px solid var(--td-border-level-2-color, #dcdcdc);
  border-radius: 6px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
}

.repository-analysis-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--td-component-stroke);
  background: var(--td-bg-color-secondarycontainer);

  > div {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  span {
    color: var(--td-text-color-secondary);
    overflow-wrap: anywhere;
  }
}

@media (max-width: 720px) {
  .repository-analysis-bar {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
