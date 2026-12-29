<template>
  <div class="chat-list-with-scroll-btn">
    <!-- 欢迎区：仅新会话（用户还未发送消息）时居中展示，发送后自动消失 -->
    <div v-if="showWelcome" class="welcome-overlay">
      <div class="welcome-content">
        <p class="welcome-text">{{ WELCOME_ASSISTANT_TEXT }}</p>
        <div v-if="cachedSuggestions.length" class="welcome-suggestions">
          <div
            v-for="(sug, idx) in cachedSuggestions"
            :key="idx"
            class="suggestion-item"
            role="button"
            tabindex="0"
            @click="handleSuggestionClick(sug)"
          >
            <div class="suggestion-item__body">
              <span v-if="sug.category" class="suggestion-item__category">{{ sug.category }}</span>
              <span :class="['suggestion-item__question', !sug.category && 'suggestion-item__question--solo']">{{ sug.prompt }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <t-chat-list
      ref="chatRef"
      :clear-history="false"
      :data="displayChatList"
      :text-loading="loading"
      animation="gradient"
      :show-scroll-button="false"
      @scroll="handleChatScroll"
    >
      <template #content="{ item }">
        <div v-if="String(item.role || '').toLowerCase() === 'cancel'" class="chat-cancel-plain">
          {{ getCancelDisplayText(item) }}
        </div>
        <template v-else>
          <template v-for="(chunk, chunkIdx) in getMessageRenderChunks(item)" :key="chunkIdx">
            <!-- turn_start：一轮次整体可折叠，内含时间轴子片段 -->
            <div v-if="chunk.kind === 'turn'" class="turn-timeline-block">
              <div
                class="turn-timeline-block__header"
                role="button"
                tabindex="0"
                :aria-expanded="chunk.expanded"
                @click="toggleTurnExpanded(realMessageIndex(item), chunk.metaContentIndex)"
                @keydown.enter.prevent="toggleTurnExpanded(realMessageIndex(item), chunk.metaContentIndex)"
                @keydown.space.prevent="toggleTurnExpanded(realMessageIndex(item), chunk.metaContentIndex)"
              >
                <span class="ai-wordmark ai-wordmark--brand turn-timeline-block__logo">AI</span>
                <span class="turn-timeline-block__title"
                  >第 {{ chunk.turn }} 轮次<template v-if="chunk.turnAgentLabel"
                    >&nbsp;- {{ chunk.turnAgentLabel }}</template
                  ></span
                >
                <chevron-up-icon v-if="chunk.expanded" class="turn-timeline-block__chev" aria-hidden="true" />
                <chevron-down-icon v-else class="turn-timeline-block__chev" aria-hidden="true" />
              </div>
              <div v-show="chunk.expanded" class="turn-timeline-block__body">
                <chat-assistant-chunk-segments
                  :chunks="chunk.innerChunks"
                  :message-index="realMessageIndex(item)"
                  :message-role="item.role"
                  :get-event-status="getEventStatus"
                  :format-file-size="formatFileSize"
                  @thinking-collapsed="(e, ci) => handleThinkingCollapsedEvent(e, realMessageIndex(item), ci)"
                  @toggle-sse-expand="toggleSseExpanded"
                  @suggestion-click="handleSuggestionClick"
                  @user-confirm-select="handleUserConfirmSelect"
                  @retry="handleRetry"
                  @open-source="openCitationSource"
                />
              </div>
            </div>

            <chat-assistant-chunk-segments
              v-else
              :chunks="[chunk]"
              :message-index="realMessageIndex(item)"
              :message-role="item.role"
              :get-event-status="getEventStatus"
              :format-file-size="formatFileSize"
              @thinking-collapsed="(e, ci) => handleThinkingCollapsedEvent(e, realMessageIndex(item), ci)"
              @toggle-sse-expand="toggleSseExpanded"
              @suggestion-click="handleSuggestionClick"
              @user-confirm-select="handleUserConfirmSelect"
              @retry="handleRetry"
              @open-source="openCitationSource"
            />
          </template>
          <div
            v-if="item.role === 'assistant' && getCancelTailText(item)"
            class="chat-cancel-plain chat-cancel-plain--merged"
          >
            {{ getCancelTailText(item) }}
          </div>
        </template>
      </template>
      <template #footer>
        <div v-if="modelHint" class="model-notice" role="status">
          <span>{{ modelHint }}</span>
          <t-button
            v-if="modelState === 'empty' || modelState === 'error'"
            size="small"
            variant="text"
            @click="fetchModels"
          >
            重新加载模型
          </t-button>
        </div>
        <t-chat-sender
          v-model="query"
          :loading="isCurrentSessionStreaming"
          :stop-disabled="false"
          :send-disabled="!hasModel"
          :textarea-props="{
            placeholder: '请输入消息...',
          }"
          @focus="suggestionJustFilled = false"
          @send="inputEnter"
          @stop="onStop"
        >
          <template #footer-prefix>
            <div class="chat-sender-prefix">
              <!-- 模型选择 -->
              <t-select
                v-model="selectedModel"
                class="chat-sender-select"
                borderless
                auto-width
                size="small"
                :disabled="modelState !== 'ready'"
                placeholder="选择模型"
                :popup-props="{ overlayClassName: 'agent-select-dropdown' }"
              >
                <template #prefixIcon>
                  <!-- 原为 RobotIcon(0.4.x+)，回退 0.3.4 用 ChatIcon 替代 -->
                  <chat-icon class="sender-select__icon" />
                </template>
                <t-option v-for="m in modelOptions" :key="m.value" :value="m.value" :label="m.label">
                  <div class="agent-option">
                    <span class="agent-option__label">
                      {{ m.label }}
                      <span v-if="m.deep_think" class="agent-option__badge">深度思考</span>
                    </span>
                    <p class="agent-option__desc">{{ m.description }}</p>
                  </div>
                </t-option>
              </t-select>

              <!-- 深度思考：模型不支持时禁用，不做"看起来能点"的假开关 -->
              <t-tooltip :content="deepThinkSupported ? '深度思考（更慢更细）' : '当前模型不支持深度思考'">
                <t-button
                  variant="text"
                  size="small"
                  class="chat-sender-chip"
                  :class="{ 'is-on': isChecked && deepThinkSupported }"
                  :disabled="!deepThinkSupported"
                  @click="isChecked = !isChecked"
                >
                  <template #icon><lightbulb-icon /></template>
                  深度思考
                </t-button>
              </t-tooltip>

              <!-- 知识库检索 -->
              <t-tooltip content="检索本地知识库，回答标注来源">
                <t-button
                  variant="text"
                  size="small"
                  class="chat-sender-chip"
                  :class="{ 'is-on': retrievalEnabled }"
                  @click="retrievalEnabled = !retrievalEnabled"
                >
                  <template #icon><search-icon /></template>
                  知识库
                </t-button>
              </t-tooltip>

              <!-- 工具面板：只列 MCP，内置工具常开 -->
              <t-popup
                placement="top-left"
                trigger="click"
                @visible-change="(visible: boolean) => visible && loadToolCatalog()"
              >
                <t-button
                  variant="text"
                  size="small"
                  class="chat-sender-chip"
                  :class="{ 'is-on': enabledMcpTools.length > 0 }"
                >
                  <template #icon><tools-icon /></template>
                  工具
                </t-button>
                <template #content>
                  <div class="chat-tools-panel">
                    <div class="chat-tools-panel__title">MCP 工具</div>
                    <t-loading v-if="toolsLoading" size="small" />
                    <template v-else-if="!toolsAvailable">
                      <div class="chat-tools-panel__empty">
                        工具目录不可用：当前 ai-service 版本未提供 /tools 接口
                      </div>
                    </template>
                    <template v-else>
                      <div
                        v-for="tool in toolCatalog.filter((t) => t.kind === 'mcp')"
                        :key="tool.name"
                        class="chat-tools-panel__row"
                      >
                        <t-checkbox
                          :checked="enabledMcpTools.includes(tool.name)"
                          @change="() => toggleMcpTool(tool.name)"
                        >
                          {{ tool.name }}
                        </t-checkbox>
                        <span class="chat-tools-panel__desc">{{ tool.description }}</span>
                      </div>
                      <div v-if="!toolCatalog.some((t) => t.kind === 'mcp')" class="chat-tools-panel__empty">
                        没有已接入的 MCP 工具
                      </div>
                      <div class="chat-tools-panel__hint">
                        内置工具 {{ toolCatalog.filter((t) => t.kind !== 'mcp').length }} 个始终可用
                      </div>
                    </template>
                  </div>
                </template>
              </t-popup>

              <!-- 附件 -->
              <t-tooltip content="上传日志 / 配置文件，正文随本轮发送">
                <t-button
                  variant="text"
                  size="small"
                  class="chat-sender-chip"
                  :loading="uploading"
                  @click="pickAttachment"
                >
                  <template #icon><attach-icon /></template>
                  附件
                </t-button>
              </t-tooltip>
              <input
                ref="fileInputRef"
                type="file"
                multiple
                class="chat-file-input"
                @change="onFilesPicked"
              />
              <t-tag
                v-for="file in attachments"
                :key="file.id"
                size="small"
                closable
                variant="light"
                class="chat-attachment-chip"
                @close="removeAttachment(file.id)"
              >
                {{ file.name }}
                <span class="chat-attachment-kind">{{ attachmentKindLabel(file.kind) }}</span>
              </t-tag>
              <span v-if="uploading" class="chat-attachment-uploading">上传中…</span>
            </div>
          </template>
        </t-chat-sender>
      </template>
    </t-chat-list>

    <!-- 引用溯源浮层：不离开对话就能核对知识库原文 -->
    <div v-if="citationSource" class="cite-source-mask" @click.self="closeCitationSource">
      <aside class="cite-source" role="dialog" aria-label="知识库原文">
        <header class="cite-source__head">
          <div class="cite-source__heading">
            <p class="cite-source__title">{{ citationSource.title }}</p>
            <p class="cite-source__meta">
              {{ citationSource.doc }} · 第 {{ citationSource.index + 1 }} 段
            </p>
          </div>
          <button type="button" class="cite-source__close" @click="closeCitationSource">
            关闭
          </button>
        </header>
        <p v-if="citationSource.note" class="cite-source__note">{{ citationSource.note }}</p>
        <pre class="cite-source__body">{{
          citationSource.loading ? '加载中…' : citationSource.text
        }}</pre>
      </aside>
    </div>
    <t-button
      v-show="showScrollToBottomBtn"
      variant="text"
      class="t-chat__to-bottom chat-scroll-to-bottom-floating"
      aria-label="回到底部"
      @click="onScrollToBottomClick"
    >
      <div class="t-chat__to-bottom-inner">
        <arrow-down-icon />
      </div>
    </t-button>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, inject } from 'vue';
import {
  ArrowDownIcon,
  AttachIcon,
  ChatIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  LightbulbIcon,
  SearchIcon,
  ToolsIcon,
} from 'tdesign-icons-vue-next';

import { ChatToast } from '@/pages/ai/utils/ChatToast';
import ChatAssistantChunkSegments from '@/pages/ai/components/ChatAssistantChunkSegments.vue';
import TChatList from '@/pages/ai/components/AiChatList.vue';
import TChatSender from '@/pages/ai/components/AiChatSender.vue';
import { SSE_EVENT_DETAIL_OPENER_KEY, type SseEventDetailOpener } from '@/pages/ai/utils/sseEventDetail';
import { buildToolResultDetailContent } from '@/pages/ai/utils/toolProgressDetail';
import { normalizeToolOutcome } from '@/pages/ai/utils/toolResult';
import { eventReview } from '@/pages/ai/utils/diagnosisReview';
import { createStreamWriter } from '@/pages/ai/utils/streamBlocks';
import readTextStream from '@/utils/readTextStream';
import {
  convertAssistantPartsToContent,
  mergeToolMessagesIntoAssistant,
  type SessionHistoryPart,
} from '@/pages/ai/utils/historyParts';
import { diagnosticAsset } from '@/manage/api/assetContext';
import { chatPageContext } from '@/manage/pageContext';
import '@/pages/ai/style/highlight.css';
import { useRoute } from 'vue-router';
import aiApi, { AI_CHAT_STREAM_URL, AI_FETCH_CREDENTIALS, buildAiAuthHeaders } from '@/service/ai';
import { AiHttpError, formatAiChatError } from '@/pages/ai/utils/aiErrors';

defineOptions({ name: 'AiChatPage' });

// setup 期取路由：事件回调里再调 useRoute() 没有活动实例。
// 单测/非路由上下文下 useRoute() 可能返回 undefined，取值统一走这个 helper。
const route = useRoute();
/** 事件处理阶段直接读取已捕获的路由，避免在组件初始化之后调用路由钩子。 */
function currentProjectIdFromQuery(): number {
  return Number(route?.query?.project_id || 0);
}
const emit = defineEmits<{
  'session-placeholder': [{ clientKey: string }];
  'session-bound': [{ clientKey: string; sessionId: string }];
  'session-finished': [{ sessionId: string }];
  'session-failed': [{ sessionId: string; message: string }];
}>();

function newPendingClientKey(): string {
  try {
    return `pending-${crypto.randomUUID()}`;
  } catch {
    return `pending-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }
}

interface ActiveStreamHandle {
  key: string;
  controller: AbortController;
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
}
const activeStreamHandles = new Set<ActiveStreamHandle>();
let isUnmounted = false;
const loading = ref(false);
/**
 * 正在流式生成中的会话标识（真实 session_id 或 pending-* 占位）。
 * 用于会话维度控制发送区 loading/stop，避免后台未结束的流阻塞新对话发送。
 */
const streamingSessionKeys = ref(new Set<string>());

function addStreamingSessionKey(key: string) {
  const k = String(key || '').trim();
  if (!k) return;
  const next = new Set(streamingSessionKeys.value);
  next.add(k);
  streamingSessionKeys.value = next;
}

function removeStreamingSessionKey(key: string) {
  const k = String(key || '').trim();
  if (!k) return;
  if (!streamingSessionKeys.value.has(k)) return;
  const next = new Set(streamingSessionKeys.value);
  next.delete(k);
  streamingSessionKeys.value = next;
}

function migrateStreamingSessionKey(from: string, to: string) {
  const a = String(from || '').trim();
  const b = String(to || '').trim();
  if (!a || !b || a === b) return;
  if (!streamingSessionKeys.value.has(a)) return;
  const next = new Set(streamingSessionKeys.value);
  next.delete(a);
  next.add(b);
  streamingSessionKeys.value = next;
}

// 会话管理
const sessionId = ref<string | null>(null);

/** 侧边栏占位会话 id，收到 SSE 的 session_id 后绑定为真实 id 并清空 */
const pendingHistoryClientKey = ref<string | null>(null);

/** 当前界面会话是否在流式输出中（仅决定输入区停止按钮，与后台其他会话无关） */
const isCurrentSessionStreaming = computed(() => {
  const sid = typeof sessionId.value === 'string' && sessionId.value.trim() ? sessionId.value.trim() : '';
  const pk = pendingHistoryClientKey.value?.trim() || '';
  if (sid && streamingSessionKeys.value.has(sid)) return true;
  if (pk && streamingSessionKeys.value.has(pk)) return true;
  return false;
});

/** 停止时立刻去掉当前可见会话的流式标记（abort 后 handleData finally 会再清一次，重复安全） */
function clearStreamingKeysForCurrentView() {
  const next = new Set(streamingSessionKeys.value);
  const sid = typeof sessionId.value === 'string' && sessionId.value.trim() ? sessionId.value.trim() : '';
  const pk = pendingHistoryClientKey.value?.trim() || '';
  if (sid) next.delete(sid);
  if (pk) next.delete(pk);
  streamingSessionKeys.value = next;
}
const query = ref('');
/** 点击 suggestion 后为 true，用于阻止紧接着的回车触发发送 */
const suggestionJustFilled = ref(false);
const chatRef = ref<any>(null);

/**
 * 触底容差（px）：亚像素、dpr、padding、浏览器取整会导致 maxScroll - scrollTop 在 0～20+ 间波动，
 * 过小会误显「回到底部」；点击后用 scrollTop=极大值 + rAF 再校验。
 */
const SCROLL_BOTTOM_THRESHOLD_PX = 32;
const showScrollToBottomBtn = ref(false);
let chatListResizeObserver: ResizeObserver | null = null;
/** 滚动回调 rAF 合并，避免一帧内多次读布局导致闪烁 */
let scrollVisibilityRaf = 0;

function getChatListScrollEl(): HTMLElement | null {
  const root = chatRef.value?.$el as HTMLElement | undefined;
  if (!root) return null;
  return root.querySelector('.t-chat__list') as HTMLElement | null;
}

/** 列表是否已在底部（或无可滚动空间） */
function isListScrolledToBottom(el: HTMLElement): boolean {
  const { scrollTop, scrollHeight, clientHeight } = el;
  const maxScroll = scrollHeight - clientHeight;
  if (maxScroll <= SCROLL_BOTTOM_THRESHOLD_PX) {
    return true;
  }
  // 双向等价：距底部剩余可滚距离 <= 阈值即视为触底
  const gap = maxScroll - scrollTop;
  return gap <= SCROLL_BOTTOM_THRESHOLD_PX;
}

function updateScrollToBottomVisibility() {
  const el = getChatListScrollEl();
  if (!el) {
    showScrollToBottomBtn.value = false;
    return;
  }
  showScrollToBottomBtn.value = !isListScrolledToBottom(el);
}

/** 原生强制滚到底（不依赖 smooth，避免结束残留 gap） */
function forceScrollListToBottomNative() {
  const el = getChatListScrollEl();
  if (!el) return;
  el.scrollTop = 9e9;
}

/**
 * 流式跟随：只在用户"贴着底部"时自动滚到底。
 * 用户主动上滚后暂停跟随（否则边看历史边被拽回底部），
 * 点击「回到底部」或发出新消息时恢复。
 */
const followBottom = ref(true);
let autoFollowRaf = 0;

/** 用户主动回到底部时恢复跟随流式消息。 */
function resumeFollowBottom() {
  followBottom.value = true;
}

/** 每帧最多滚一次：SSE 一个 token 一行 data，逐行滚会打爆主线程。 */
function scheduleAutoFollow() {
  if (!followBottom.value || autoFollowRaf) return;
  autoFollowRaf = requestAnimationFrame(() => {
    autoFollowRaf = 0;
    if (!followBottom.value) return;
    forceScrollListToBottomNative();
  });
}

function scheduleScrollVisibilityUpdate() {
  if (scrollVisibilityRaf) return;
  scrollVisibilityRaf = requestAnimationFrame(() => {
    scrollVisibilityRaf = 0;
    updateScrollToBottomVisibility();
  });
}

/** 布局稳定后再读一次（图片/流式 Markdown 撑高） */
function syncScrollButtonAfterLayout() {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      updateScrollToBottomVisibility();
    });
  });
}

/** 用户主动滚动的时间戳：只有它附近的"离开底部"才暂停跟随。 */
let lastUserScrollIntentAt = 0;
let scrollIntentBound: HTMLElement | null = null;

/** 区分用户滚动和渲染内容增高导致的位置变化。 */
function noteUserScrollIntent() {
  lastUserScrollIntentAt = performance.now();
}

/** 监听聊天区内的滚动操作，以免用户回看历史时被拉回底部。 */
function bindScrollIntent(list: HTMLElement | null) {
  if (!list || scrollIntentBound === list) return;
  const opts = { passive: true };
  list.addEventListener('wheel', noteUserScrollIntent, opts);
  list.addEventListener('touchstart', noteUserScrollIntent, opts);
  list.addEventListener('touchmove', noteUserScrollIntent, opts);
  list.addEventListener('keydown', noteUserScrollIntent, opts);
  scrollIntentBound = list;
}

/** 跟踪消息内容高度变化，仅在跟随模式下调整滚动位置。 */
function bindChatListResizeObserver() {
  chatListResizeObserver?.disconnect();
  const list = getChatListScrollEl();
  if (!list) return;
  bindScrollIntent(list);
  chatListResizeObserver = new ResizeObserver(() => {
    scheduleScrollVisibilityUpdate();
    // 进展面板开合、容器宽度变化都会改高度：跟随时要补一次贴底，
    // 否则内容长高后停在旧位置（线上实测 gap 463）。
    if (followBottom.value) scheduleAutoFollow();
  });
  chatListResizeObserver.observe(list);
  const inner = list.firstElementChild;
  if (inner) {
    chatListResizeObserver.observe(inner);
  }
}

const isChecked = ref(true);
/** 安全读写 localStorage：SSR/单测环境没有 localStorage，不能让它炸 setup。 */
function readLocalFlag(key: string, fallback = true): boolean {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : value !== 'off';
  } catch {
    return fallback;
  }
}

/** 尝试保存界面开关，浏览器禁用持久化时仍可使用本次会话。 */
function writeLocalFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // 隐私模式/无 storage：开关只在本次会话生效。
  }
}

/** 引用溯源浮层：只展示被点击的那一块，不整篇塞进来。 */
interface CitationSource {
  loading: boolean;
  doc: string;
  index: number;
  title: string;
  text: string;
  note: string;
}
const citationSource = ref<CitationSource | null>(null);

/** 就地查看指定引用的原文和片段位置，不打断当前对话。 */
async function openCitationSource(payload: {
  doc: string;
  index: number;
  title?: string;
  content?: string;
}) {
  const doc = String(payload?.doc || '');
  if (!doc) return;
  const index = Number(payload?.index ?? 0);
  citationSource.value = {
    loading: true,
    doc,
    index,
    title: payload?.title || doc,
    text: '',
    note: '',
  };
  try {
    const res = await aiApi.getRagChunk({ doc, index });
    const chunk = (res as { chunk?: { text?: string; title?: string } })?.chunk || {};
    citationSource.value = {
      loading: false,
      doc,
      index,
      title: chunk.title || payload?.title || doc,
      text: chunk.text || '',
      note: chunk.text ? '' : '该片段没有可展示的正文',
    };
  } catch {
    // 老后端没有 /rag/chunk：退回引用卡已带的摘要，并说明是降级显示。
    citationSource.value = {
      loading: false,
      doc,
      index,
      title: payload?.title || doc,
      text: String(payload?.content || ''),
      note: '知识库原文接口不可用，当前显示检索片段',
    };
  }
}

/** 清除引用预览，让下一次打开从新的片段开始。 */
function closeCitationSource() {
  citationSource.value = null;
}

/** 知识库检索开关（默认开）；关掉后请求不再带 enable_retrieval。 */
const retrievalEnabled = ref(readLocalFlag('AI_RETRIEVAL'));
watch(retrievalEnabled, (on) => {
  writeLocalFlag('AI_RETRIEVAL', on);
});

/** 本轮附件（先上传拿 id，发送时只带 id，正文由服务端注入）。 */
interface ChatAttachment {
  id: string;
  name: string;
  size: number;
  kind: string;
}
const attachments = ref<ChatAttachment[]>([]);
const uploading = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

/** MCP 工具开关：用户改动过才随请求下发（undefined = 沿用会话存储值）。 */
const mcpToolsTouched = ref(false);
const enabledMcpTools = ref<string[]>([]);
const toolCatalog = ref<
  Array<{
    name: string;
    description: string;
    kind: string;
    server?: string;
    read_only: boolean;
    needs_confirm: boolean;
  }>
>([]);
const toolsLoading = ref(false);
/** 后端是否提供 /tools（老版本没有该接口，面板要说明原因而不是显示"0 个工具"）。 */
const toolsAvailable = ref(true);

/** 从工具栏唤起文件选择器。 */
function pickAttachment() {
  fileInputRef.value?.click();
}

/** 读取选中的文件并上传，聊天请求只携带成功返回的附件标识。 */
async function onFilesPicked(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length) return;
  uploading.value = true;
  try {
    // 保持选择顺序，每次只发送一个文件，单个附件失败不阻断后面的上传。
    await files.reduce(async (previous, file) => {
      await previous;
      if (file.size > 10 * 1024 * 1024) {
        ChatToast.error(`${file.name} 超过 10MB，已跳过`);
        return;
      }
      try {
        const { attachment } = await aiApi.uploadAttachment(file);
        const { id, name, size, kind } = attachment;
        attachments.value = [...attachments.value, { id, name, size, kind }];
      } catch (err) {
        ChatToast.error(err instanceof Error ? err.message : '附件上传失败');
      }
    }, Promise.resolve());
  } finally {
    uploading.value = false;
  }
}

/** 附件解析结果要看得见：否则用户不知道 DOCX/PDF 是否已进模型。 */
function attachmentKindLabel(kind: string): string {
  switch (kind) {
  case 'text':
    return '已读取';
  case 'pdf':
    return 'PDF 已解析';
  case 'docx':
    return 'Word 已解析';
  case 'xlsx':
    return 'Excel 已解析';
  case 'pptx':
    return 'PPT 已解析';
  case 'archive':
    return '压缩包清单';
  case 'image':
    return '仅文件名';
  default:
    return '无法解析';
  }
}

/** 从待发送列表移除附件，不更改已发送的历史记录。 */
function removeAttachment(id: string) {
  attachments.value = attachments.value.filter((item) => item.id !== id);
  aiApi.deleteAttachment(id).catch(() => undefined);
}

/** 第一次打开工具目录时加载数据，避免并发请求同一份目录。 */
async function loadToolCatalog() {
  if (toolsLoading.value || toolCatalog.value.length > 0) return;
  toolsLoading.value = true;
  try {
    const [toolsRes, prefRes] = await Promise.all([aiApi.getTools(), aiApi.getPreferences()]);
    const list = (toolsRes as { tools?: unknown })?.tools;
    toolCatalog.value = Array.isArray(list) ? (list as typeof toolCatalog.value) : [];
    toolsAvailable.value = true;
    const enabled = (prefRes as { enabled_mcp_tools?: unknown })?.enabled_mcp_tools;
    if (Array.isArray(enabled)) enabledMcpTools.value = enabled.map(String);
  } catch {
    // 老后端没有 /tools：面板说明"目录不可用"，不影响正常对话。
    toolsAvailable.value = false;
  } finally {
    toolsLoading.value = false;
  }
}

/** 更新当前对话可使用的工具选择。 */
function toggleMcpTool(name: string) {
  mcpToolsTouched.value = true;
  const next = new Set(enabledMcpTools.value);
  if (next.has(name)) next.delete(name);
  else next.add(name);
  enabledMcpTools.value = [...next];
  aiApi.setPreferences({ enabled_mcp_tools: enabledMcpTools.value }).catch(() => undefined);
}

interface ModelCategoryItem {
  id: string;
  name: string;
  description?: string;
  deep_think?: boolean;
  provider?: string;
}

/** 模型下拉的 value 是聊天请求使用的模型 ID。 */
const modelOptions = ref<
  Array<{
    value: string;
    label: string;
    description: string;
    deep_think: boolean;
  }>
>([]);
const selectedModel = ref('');
const modelState = ref<'loading' | 'ready' | 'empty' | 'error'>('loading');
const hasModel = computed(() => modelState.value === 'ready'
  && modelOptions.value.some((item) => item.value === selectedModel.value));
const modelHint = computed(() => {
  if (modelState.value === 'loading') return '正在加载模型…';
  if (modelState.value === 'error') return '模型列表加载失败，请检查服务连接后重试。';
  if (modelState.value === 'empty') return '尚未配置可用模型，请联系管理员配置后重新加载。';
  return hasModel.value ? '' : '请选择可用模型后再发送。';
});

/** 在改变会话或清空草稿前检查模型，所有发送入口共用。 */
function checkModel() {
  if (hasModel.value) return true;
  ChatToast.warning(modelHint.value);
  return false;
}

/** 当前模型是否声明支持深度思考（模型能力以 /models 的 deep_think 为准）。 */
const deepThinkSupported = computed(
  () => modelOptions.value.find((m) => m.value === selectedModel.value)?.deep_think ?? false,
);
watch(
  () => [selectedModel.value, deepThinkSupported.value] as const,
  () => {
    if (!deepThinkSupported.value) isChecked.value = false;
  },
  { immediate: true },
);

/** 区分空模型列表、服务连接失败和可发送状态。 */
async function loadModels() {
  modelState.value = 'loading';
  try {
    const json = (await aiApi.getModels()) as { data?: { models?: ModelCategoryItem[] }; models?: ModelCategoryItem[] };
    const models = json?.data?.models ?? json?.models;
    if (!Array.isArray(models)) throw new Error('模型列表格式异常');
    modelOptions.value = models
      .filter((model) => typeof model?.id === 'string' && model.id.trim())
      .map((model) => ({
        value: model.id,
        label: model.name || model.id,
        description: model.description || '',
        deep_think: Boolean(model.deep_think),
      }));
    selectedModel.value = modelOptions.value[0]?.value ?? '';
    modelState.value = selectedModel.value ? 'ready' : 'empty';
  } catch {
    modelOptions.value = [];
    selectedModel.value = '';
    modelState.value = 'error';
  }
}

let modelRequest: Promise<void> | undefined;

/** 页面初始化与外部发起的诊断共用一次请求，避免慢响应覆盖新选择。 */
function fetchModels() {
  if (modelRequest) return modelRequest;
  modelRequest = loadModels().finally(() => {
    modelRequest = undefined;
  });
  return modelRequest;
}

/** 建议问题：category 与 question 分行展示，点击填入 prompt */
interface SuggestionItem {
  category: string;
  prompt: string;
}

/** ApiSuggestedQuestion：推荐问题接口的兼容字段形态。 */
interface ApiSuggestedQuestion {
  question?: string;
  category?: string;
  /** 另一条渲染路径用的字段名（suggestion chunk）。 */
  prompt?: string;
}

const WELCOME_ASSISTANT_TEXT =
  '欢迎使用 AI 智能助手，我可以回答包括但不局限于 TuxBuddy 平台相关的内容，请问有什么可以帮您？';

const cachedSuggestions = ref<SuggestionItem[]>([]);

function buildWelcomeAssistantMessage(suggestions: SuggestionItem[]) {
  return {
    role: 'assistant' as const,
    variant: 'text' as const,
    content: [
      {
        type: 'text',
        status: 'complete',
        data: WELCOME_ASSISTANT_TEXT,
      },
      {
        type: 'suggestion',
        status: 'complete',
        data: JSON.parse(JSON.stringify(suggestions)) as SuggestionItem[],
      },
    ],
  };
}

function createWelcomeMessageSnapshot() {
  return JSON.parse(JSON.stringify(buildWelcomeAssistantMessage(cachedSuggestions.value)));
}

const isNewChat = ref(true);
/** 会话内存态：用于会话切换后恢复未结束 SSE 的实时渲染 */
const sessionLiveChatMap = new Map<string, any[]>();

// 输入法组合状态
const isComposing = ref(false);

// 输入法组合开始
const handleCompositionStart = () => {
  isComposing.value = true;
};

// 输入法组合结束
const handleCompositionEnd = () => {
  isComposing.value = false;
};

const chatList = ref([createWelcomeMessageSnapshot()]);

function applyCachedSuggestionsToWelcomeFirstMessage() {
  const items = cachedSuggestions.value;
  const first = chatList.value[0] as
    | {
        role?: string;
        content?: Array<{ type?: string; data?: unknown }>;
      }
    | undefined;
  if (!first || first.role !== 'assistant' || !Array.isArray(first.content)) {
    return;
  }
  const textBlock = first.content.find((c) => c?.type === 'text');
  const welcomeText = textBlock && typeof textBlock.data === 'string' ? textBlock.data : '';
  if (welcomeText !== WELCOME_ASSISTANT_TEXT) {
    return;
  }
  const idx = first.content.findIndex((c) => c?.type === 'suggestion');
  if (idx < 0) return;
  const block = first.content[idx] as {
    type: string;
    status: string;
    data: SuggestionItem[];
  };
  block.data = JSON.parse(JSON.stringify(items));
  chatList.value = [...chatList.value];
}

/** 读取欢迎页推荐问题，不阻塞对话发送。 */
async function fetchSuggestedQuestions() {
  try {
    const json = (await aiApi.getSuggestedQuestions()) as Record<string, unknown>;
    const raw =
      (json?.data as { questions?: ApiSuggestedQuestion[] } | undefined)?.questions ??
      (json?.questions as ApiSuggestedQuestion[] | undefined) ??
      [];
    if (!Array.isArray(raw)) {
      return;
    }
    const items: SuggestionItem[] = [];
    (raw as Array<ApiSuggestedQuestion | string>).forEach((q) => {
      // 推荐问题兼容纯字符串、{ question, category } 和 { prompt, category }。
      const obj = typeof q === 'string' ? { question: q } : q;
      const text = typeof obj?.question === 'string' ? obj.question : obj?.prompt;
      if (typeof text !== 'string' || !text.trim()) return;
      items.push({
        category: typeof obj.category === 'string' ? obj.category.trim() : '',
        prompt: text.trim(),
      });
    });
    cachedSuggestions.value = items;
    applyCachedSuggestionsToWelcomeFirstMessage();
  } catch (e) {
    console.warn('fetch suggested questions error', e);
  }
}

onMounted(() => {
  Promise.all([fetchModels(), fetchSuggestedQuestions()]);
  nextTick(() => {
    bindChatListResizeObserver();
    updateScrollToBottomVisibility();
  });
  // 监听输入法事件 & 粘贴事件
  setTimeout(() => {
    const chatSenderEl = document.querySelector('.t-chat-sender__textarea textarea');
    if (chatSenderEl) {
      chatSenderEl.addEventListener('compositionstart', handleCompositionStart);
      chatSenderEl.addEventListener('compositionend', handleCompositionEnd);
    }
  }, 100);
});

/** t-chat-thinking（omi-vueify）的 collapsed-change 可能为 CustomEvent 或 detail 布尔值 */
const handleThinkingCollapsedEvent = (e: unknown, messageIndex: number, contentIndex: number) => {
  let collapsed = false;
  if (typeof e === 'boolean') {
    collapsed = e;
  } else if (e && typeof e === 'object' && 'detail' in e) {
    collapsed = Boolean((e as { detail: unknown }).detail);
  }
  const message = chatList.value[messageIndex];
  if (message && message.content[contentIndex]) {
    message.content[contentIndex].collapsed = collapsed;
    chatList.value = [...chatList.value];
  }
};

/** 切换 retrieval / plan 的展开收起 */
function toggleSseExpanded(messageIndex: number, contentIndex: number) {
  const message = chatList.value[messageIndex];
  if (message?.content[contentIndex]) {
    const c = message.content[contentIndex];
    // 可折叠块统一走这里：检索、计划、工具调用/结果。
    if (['retrieval', 'plan', 'tool_call', 'tool_result'].includes(c.type)) {
      c.expanded = c.expanded !== true;
      chatList.value = [...chatList.value];
    }
  }
}

/** 折叠 / 展开整轮（turn_start） */
function toggleTurnExpanded(messageIndex: number, contentIndex: number) {
  const message = chatList.value[messageIndex];
  const c = message?.content?.[contentIndex];
  if (c?.type === 'turn_start') {
    c.expanded = !(c.expanded !== false);
    chatList.value = [...chatList.value];
  }
}

/** 根据滚动距离控制跟随状态及返回底部按钮。 */
const handleChatScroll = () => {
  const el = getChatListScrollEl();
  if (el) {
    const nearBottom = isListScrolledToBottom(el);
    if (nearBottom) {
      // 回到底部（含程序化滚动）自动恢复跟随。
      followBottom.value = true;
    } else if (performance.now() - lastUserScrollIntentAt < 1200) {
      // 只有用户刚刚主动上滚才暂停；布局变化（面板开合/宽度变化）不算。
      followBottom.value = false;
    }
  }
  scheduleScrollVisibilityUpdate();
};

/** 点击「回到底部」：原生滚到底 + 组件 API 双保险，再延迟两帧刷新显隐 */
function onScrollToBottomClick() {
  resumeFollowBottom();
  forceScrollListToBottomNative();
  chatRef.value?.scrollToBottom?.({ behavior: 'auto' });
  forceScrollListToBottomNative();
  syncScrollButtonAfterLayout();
}

/** 将聊天列表滚动到底部，并同步「回到最新」按钮的显示状态（仅未触底时显示） */
function scrollChatListToBottom() {
  // 主动跳底＝恢复跟随（发送、切换会话、重试都走这里）。
  resumeFollowBottom();
  nextTick(() => {
    nextTick(() => {
      forceScrollListToBottomNative();
      chatRef.value?.scrollToBottom?.({ behavior: 'auto' });
      forceScrollListToBottomNative();
      syncScrollButtonAfterLayout();
    });
  });
}

// 清空消息（恢复为默认欢迎语 + 建议问题）
const clearConfirm = () => {
  chatList.value = [createWelcomeMessageSnapshot()];
  sessionId.value = null;
  pendingHistoryClientKey.value = null;
  isNewChat.value = true;
  scrollChatListToBottom();
};

/** 从会话详情 body 中取消息列表：优先 history（新），其次 messages（旧） */
function extractSessionHistoryMessages(data: unknown): unknown[] {
  if (!data || typeof data !== 'object') return [];
  const d = data as Record<string, unknown>;
  if (Array.isArray(d.history)) return d.history;
  if (Array.isArray(d.messages)) return d.messages;
  return [];
}

/** 会话历史中 role=cancel 的展示文案（兼容 parts / 顶层字符串字段） */
function extractCancelMessageTextFromApi(item: Record<string, unknown>): string {
  const parts = Array.isArray(item.parts) ? item.parts : null;
  if (parts?.length) {
    const t = (parts as SessionHistoryPart[])
      .filter((p) => (p?.type === 'text' || p?.type === 'cancel') && typeof p.content === 'string')
      .map((p) => p.content)
      .join('')
      .trim();
    if (t) return t;
  }
  const c = item.content;
  if (typeof c === 'string' && c.trim()) return c.trim();
  const rc = item.readingContent;
  if (typeof rc === 'string' && rc.trim()) return rc.trim();
  const msg = item.message;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return '用户取消了对话';
}

/** 列表项上的 cancel 展示（含接口转换后带 cancelText 的项） */
function getCancelDisplayText(item: Record<string, unknown>): string {
  const ct = item.cancelText;
  if (typeof ct === 'string' && ct.trim()) return ct.trim();
  return extractCancelMessageTextFromApi(item);
}

/** 合并到上一条 assistant 后的 cancel 文案（历史拉取时写入 cancelTailText） */
function getCancelTailText(item: Record<string, unknown>): string {
  const t = item.cancelTailText;
  return typeof t === 'string' ? t.trim() : '';
}

/**
 * 后端把 cancel 拆成独立 message，会与上一条 assistant 之间多出整行列表间距。
 * 将紧邻的 assistant + cancel 合并为一条 assistant，cancel 仅作尾部提示文案。
 */
function mergeAdjacentAssistantCancelForHistory(apiMessages: any[]): any[] {
  const out: any[] = [];
  for (let i = 0; i < apiMessages.length; i++) {
    const cur = apiMessages[i];
    const nxt = apiMessages[i + 1];
    const curRole = String(cur?.role || '').toLowerCase();
    const nxtRole = nxt ? String(nxt?.role || '').toLowerCase() : '';
    if (curRole === 'assistant' && nxtRole === 'cancel') {
      out.push({
        ...cur,
        _mergedCancelText: extractCancelMessageTextFromApi(nxt),
      });
      i += 1;
    } else {
      out.push(cur);
    }
  }
  return out;
}

function pickCancelTailFromMerged(item: any): { cancelTailText?: string } {
  const t = item._mergedCancelText;
  if (typeof t === 'string' && t.trim()) return { cancelTailText: t.trim() };
  return {};
}

/**
 * 紧随 cancel 或用户手动停止：将助手消息内仍处于进行中的块改为 error/stop，
 * 与「思考已终止」+ 工具失败徽标等表现一致（见设计图）。
 */
function terminateIncompleteAssistantBlocksForCancel(content: Array<Record<string, unknown>>): boolean {
  let anyChanged = false;
  content.forEach((block, i) => {
    const c = block as Record<string, any>;
    if (!c || typeof c !== 'object') return;
    const t = c.type;
    if (t === 'thinking') {
      if (c.status === 'pending') {
        content[i] = {
          ...c,
          status: 'stop',
          data: {
            ...(c.data && typeof c.data === 'object' ? c.data : {}),
            title: '思考已终止',
          },
        };
        anyChanged = true;
      }
      return;
    }
    if (t === 'tool_call') {
      const d = (c.data && typeof c.data === 'object' ? c.data : {}) as Record<string, unknown>;
      if (d.result == null) {
        content[i] = {
          ...c,
          data: {
            ...d,
            result: {
              success: false,
              error: '已中断',
              result: '',
            },
          },
        };
        anyChanged = true;
      }
      return;
    }
    if (t === 'retrieval') {
      const d = (c.data && typeof c.data === 'object' ? c.data : {}) as Record<string, unknown>;
      if (d.status === 'searching') {
        content[i] = {
          ...c,
          data: {
            ...d,
            status: 'error',
            content: (typeof d.content === 'string' && d.content) || '检索已中断',
          },
        };
        anyChanged = true;
      }
      return;
    }
    if (t === 'plan') {
      const d = (c.data && typeof c.data === 'object' ? c.data : {}) as Record<string, unknown>;
      const steps = Array.isArray(d.steps) ? d.steps : [];
      let stepChanged = false;
      const newSteps = steps.map((s: Record<string, unknown>) => {
        const st = s?.status;
        if (st === 'running' || st === 'pending') {
          stepChanged = true;
          return {
            ...s,
            status: 'failed',
            message: '已中断',
          };
        }
        return s;
      });
      if (stepChanged) {
        content[i] = {
          ...c,
          data: { ...d, steps: newSteps },
        };
        anyChanged = true;
      }
    }
    if (t === 'todo_update') {
      const d = (c.data && typeof c.data === 'object' ? c.data : {}) as Record<string, unknown>;
      const todos = Array.isArray(d.todos) ? d.todos : [];
      let todoChanged = false;
      const newTodos = todos.map((item: Record<string, unknown>) => {
        if (item?.status === 'in_progress' || item?.status === 'pending') {
          todoChanged = true;
          return { ...item, status: 'cancelled' };
        }
        return item;
      });
      if (todoChanged) {
        content[i] = { ...c, data: { ...d, todos: newTodos } };
        anyChanged = true;
      }
    }
  });
  return anyChanged;
}

/** 历史 API 的旧格式把思考和正文放在消息顶层。 */
function assistantHistoryBlocks(item: Record<string, any>, parts: SessionHistoryPart[]) {
  if (parts.length) {
    const label = item.agent?.display_name ?? item.agent?.name;
    return convertAssistantPartsToContent(parts, typeof label === 'string' ? label : undefined);
  }
  const content: Array<Record<string, unknown>> = [];
  const reasoning = typeof item.reasoning === 'string' ? item.reasoning.trim() : '';
  if (reasoning) {
    content.push({
      type: 'thinking',
      status: 'complete',
      collapsed: true,
      data: { title: '思考过程', text: reasoning },
    });
  }
  content.push({ type: 'markdown', data: item.readingContent ?? item.content ?? '' });
  return content;
}

/** 过期确认：按工具名把对应的未完成 tool_call 标成「确认已过期，未执行」。 */
function expireStaleConfirmCalls(list: any[]) {
  for (let i = 0; i < list.length; i += 1) {
    const blocks = Array.isArray(list[i]?.content) ? (list[i].content as Array<Record<string, any>>) : [];
    blocks.forEach((block) => {
      if (block?.type !== 'user_confirm' || !(block.data as Record<string, unknown>)?.expired) return;
      const toolName = (block.data as Record<string, unknown>)?.tool;
      for (let j = i; j >= 0; j -= 1) {
        const prevBlocks = Array.isArray(list[j]?.content) ? (list[j].content as Array<Record<string, any>>) : [];
        const call = [...prevBlocks]
          .reverse()
          .find((b) => b?.type === 'tool_call' && b.data?.name === toolName && b.data?.result == null);
        if (call) {
          call.data = { ...call.data, result: { success: false, error: '确认已过期，未执行' } };
          break;
        }
      }
    });
  }
}

/** 历史记录保留用户发言、取消提示和助手卡片的顺序。 */
const convertApiToTDesignFormat = (apiMessages: any[]) => {
  const merged = mergeToolMessagesIntoAssistant(mergeAdjacentAssistantCancelForHistory(apiMessages));
  const converted = merged.map((item) => {
    const role = String(item.role || '').toLowerCase();
    if (role === 'cancel') {
      return { role, variant: 'text', content: [], cancelText: extractCancelMessageTextFromApi(item) };
    }
    const parts = Array.isArray(item.parts) ? item.parts : [];
    if (role === 'user') {
      const text = parts.length
        ? parts.filter((part) => part?.type === 'text' && typeof part.content === 'string')
          .map((part) => part.content).join('')
        : item.content || '';
      return { role, variant: 'base', content: [{ type: 'text', data: text }] };
    }
    const content = assistantHistoryBlocks(item, parts);
    if (item._mergedCancelText) terminateIncompleteAssistantBlocksForCancel(content);
    return { role: 'assistant', variant: 'text', content, ...pickCancelTailFromMerged(item) };
  });
  // 过期确认：把对应工具卡的「执行中」收敛为未执行（pending 已被 TTL 清掉，不会再有结果）。
  expireStaleConfirmCalls(converted);
  return converted;
};

/** 取得当前正在展示的服务端编号或临时编号。 */
function getVisibleSessionId() {
  return sessionId.value || pendingHistoryClientKey.value || '';
}

/** 正在响应的会话只从内存恢复，尚未分配编号时也可以切回来继续查看。 */
function resumeSession(id: string): boolean {
  const cached = sessionLiveChatMap.get(id);
  if (!cached) return false;
  const pending = id.startsWith('pending-');
  sessionId.value = pending ? null : id;
  pendingHistoryClientKey.value = pending ? id : null;
  isNewChat.value = false;
  chatList.value = cached;
  scrollChatListToBottom();
  return true;
}

/** 移除一个会话时只释放该会话的读取器和缓存。 */
function forgetSession(id: string) {
  activeStreamHandles.forEach((handle) => {
    if (handle.key !== id) return;
    handle.controller.abort();
    handle.reader?.cancel().catch(() => undefined);
    activeStreamHandles.delete(handle);
  });
  sessionLiveChatMap.delete(id);
  removeStreamingSessionKey(id);
}

/** 切换到正在生成的本地视图，或从服务端历史重建消息。 */
const loadSession = (id: string, data: any) => {
  if (resumeSession(id)) return;
  sessionId.value = id;
  pendingHistoryClientKey.value = null;
  isNewChat.value = false;
  const source = extractSessionHistoryMessages(data);
  if (source.length > 0) {
    chatList.value = convertApiToTDesignFormat(source);
  } else {
    chatList.value = [createWelcomeMessageSnapshot()];
  }
  scrollChatListToBottom();
};

/** 向仓库分析调用方回传失败会话，优先保留流请求绑定的会话标识。 */
function notifyPreparedAnalysisFailure(streamSessionId: string, message: string) {
  emit('session-failed', { sessionId: streamSessionId || sessionId.value || '', message });
}

/** 进展侧栏详情：流式 tool_result 等自动推送「应出现在进展里」的最新内容；纯 text 不写入进展面板 */
const openProgressDetail = inject<SseEventDetailOpener | null>(SSE_EVENT_DETAIL_OPENER_KEY, null);

// 组件卸载时清理事件监听器
onBeforeUnmount(() => {
  isUnmounted = true;
  activeStreamHandles.forEach((handle) => {
    handle.controller.abort();
    handle.reader?.cancel().catch(() => undefined);
  });
  activeStreamHandles.clear();
  sessionLiveChatMap.clear();
  if (scrollVisibilityRaf) {
    cancelAnimationFrame(scrollVisibilityRaf);
    scrollVisibilityRaf = 0;
  }
  chatListResizeObserver?.disconnect();
  chatListResizeObserver = null;
  const chatSenderEl = document.querySelector('.t-chat-sender__textarea textarea');
  if (chatSenderEl) {
    chatSenderEl.removeEventListener('compositionstart', handleCompositionStart);
    chatSenderEl.removeEventListener('compositionend', handleCompositionEnd);
  }
});

// 点击建议问题时填充到输入框
const handleSuggestionClick = (sug: SuggestionItem) => {
  query.value = sug.prompt;
  suggestionJustFilled.value = true;
};

/** 新会话 & 只有欢迎消息时展示欢迎区；用户发送第一条后 chatList 变长 → 自动隐藏 */
const showWelcome = computed(() => isNewChat.value && chatList.value.length === 1);

/** t-chat-list 绑定的数据：过滤掉初始欢迎消息（欢迎区已独立渲染） */
const displayChatList = computed(() => {
  if (showWelcome.value) return [];
  return chatList.value.filter(
    (item) => !(item.role === 'assistant' && Array.isArray(item.content) &&
      item.content.some((c: any) => c?.type === 'suggestion') &&
      item.content.some((c: any) => c?.type === 'text' && c.data === WELCOME_ASSISTANT_TEXT)),
  );
});

/**
 * t-chat-list 槽位给的是 displayChatList 的下标，而 displayChatList 会过滤掉欢迎语，
 * 于是下标与 chatList 差一位：确认按钮、轮次折叠、重试都按错消息操作（静默无反应）。
 * 这里回查 chatList 的真实下标。
 */
function realMessageIndex(item: unknown): number {
  return chatList.value.indexOf(item as Record<string, any>);
}

watch(
  () => [chatList.value.length, loading.value, isCurrentSessionStreaming.value],
  () => {
    nextTick(() => {
      bindChatListResizeObserver();
      scheduleScrollVisibilityUpdate();
    });
  },
);

/** 停止当前会话的回答并关闭尚未结束的展示块。 */
const onStop = () => {
  // 先中止浏览器端 fetch/SSE，避免等待 cancel 接口导致流继续写入
  const visibleKeys = new Set([
    typeof sessionId.value === 'string' ? sessionId.value.trim() : '',
    pendingHistoryClientKey.value?.trim() || '',
  ].filter(Boolean));
  activeStreamHandles.forEach((handle) => {
    if (!visibleKeys.has(handle.key)) return;
    handle.controller.abort();
    handle.reader?.cancel().catch(() => undefined);
    activeStreamHandles.delete(handle);
  });
  loading.value = false;
  clearStreamingKeysForCurrentView();

  if (chatList.value.length > 0) {
    const lastIdx = chatList.value.length - 1;
    const lastItem = chatList.value[lastIdx];
    if (lastItem?.role === 'assistant' && Array.isArray(lastItem.content) && lastItem.content.length) {
      terminateIncompleteAssistantBlocksForCancel(lastItem.content);
      lastItem.cancelTailText = '用户取消了对话';
      chatList.value = [...chatList.value];
    }
  }

  const sid = sessionId.value;
  if (sid) {
    aiApi.cancelChat({ session_id: sid }).catch((e) => {
      console.warn('cancel chat failed', e);
    });
  }
};

/** 时间轴内一条子片段（不含 turn 分组） */
type TimelineOrSingleChunk =
  | {
      kind: 'timeline';
      rows: Array<{ content: any; contentIndex: number }>;
    }
  | { kind: 'single'; content: any; contentIndex: number };

type AssistantRenderChunk =
  | TimelineOrSingleChunk
  | {
      kind: 'turn';
      turn: number;
      turnAgentLabel?: string;
      expanded: boolean;
      metaContentIndex: number;
      innerChunks: TimelineOrSingleChunk[];
    };

/** turn_start.data.agent_name → 标题展示文案 */
function turnAgentLabelFromTurnData(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const d = data as Record<string, unknown>;
  const display = d.display_name;
  if (typeof display === 'string' && display.trim()) return display.trim();
  const agent = d.agent_name;
  if (typeof agent === 'string' && agent.trim()) return agent.trim();
  return '';
}

/** 需要按类型分组的 SSE 事件类型 */
const SSE_GROUP_TYPES = [
  'retrieval',
  'plan',
  'todo_update',
  'tool_call',
  'tool_result',
  'citation',
  'user_confirm',
  'tool_confirm',
  'sse_error',
];

/** tool_call 与 tool_result 视为同一组 */
function isToolGroupType(type: string) {
  return type === 'tool_call' || type === 'tool_result';
}

/** 是否走左侧时间轴（虚线 + 状态圆点），与 SSE 流顺序一致逐条展示、不按类型合并 */
function isTimelineContentType(type: string) {
  const t = type || '';
  if (t === 'thinking' || t === 'markdown') return true;
  return SSE_GROUP_TYPES.includes(t) || isToolGroupType(t);
}

function partitionAssistantContentSlice(
  contents: Array<{ type: string }>,
  from: number,
  to: number,
): TimelineOrSingleChunk[] {
  const chunks: TimelineOrSingleChunk[] = [];
  let buf: Array<{ content: any; contentIndex: number }> = [];
  const flushTimeline = () => {
    if (buf.length) {
      chunks.push({ kind: 'timeline', rows: [...buf] });
      buf = [];
    }
  };
  for (let i = from; i < to; i++) {
    const c = contents[i];
    if (isTimelineContentType(c.type)) {
      buf.push({ content: c, contentIndex: i });
    } else {
      flushTimeline();
      chunks.push({ kind: 'single', content: c, contentIndex: i });
    }
  }
  flushTimeline();
  return chunks;
}

/**
 * 助手消息：turn_start 起一轮折叠块，块内为思考 / markdown / SSE 时间轴；
 * 无 turn_start 时与原先一致；用户消息：逐条 single。
 */
function getMessageRenderChunks(item: {
  role?: unknown;
  content?: Array<{ type: string; data?: any; expanded?: boolean }>;
}): AssistantRenderChunk[] {
  if (String(item.role || '').toLowerCase() === 'cancel') return [];
  const contents = item.content;
  if (!contents?.length) return [];
  if (String(item.role || '').toLowerCase() !== 'assistant') {
    return contents.map((content, contentIndex) => ({
      kind: 'single' as const,
      content,
      contentIndex,
    }));
  }
  const chunks: AssistantRenderChunk[] = [];
  let i = 0;
  while (i < contents.length) {
    const c = contents[i];
    if (c.type === 'turn_start') {
      const tr = c.data?.turn;
      const prevTurns = contents.slice(0, i).filter((x) => x.type === 'turn_start').length;
      const turn = typeof tr === 'number' && !Number.isNaN(tr) ? tr : Number(tr) || prevTurns + 1;
      const metaContentIndex = i;
      const expanded = c.expanded !== false;
      i += 1;
      const start = i;
      while (i < contents.length && contents[i].type !== 'turn_start') {
        i += 1;
      }
      const innerChunks = partitionAssistantContentSlice(contents, start, i);
      const turnAgentLabel = turnAgentLabelFromTurnData(c.data);
      chunks.push({
        kind: 'turn',
        turn,
        ...(turnAgentLabel ? { turnAgentLabel } : {}),
        expanded,
        metaContentIndex,
        innerChunks,
      });
    } else {
      const start = i;
      while (i < contents.length && contents[i].type !== 'turn_start') {
        i += 1;
      }
      chunks.push(...partitionAssistantContentSlice(contents, start, i));
    }
  }
  return chunks;
}

/** 工具执行成功后仍可能需要复核结论。 */
function getEventStatus(content: { type: string; data?: any; status?: string }): 'loading' | 'success' | 'error' | 'warning' | 'review' {
  const d = content.data || {};
  switch (content.type) {
  case 'thinking': {
    const st = content.status;
    if (st === 'pending') return 'loading';
    if (st === 'error' || st === 'stop') return 'error';
    return 'success';
  }
  case 'retrieval': {
    if (d.status === 'searching') return 'loading';
    if (d.status === 'found') return 'success';
    return 'error';
  }
  case 'tool_call':
  case 'tool_result': {
    const outcome = content.type === 'tool_call' ? d.result : d;
    if (outcome == null) return 'loading';
    if (!normalizeToolOutcome(outcome).success) return 'error';
    const review = eventReview(content.type, d);
    if (review) return review.warning ? 'warning' : 'review';
    return 'success';
  }
  case 'plan': {
    const steps = d.steps || [];
    if (steps.some((s: any) => s.status === 'failed' || s.status === 'cancelled')) return 'error';
    const hasRunning = steps.some((s: any) => s.status === 'running');
    const hasCompleted = steps.some((s: any) => s.status === 'completed');
    if (steps.length && steps.every((s: any) => s.status === 'completed')) return 'success';
    if (hasRunning) return 'loading';
    if (hasCompleted) return 'success';
    return 'loading';
  }
  case 'todo_update': {
    const todos = d.todos || [];
    if (todos.some((t: any) => t.status === 'in_progress')) return 'loading';
    if (todos.every((t: any) => t.status === 'completed')) return 'success';
    return 'loading';
  }
  case 'sse_error':
    return 'error';
    // markdown / citation / user_confirm / tool_confirm 以及未知类型一律视为 success
  case 'markdown':
  case 'citation':
  case 'user_confirm':
  case 'tool_confirm':
  default:
    return 'success';
  }
}

/** 格式化文件大小显示 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** 在工具调用等节点前结束当前思考段，便于下一段 thinking 新开一块；完成后折叠，可手动展开 */
function sealOpenThinkingBlocks(lastItem: { content: any[] }, streamStartTime: number) {
  const elapsed = Math.round((performance.now() - streamStartTime) / 1000);
  lastItem.content.forEach((c, i) => {
    if (c?.type === 'thinking' && c.status === 'pending') {
      lastItem.content[i] = {
        ...c,
        status: 'complete',
        collapsed: true,
        data: {
          ...c.data,
          title: c.data?.title && c.data.title !== '思考中...' ? c.data.title : `已完成思考(耗时${elapsed}秒)`,
        },
      };
    }
  });
}

function ensureMarkdownBlock(lastItem: { content: any[] }) {
  const last = lastItem.content[lastItem.content.length - 1];
  if (last?.type === 'markdown') return last;
  const block = { type: 'markdown', data: '' };
  lastItem.content.push(block);
  return block;
}

/** 只处理当前助手消息中尚未提交的确认选项。 */
function pendingConfirmation(messageIndex: number, contentIndex: number) {
  const item = chatList.value[messageIndex];
  if (!item || String(item.role || '').toLowerCase() !== 'assistant') return null;
  const block = item.content[contentIndex];
  if (block?.type !== 'user_confirm' || block.data?.confirm_submitted || block.data?.confirm_submitting) return null;
  return block;
}

/** 释放已完成的流，保留无服务端编号的失败输入供重试。新一轮回复可能已复用同一编号。 */
function finishStream(handle: ActiveStreamHandle, id: string | null, visible: boolean) {
  activeStreamHandles.delete(handle);
  if (isUnmounted || Array.from(activeStreamHandles).some((other) => other.key === handle.key)) return;
  removeStreamingSessionKey(handle.key);
  if (id) sessionLiveChatMap.delete(handle.key);
  if (visible) {
    loading.value = false;
    if (followBottom.value) scrollChatListToBottom();
  }
}

/** 处理原有会话流响应，并将仓库分析错误回传给调用方。 */
const handleData = async (
  userInput: string,
  options?: {
    continueSameAssistant?: boolean;
    assistantMessageIndex?: number;
    /** 本轮附件 ID：必须在 attachments 清空之前捕获后传进来。 */
    attachmentIds?: string[];
  },
) => {
  const startTime = performance.now();
  const streamChatListRef = chatList.value;
  /** 本轮是否已经自动打开过进展面板（只在第一个工具结果时开，避免每次调用都抢焦点）。 */
  let progressAutoOpened = false;
  let streamSessionId = typeof sessionId.value === 'string' && sessionId.value ? sessionId.value : null;

  let lastItem: (typeof chatList.value)[number] | undefined;
  if (options?.continueSameAssistant && options.assistantMessageIndex != null) {
    const it = chatList.value[options.assistantMessageIndex];
    if (!it || String(it.role || '').toLowerCase() !== 'assistant') {
      return;
    }
    lastItem = it;
  } else {
    lastItem = chatList.value[chatList.value.length - 1];
  }
  if (!lastItem) {
    return;
  }

  /**
   * 当前视图是否属于此流。批量刷新会更换数组，
   * 首个会话编号返回前，还需核对发起请求时的消息对象。
   */
  const isViewingThisStream = () => {
    if (streamSessionId && sessionId.value === streamSessionId) return true;
    return chatList.value === streamChatListRef || chatList.value.includes(lastItem);
  };
  const sidForStream = typeof sessionId.value === 'string' && sessionId.value.trim() ? sessionId.value.trim() : '';
  const pkForStream = pendingHistoryClientKey.value?.trim() || '';
  if (!sidForStream && !pkForStream) {
    console.warn('handleData: missing session_id and pending placeholder');
    return;
  }
  let streamTrackingKey = sidForStream || pkForStream;
  sessionLiveChatMap.set(streamTrackingKey, streamChatListRef);
  addStreamingSessionKey(streamTrackingKey);
  loading.value = true;
  const controller = new AbortController();
  const streamHandle: ActiveStreamHandle = { key: streamTrackingKey, controller, reader: null };
  activeStreamHandles.add(streamHandle);

  try {
    const userText = typeof userInput === 'string' ? userInput : '';
    const requestParams: {
      session_id?: string;
      messages: Array<{
        role: string;
        content: string;
      }>;
      stream: boolean;
      deep_think: boolean;
      model: string;
      [key: string]: unknown;
    } = {
      messages: [
        {
          role: 'user',
          content: userText,
        },
      ],
      stream: true,
      deep_think: isChecked.value,
      // 2026Q2 重构后由 `model` 字段直接选模型，废弃 enable_external_model
      model: selectedModel.value,
    };

    if (sessionId.value) {
      requestParams.session_id = sessionId.value;
    }
    // 带上控制台当前项目：ai-service 的工具（如主机统计）默认按项目作用域查询。
    const projectId = currentProjectIdFromQuery();
    if (projectId > 0) {
      requestParams.project_id = String(projectId);
    }
    // 页面上下文（哪个页面、选中了什么）：后端包成防注入数据区注入本轮输入。
    const pageCtx = chatPageContext(projectId);
    const assetAgent = Number(route?.query?.asset_agent || 0);
    const assetResource = String(route?.query?.asset_resource || '');
    if (assetAgent && assetResource && projectId > 0) {
      const asset = await diagnosticAsset(projectId, assetAgent, assetResource);
      if (asset && currentProjectIdFromQuery() === projectId && Number(route.query.asset_agent) === assetAgent
        && route.query.asset_resource === assetResource) {
        requestParams.page_name = '主机业务归属';
        requestParams.page_data = JSON.stringify({ asset, alert_id: Number(route.query.alert_id) || undefined });
      }
    } else if (pageCtx) {
      requestParams.page_name = pageCtx.pageName;
      requestParams.page_data = pageCtx.pageData;
    }
    // 本地知识库检索：命中会回传 retrieval/citation，回答带来源。
    requestParams.enable_retrieval = retrievalEnabled.value;
    const attachmentIds = options?.attachmentIds ?? [];
    if (attachmentIds.length > 0) {
      requestParams.attachment_ids = attachmentIds;
    }
    if (mcpToolsTouched.value) {
      requestParams.enabled_mcp_tools = enabledMcpTools.value;
    }

    const response = await fetch(AI_CHAT_STREAM_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAiAuthHeaders(),
      },
      credentials: AI_FETCH_CREDENTIALS,
      body: JSON.stringify(requestParams),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new AiHttpError(response.status);
    }

    if (!response.body) {
      throw new Error('无法获取可读流');
    }

    if (isViewingThisStream()) loading.value = false;

    const reader = response.body.getReader();
    streamHandle.reader = reader;

    let buffer = '';
    const writeBlock = createStreamWriter(lastItem.content, () => sealOpenThinkingBlocks(lastItem, startTime));
    let unboundKey = pkForStream;
    let receivedSessionId: string | null = null; // 接收到的 session_id
    // 后端每轮结束都会发 done（TerminalEvent）；EOF 却没收到 done = 网关/上游中途断开。
    let receivedTerminalEvent = false;
    /** done 的 finish_reason：stop=正常，forced_final=服务端强制收尾，timed_out=上游超时。 */
    let finishReason = '';
    /** 当前 SSE 事件类型（标准格式 event: xxx 下一行的 data 按此解析） */
    let currentEventType = '';

    // 将回应绑定到发起请求的会话，避免切换页面后把内容写入另一段对话。
    function bindSession(id: string) {
      receivedSessionId = id;
      if (!streamSessionId) {
        streamSessionId = id;
        sessionLiveChatMap.set(id, streamChatListRef);
      }
      if (id && streamTrackingKey !== id && streamTrackingKey.startsWith('pending-')) {
        sessionLiveChatMap.delete(streamTrackingKey);
        migrateStreamingSessionKey(streamTrackingKey, id);
        streamTrackingKey = id;
        streamHandle.key = id;
      }
      if (isViewingThisStream()) {
        sessionId.value = id;
        isNewChat.value = false;
      }
      if (unboundKey && id) {
        emit('session-bound', { clientKey: unboundKey, sessionId: id });
        if (pendingHistoryClientKey.value === unboundKey) pendingHistoryClientKey.value = null;
        unboundKey = '';
      }
    }

    // 只处理完整的数据行，返回该事件是否改动了消息内容。
    function processLine(line: string): boolean {
      if (line.startsWith('event:')) {
        currentEventType = line.substring(6).trim();
        return false;
      }
      if (!line.startsWith('data:') || currentEventType === 'token_usage' || currentEventType === 'metrics') {
        return false;
      }
      const jsonStr = line.substring(5).trim();
      if (!jsonStr) return false;
      try {
        const data = JSON.parse(jsonStr);
        if (currentEventType === 'done') {
          receivedTerminalEvent = true;
          finishReason = String(data.finish_reason || '');
        }
        if (currentEventType === 'data' && data.session_id) bindSession(String(data.session_id));

        const changed = writeBlock(currentEventType, data);
        // 只有前台会话的第一条工具结果可以自动打开进展面板。
        if (changed && currentEventType === 'tool_result' && openProgressDetail &&
            !progressAutoOpened && isViewingThisStream()) {
          progressAutoOpened = true;
          const toolName = typeof data.name === 'string' && data.name.trim() ? data.name : '工具结果';
          openProgressDetail({
            automatic: true,
            title: eventReview(currentEventType, data) ? '诊断复核' : toolName,
            content: buildToolResultDetailContent({ name: data.name, ...normalizeToolOutcome(data) }),
            format: 'plaintext',
          });
        }
        return changed;
      } catch {
        console.warn('聊天事件无法解析或显示', currentEventType);
        return false;
      }
    }

    await readTextStream(reader, (chunk, done) => {
      buffer += chunk;
      // 末尾没有换行时也要派发最后一个事件，尤其是表示正常结束的 done。
      if (done && buffer && !buffer.endsWith('\n')) buffer += '\n';
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      let changed = false;
      lines.forEach((line) => {
        if (!controller.signal.aborted && processLine(line)) changed = true;
      });
      // 一次网络读取可能包含数十个事件，只刷新前台会话一次。
      if (changed && !controller.signal.aborted && isViewingThisStream()) {
        chatList.value = [...chatList.value];
        scheduleAutoFollow();
      }
    }, controller.signal);

    if (controller.signal.aborted || isUnmounted) return;

    // 流结束：闭合所有仍 pending 的思考段（含多轮里最后一段）；默认展开，由用户点击收起
    const thinkDuration = Math.round((performance.now() - startTime) / 1000);
    let sealedEndThinking = false;
    lastItem.content.forEach((c: any, i: number) => {
      if (c?.type === 'thinking' && c.status === 'pending') {
        sealedEndThinking = true;
        lastItem.content[i] = {
          ...c,
          status: 'complete',
          collapsed: true,
          data: {
            ...c.data,
            title: c.data?.title && c.data.title !== '思考中...' ? c.data.title : `已完成思考(耗时${thinkDuration}秒)`,
          },
        };
      }
    });
    if (sealedEndThinking && isViewingThisStream()) {
      chatList.value = [...chatList.value];
    }

    // 流正常结束后，保存缓存和更新 session_id
    // 三种"非正常结束"都要让用户看见，而不是自己猜：
    //   1) EOF 却没有 done   → 连接在流式中途断开
    //   2) done.timed_out    → 上游模型超时，服务端提前收尾
    //   3) done.forced_final → 服务端按当前进度强制结束
    // 都保留已收到内容，只追加一条提示，不把整条消息改成错误态。
    let incompleteNote = '';
    if (!receivedTerminalEvent) {
      incompleteNote = '回答未完整返回：连接在流式过程中断开，已保留收到的内容，可重试。';
    } else if (finishReason === 'timed_out') {
      incompleteNote = '上游模型超时（timed_out）：回答可能不完整，可重试。';
    } else if (finishReason === 'forced_final') {
      incompleteNote = '回答已按当前进度提前结束（forced_final）。';
    }
    if (incompleteNote) {
      sealOpenThinkingBlocks(lastItem, startTime);
      lastItem.content.push({
        type: 'sse_error',
        data: { message: incompleteNote, retryable: true },
      });
      if (isViewingThisStream()) chatList.value = [...chatList.value];
    }

    // 回答完成后收起 retrieval / plan 的展开区域
    lastItem.content.forEach((c: { type?: string; expanded?: boolean }) => {
      if ((c.type === 'retrieval' || c.type === 'plan') && c.expanded !== undefined) {
        c.expanded = false;
      }
    });

    // 更新 session_id
    if (receivedSessionId && isViewingThisStream()) {
      sessionId.value = receivedSessionId;
      isNewChat.value = false;
    }
    if (streamSessionId) {
      emit('session-finished', { sessionId: streamSessionId });
    }
  } catch (error: unknown) {
    const err = error as { name?: string };
    if (controller.signal.aborted || err?.name === 'AbortError') {
      // 请求已停止或组件已卸载，不再改写为错误态
    } else {
      console.error('请求出错:', error);
      lastItem.role = 'error';
      const displayMessage = formatAiChatError(error);
      notifyPreparedAnalysisFailure(streamSessionId, displayMessage);
      const thinkIdx = lastItem.content.findIndex((c: { type?: string }) => c.type === 'thinking');
      if (thinkIdx >= 0) {
        const c = lastItem.content[thinkIdx];
        lastItem.content[thinkIdx] = {
          ...c,
          status: 'error',
          data: {
            ...c.data,
            text: displayMessage,
          },
        };
      }
      const md = ensureMarkdownBlock(lastItem);
      md.data = displayMessage;
    }
  } finally {
    finishStream(streamHandle, streamSessionId, isViewingThisStream());
  }
};

/** 处理发送事件，跳过输入法仍在组合的按键。 */
const inputEnter = (inputValue: string) => {
  if (isComposing.value) return;
  if (isCurrentSessionStreaming.value) return;
  if (suggestionJustFilled.value) {
    suggestionJustFilled.value = false;
    return;
  }
  const typed = inputValue?.trim();
  const pending = attachments.value;
  // 允许"只发附件"：空文本用占位指令，服务端把附件正文注入本轮输入。
  const text = typed || (pending.length > 0 ? '请分析附件' : '');
  if (!text) return;
  if (!checkModel()) return;

  const userContent: Array<Record<string, unknown>> = [{ type: 'text', data: text }];
  if (pending.length > 0) {
    userContent.push({
      type: 'attachment',
      data: pending.map((item) => ({
        fileType: item.kind === 'image' ? 'image' : 'file',
        name: item.name,
        size: item.size,
        url: '',
      })),
    });
  }
  chatList.value.push({
    role: 'user',
    variant: 'base',
    content: userContent,
  });
  // 先取出本轮附件 ID 再清空：请求体里的 attachment_ids 要用它，
  // 否则服务端拿不到任何 attachment（线上实测：附件正文从未进模型）。
  const pendingAttachmentIds = pending.map((item) => item.id);
  attachments.value = [];
  /** 不预置 thinking：严格按 SSE 顺序渲染（常见为 data → turn_start → thinking…），避免首屏多一块空思考 */
  chatList.value.push({
    role: 'assistant',
    variant: 'text',
    content: [],
  });
  /** 同一轮未拿到 session_id 前只保留一个占位，避免快速连发覆盖 pending 导致 session-bound 与侧栏错位 */
  if (!sessionId.value && !pendingHistoryClientKey.value) {
    const clientKey = newPendingClientKey();
    pendingHistoryClientKey.value = clientKey;
    emit('session-placeholder', { clientKey });
  }
  // 新消息发出后回到"跟随最新"状态，即使此前在翻历史。
  resumeFollowBottom();
  scrollChatListToBottom();
  handleData(text, { attachmentIds: pendingAttachmentIds });
  query.value = '';
};

/** 重试前先确认模型可用，避免丢掉原始回答。 */
function handleRetry(assistantMessageIndex: number) {
  if (isCurrentSessionStreaming.value || !checkModel()) return;
  let userText = '';
  for (let i = assistantMessageIndex - 1; i >= 0; i--) {
    const item = chatList.value[i] as Record<string, any>;
    if (String(item?.role || '').toLowerCase() === 'user') {
      const { content } = item;
      if (Array.isArray(content)) {
        const textBlock = content.find((c: any) => c.type === 'text' && typeof c.data === 'string');
        if (textBlock) userText = textBlock.data;
      } else if (typeof content === 'string') {
        userText = content;
      }
      break;
    }
  }
  chatList.value.splice(assistantMessageIndex, 1);
  const params = { role: 'assistant', variant: 'text', content: [] as any[] };
  chatList.value.splice(assistantMessageIndex, 0, params);
  chatList.value = [...chatList.value];
  scrollChatListToBottom();
  handleData(userText);
}

/** user_confirm 选项提交：先调 confirm，再在同一助手消息上继续拉取 SSE */
async function handleUserConfirmSelect(payload: {
  messageIndex: number;
  contentIndex: number;
  selectedValues: string[];
  displayText: string;
  inputText?: string;
}) {
  if (isCurrentSessionStreaming.value) {
    ChatToast.warning('回答生成中，请稍候再选择');
    return;
  }
  const { messageIndex, contentIndex, selectedValues, displayText } = payload;
  const note = (payload.inputText || '').trim();
  const block = pendingConfirmation(messageIndex, contentIndex);
  if (!block) return;

  const confirmId = block.data?.confirm_id;
  const sid = sessionId.value;
  if (!confirmId || !sid) {
    ChatToast.error('缺少确认信息，请重新发起对话');
    return;
  }

  // 选项 value 由后端下发：allow=批准，deny=拒绝；旧事件没有 value 时按批准处理。
  const denied = selectedValues.some((v) => ['deny', 'cancel', 'reject'].includes(String(v).toLowerCase()));
  // 没有模型时也允许用户拒绝已有操作，但不得发送空模型的后续请求。
  if (!denied && !checkModel()) return;
  block.data = { ...block.data, confirm_submitting: true };
  block.data = {
    ...block.data,
    selected_values: [...selectedValues],
    selected_display: note ? `${displayText}（${note}）` : displayText,
    input_text: note,
  };
  chatList.value = [...chatList.value];

  try {
    // 两套契约同时送：approved（现行）+ selected_values/input_text/cancelled（原版）。
    // 后端以 selected_values/cancelled 为准，兼容只认 approved 的旧实现。
    await aiApi.confirmChat({
      confirm_id: String(confirmId),
      approved: !denied,
      selected_values: [...selectedValues],
      input_text: note || null,
      cancelled: denied,
    });
  } catch (err: unknown) {
    block.data = { ...block.data, confirm_submitting: false };
    chatList.value = [...chatList.value];
    const msg = err instanceof Error ? err.message : '确认失败';
    ChatToast.error(msg);
    return;
  }

  block.data = {
    ...block.data,
    confirm_submitting: false,
    confirm_submitted: true,
    // 成功后不能再写回纯 displayText：会把上一步带补充说明的文案覆盖掉。
    selected_display: note ? `${displayText}（${note}）` : displayText,
  };
  chatList.value = [...chatList.value];

  if (!hasModel.value) return;
  // 批准：把选择回灌给模型继续同一轮；拒绝：明确告知不要重试。
  const userMsg = denied
    ? `我拒绝了这次操作，请停止执行，也不要重试。${note ? `补充说明：${note}` : ''}`
    : `我选择了 ${displayText}${note ? `，补充说明：${note}` : ''}`;
  await handleData(userMsg, {
    continueSameAssistant: true,
    assistantMessageIndex: messageIndex,
  });
}

/** 等待模型时用户可能已切换了会话，离开后不再自动发送提示。 */
async function startPreparedAnalysis(preparedSessionId: string, prompt: string, signal?: AbortSignal) {
  if (isUnmounted || signal?.aborted) return;
  clearConfirm();
  if (!selectedModel.value) await fetchModels();
  if (isUnmounted || signal?.aborted) return;
  sessionId.value = preparedSessionId;
  isNewChat.value = true;
  if (!hasModel.value) {
    query.value = prompt;
    notifyPreparedAnalysisFailure(preparedSessionId, modelHint.value);
    return;
  }
  inputEnter(prompt);
}

defineExpose({
  doNewChat: clearConfirm,
  getVisibleSessionId,
  forgetSession,
  resumeSession,
  loadSession,
  startPreparedAnalysis,
  /** 恢复仓库任务会话，只有空会话才需要发送第一条请求。 */
  async loadPreparedAnalysis(id: string, prompt: string, data: unknown, signal?: AbortSignal) {
    if (isUnmounted || signal?.aborted) return;
    if (extractSessionHistoryMessages(data).length) loadSession(id, data);
    else await startPreparedAnalysis(id, prompt, signal);
  },
});
</script>
<style lang="less" scoped>
@import '../style/common.less';

.chat-list-with-scroll-btn {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
}

.chat-list-with-scroll-btn :deep(.t-chat) {
  flex: 1;
  min-height: 0;
}

.chat-scroll-to-bottom-floating {
  z-index: 999;
}

.chat-cancel-plain {
  margin-top: 4px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--td-warning-color);
}

.chat-cancel-plain--merged {
  margin-top: 8px;
}

.turn-timeline-block {
  margin-top: 10px;
}

.turn-timeline-block__header {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.turn-timeline-block__logo {
  font-size: 14px;
  margin: 10px 0;
  line-height: 22px;
}

.turn-timeline-block__title {
  font-size: 14px;
  font-weight: 500;
  color: var(--td-text-color-primary);
  text-align: left;
}

.turn-timeline-block__chev {
  flex-shrink: 0;
  font-size: 18px;
  color: var(--td-text-color-placeholder);
}

.turn-timeline-block__body {
  margin-top: 8px;
}

::-webkit-scrollbar-thumb {
  background-color: var(--td-scrollbar-color);
}

::-webkit-scrollbar-thumb:horizontal:hover {
  background-color: var(--td-scrollbar-hover-color);
}

::-webkit-scrollbar-track {
  background-color: var(--td-scroll-track-color);
}

.model-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.chat-sender-prefix {
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  align-items: center;
  overflow: visible;
}
.chat-sender-prefix .chat-sender-select {
  flex-shrink: 0;
  white-space: nowrap;
}

.chat-sender-select {
  width: fit-content;
  min-width: 0;
}

/* 输入区能力开关：默认弱化为灰色，开启时品牌色，避免一排"花按钮" */
.chat-sender-chip {
  flex-shrink: 0;
  height: 26px;
  padding: 0 6px;
  font-size: 12px;
  color: var(--td-text-color-secondary);

  &.is-on {
    color: var(--td-brand-color);
    background: var(--td-brand-color-light);
    border-radius: 6px;
  }

  &:disabled {
    color: var(--td-text-color-placeholder);
  }
}

.chat-file-input {
  display: none;
}

.cite-source-mask {
  position: fixed;
  inset: 0;
  z-index: 2400;
  display: flex;
  justify-content: flex-end;
  background: rgba(0, 0, 0, 0.24);
}

.cite-source {
  display: flex;
  flex-direction: column;
  width: 480px;
  max-width: 92vw;
  height: 100%;
  background: #fff;
  box-shadow: -2px 0 12px rgba(0, 0, 0, 0.12);
}

.cite-source__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid #ddd;
  background: #f5f6f7;
}

.cite-source__heading {
  min-width: 0;
}

.cite-source__title {
  margin: 0;
  color: rgba(0, 0, 0, 0.9);
  font-size: 14px;
  font-weight: 600;
  line-height: 22px;
}

.cite-source__meta {
  margin: 2px 0 0;
  color: rgba(0, 0, 0, 0.6);
  font-size: 12px;
  line-height: 18px;
  word-break: break-all;
}

.cite-source__close {
  flex: none;
  height: 24px;
  padding: 0 10px;
  border: 1px solid #ddd;
  border-radius: 3px;
  background: #fff;
  color: rgba(0, 0, 0, 0.9);
  font-size: 12px;
  cursor: pointer;
}

.cite-source__close:hover {
  border-color: #0052d9;
  color: #0052d9;
}

.cite-source__note {
  margin: 0;
  padding: 8px 16px;
  border-bottom: 1px solid #eee;
  background: #fff8e6;
  color: #b28600;
  font-size: 12px;
}

.cite-source__body {
  flex: 1;
  margin: 0;
  padding: 14px 16px;
  overflow: auto;
  color: rgba(0, 0, 0, 0.9);
  font-family: inherit;
  font-size: 13px;
  line-height: 22px;
  white-space: pre-wrap;
  word-break: break-word;
}

.chat-attachment-chip {
  flex-shrink: 0;
  max-width: 160px;
}

.chat-attachment-kind {
  margin-left: 6px;
  padding: 0 4px;
  border-radius: 2px;
  background: rgba(0, 82, 217, 0.08);
  color: #0052d9;
  font-size: 11px;
}

.chat-attachment-uploading {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}

.chat-tools-panel {
  width: 320px;
  max-height: 360px;
  overflow: auto;
  padding: 12px;
}

.chat-tools-panel__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--td-text-color-primary);
  margin-bottom: 8px;
}

.chat-tools-panel__row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--td-border-level-1-color);
}

.chat-tools-panel__desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--td-text-color-secondary);
  padding-left: 24px;
}

.chat-tools-panel__empty,
.chat-tools-panel__hint {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
  padding-top: 8px;
}
.chat-sender-select :deep(.t-select__wrap),
.chat-sender-select :deep(.t-input) {
  width: auto !important;
  min-width: 0;
}

:deep(.t-chat__text--user),
:deep(.t-chat__item--variant--base.t-chat__item__role--user .t-chat__item__content) {
  background-color: var(--chat-user-msg-bg) !important;
  color: var(--chat-user-msg-color);
  border-radius: var(--td-radius-default, 6px);
  padding: 10px 14px;
  font-size: var(--td-font-size-body-medium, 14px);
  line-height: 1.65;
}

.sender-select__icon {
  color: var(--td-brand-color);
  font-size: 14px;
}

/**
 * 欢迎区：新会话居中展示欢迎文案 + 建议问题卡片。
 * 用户发送第一条消息后自动隐藏，切换回 t-chat-list 正常对话视图。
 */
.welcome-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 24px 120px;
  pointer-events: none;
  overflow-y: auto;
}

.welcome-content {
  max-width: 600px;
  width: 100%;
  text-align: center;
  pointer-events: auto;
}

.welcome-text {
  font-size: 15px;
  line-height: 1.7;
  color: var(--td-text-color-primary);
  margin: 0 0 24px;
}

.welcome-suggestions {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  max-width: 560px;
  margin: 0 auto;
}

.welcome-suggestions .suggestion-item {
  box-sizing: border-box;
  padding: 12px 16px;
  background-color: var(--chat-suggestion-card-bg, #f5f5f5);
  border: 1px solid var(--td-border-level-1-color, #e7e7e7);
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}

.welcome-suggestions .suggestion-item:hover {
  background-color: var(--chat-suggestion-card-hover-bg, #ebebeb);
  border-color: var(--td-border-level-2-color, #dcdcdc);
}

.welcome-suggestions .suggestion-item__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.welcome-suggestions .suggestion-item__category {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--chat-suggestion-category-color, var(--td-text-color-primary));
}

.welcome-suggestions .suggestion-item__question {
  font-size: 12px;
  line-height: 1.45;
  color: var(--chat-suggestion-question-color, var(--td-text-color-secondary));
}
</style>

<style lang="less">
.agent-select-dropdown .t-select-option {
  height: auto;
  min-height: 32px;
  max-width: 100%;
  box-sizing: border-box;
  align-items: flex-start;
  padding: 8px 12px;
  line-height: 1.5;
}
.agent-select-dropdown .t-select-option span {
  white-space: normal;
  overflow: visible;
  text-overflow: unset;
}
.agent-select-dropdown .agent-option {
  display: block;
  width: 100%;
  padding: 0;
  text-align: left;
}
.agent-select-dropdown .agent-option__label {
  display: block;
  font-weight: 500;
  color: var(--td-text-color-primary);
  margin-bottom: 4px;
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.agent-select-dropdown .agent-option__badge {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  font-size: 11px;
  font-weight: 400;
  line-height: 18px;
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
  border-radius: 9px;
}
.agent-select-dropdown .agent-option__desc {
  margin: 0 0 6px;
  font-size: 10px;
  color: var(--chat-suggestion-question-color);
  word-break: break-word;
}
.agent-select-dropdown .agent-option__link {
  font-size: 12px;
  color: var(--td-brand-color);
  text-decoration: underline;
}

.agent-select-dropdown.t-select__dropdown .t-popup__content {
  max-width: min(440px, calc(100vw - 32px));
  box-sizing: border-box;
  max-height: min(85vh, 560px);
}
.agent-select-dropdown.t-select__dropdown {
  max-width: min(440px, calc(100vw - 32px));
}

.mcp-tools-popup-inner.t-popup__content {
  padding: 0 !important;
  max-width: min(440px, calc(100vw - 32px));
  max-height: min(85vh, 560px);
  box-sizing: border-box;
}

.gf-popup-inner.t-popup__content {
  padding: 0 !important;
  max-width: min(440px, calc(100vw - 32px));
  max-height: min(85vh, 560px);
  box-sizing: border-box;
}
</style>
