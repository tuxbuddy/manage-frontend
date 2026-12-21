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
                <ChevronUpIcon v-if="chunk.expanded" class="turn-timeline-block__chev" aria-hidden="true" />
                <ChevronDownIcon v-else class="turn-timeline-block__chev" aria-hidden="true" />
              </div>
              <div v-show="chunk.expanded" class="turn-timeline-block__body">
                <ChatAssistantChunkSegments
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

            <ChatAssistantChunkSegments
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
        <t-chat-sender
          v-model="query"
          :loading="isCurrentSessionStreaming"
          :stop-disabled="false"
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
                :placeholder="modelPlaceholder"
                :popup-props="{ overlayClassName: 'agent-select-dropdown' }"
              >
                <template #prefixIcon>
                  <!-- 原为 RobotIcon(0.4.x+)，回退 0.3.4 用 ChatIcon 替代 -->
                  <ChatIcon class="sender-select__icon" />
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
                  <template #icon><LightbulbIcon /></template>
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
                  <template #icon><SearchIcon /></template>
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
                  <template #icon><ToolsIcon /></template>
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
                  <template #icon><AttachIcon /></template>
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
        <ArrowDownIcon />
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
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import ChatAssistantChunkSegments from '@/pages/ai/components/ChatAssistantChunkSegments.vue';
import TChatList from '@/pages/ai/components/AiChatList.vue';
import TChatSender from '@/pages/ai/components/AiChatSender.vue';
import { SSE_EVENT_DETAIL_OPENER_KEY, type SseEventDetailOpener } from '@/pages/ai/utils/sseEventDetail';
import { buildToolResultDetailContent } from '@/pages/ai/utils/toolProgressDetail';
import { applyToolResult, normalizeToolOutcome } from '@/pages/ai/utils/toolResult';
import { diagnosticAsset } from '@/manage/api/assetContext';
import { chatPageContext } from '@/manage/pageContext';
import '@/pages/ai/style/highlight.css';
import { useRoute } from 'vue-router';
import aiApi, { AI_CHAT_STREAM_URL, AI_FETCH_CREDENTIALS, buildAiAuthHeaders } from '@/service/ai';
import { AiHttpError, formatAiChatError } from '@/pages/ai/utils/aiErrors';
// setup 期取路由：事件回调里再调 useRoute() 没有活动实例。
// 单测/非路由上下文下 useRoute() 可能返回 undefined，取值统一走这个 helper。
const route = useRoute();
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

function noteUserScrollIntent() {
  lastUserScrollIntentAt = performance.now();
}

function bindScrollIntent(list: HTMLElement | null) {
  if (!list || scrollIntentBound === list) return;
  const opts = { passive: true } as AddEventListenerOptions;
  list.addEventListener('wheel', noteUserScrollIntent, opts);
  list.addEventListener('touchstart', noteUserScrollIntent, opts);
  list.addEventListener('touchmove', noteUserScrollIntent, opts);
  list.addEventListener('keydown', noteUserScrollIntent, opts);
  scrollIntentBound = list;
}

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

function pickAttachment() {
  fileInputRef.value?.click();
}

async function onFilesPicked(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  for (const file of files) {
    if (file.size > 10 * 1024 * 1024) {
      ChatToast.error(`${file.name} 超过 10MB，已跳过`);
      continue;
    }
    uploading.value = true;
    try {
      const result = await aiApi.uploadAttachment(file);
      attachments.value = [
        ...attachments.value,
        {
          id: result.attachment.id,
          name: result.attachment.name,
          size: result.attachment.size,
          kind: result.attachment.kind,
        },
      ];
    } catch (err) {
      ChatToast.error(err instanceof Error ? err.message : '附件上传失败');
    } finally {
      uploading.value = false;
    }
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

function removeAttachment(id: string) {
  attachments.value = attachments.value.filter((item) => item.id !== id);
  void aiApi.deleteAttachment(id).catch(() => undefined);
}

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

function toggleMcpTool(name: string) {
  mcpToolsTouched.value = true;
  const next = new Set(enabledMcpTools.value);
  if (next.has(name)) next.delete(name);
  else next.add(name);
  enabledMcpTools.value = [...next];
  void aiApi.setPreferences({ enabled_mcp_tools: enabledMcpTools.value }).catch(() => undefined);
}

interface ModelCategoryItem {
  id: string;
  name: string;
  description?: string;
  deep_think?: boolean;
  provider?: string;
}

/** 模型分类下拉：value 为 category id，请求里用 enable_external_model */
const modelOptions = ref<
  Array<{
    value: string;
    label: string;
    description: string;
    deep_think: boolean;
  }>
>([]);
const selectedModel = ref('');
// 模型列表加载失败（ai-service 不可用/未配置 LLM）：此前只打 console.warn，
// 用户在下拉里只看到空白「模型」占位却不知原因——给可见占位与发送拦截提示。
const modelLoadFailed = ref(false);
const modelPlaceholder = computed(() => (modelLoadFailed.value ? '模型服务不可用' : '模型'));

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

/** fetchModels：加载当前可用模型列表。 */
async function fetchModels() {
  try {
    const json = (await aiApi.getModels()) as Record<string, unknown>;
    // 兼容两种 envelope：{data: {models: []}} 与 {models: []}
    const models: ModelCategoryItem[] =
      (json?.data as { models?: ModelCategoryItem[] } | undefined)?.models ??
      (json?.models as ModelCategoryItem[] | undefined) ??
      [];
    if (!Array.isArray(models) || models.length === 0) {
      return;
    }
    modelOptions.value = models.map((m) => ({
      value: m.id,
      label: m.name || m.id,
      description: m.description || '',
      deep_think: Boolean(m.deep_think),
    }));
    selectedModel.value = models[0].id;
  } catch (e) {
    modelLoadFailed.value = true;
    console.warn('fetch models error', e);
  }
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

// 会话管理
const sessionId = ref<string | null>(null);
const isNewChat = ref(true);
/** 会话内存态：用于会话切换后恢复未结束 SSE 的实时渲染 */
const sessionLiveChatMap = ref(new Map<string, any[]>());
/** 侧边栏占位会话 id，收到 SSE 的 session_id 后绑定为真实 id 并清空 */
const pendingHistoryClientKey = ref<string | null>(null);
// 输入法组合状态
const isComposing = ref(false);

onMounted(() => {
  void Promise.all([fetchModels(), fetchSuggestedQuestions()]);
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

const handleChatScroll = function () {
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
const clearConfirm = function () {
  chatList.value = [createWelcomeMessageSnapshot()];
  sessionId.value = null;
  pendingHistoryClientKey.value = null;
  isNewChat.value = true;
  scrollChatListToBottom();
};

/** getSession 返回中单条消息的 part（与 SSE 语义对齐） */
interface SessionHistoryPart {
  type: string;
  content?: string;
  tool_call_id?: string;
  name?: string;
  arguments?: unknown;
  args?: unknown;
  input?: unknown;
  result?: unknown;
  success?: boolean;
  error?: unknown;
  [key: string]: unknown;
}

/** 从会话详情 body 中取消息列表：优先 history（新），其次 messages（旧） */
function extractSessionHistoryMessages(data: unknown): unknown[] {
  if (!data || typeof data !== 'object') return [];
  const d = data as Record<string, unknown>;
  if (Array.isArray(d.history)) return d.history;
  if (Array.isArray(d.messages)) return d.messages;
  return [];
}

function appendAssistantMarkdown(blocks: Array<Record<string, unknown>>, text: string) {
  if (!text) return;
  const last = blocks[blocks.length - 1];
  if (last?.type === 'markdown') {
    last.data = String(last.data ?? '') + text;
  } else {
    blocks.push({ type: 'markdown', data: text });
  }
}

function normalizeHistoryToolCallData(part: SessionHistoryPart) {
  return {
    // 无 type 的旧片段用 id 作为调用标识，才能与 tool_result 配对。
    tool_call_id: part.tool_call_id ?? (part as { id?: string }).id,
    name: part.name,
    arguments: part.arguments ?? part.args ?? part.input ?? {},
  };
}

function mergeHistoryToolResult(blocks: Array<Record<string, unknown>>, part: SessionHistoryPart) {
  const id = part.tool_call_id;
  const prev = [...blocks]
    .reverse()
    .find((c) => c.type === 'tool_call' && (c.data as Record<string, unknown>)?.tool_call_id === id);
  const resultBody =
    part.result !== undefined && part.result !== null
      ? typeof part.result === 'string'
        ? part.result
        : JSON.stringify(part.result)
      : typeof part.content === 'string'
        ? part.content
        : '';
  if (prev && prev.data && typeof prev.data === 'object') {
    const d = prev.data as Record<string, unknown>;
    d.result = {
      success: part.success !== false && part.error == null,
      result: resultBody,
      error: part.error,
    };
  } else {
    blocks.push({
      type: 'tool_result',
      data: {
        tool_call_id: id,
        name: part.name,
        success: part.success,
        result: resultBody,
        error: part.error,
      },
    });
  }
}

/** 将 assistant 的 parts[] 转为与 SSE 流式一致的 content 块；每条 thinking 单独成段、顺序与数组一致 */
function convertAssistantPartsToContent(
  parts: SessionHistoryPart[],
  agentLabel?: string,
): Array<Record<string, unknown>> {
  const content: Array<Record<string, unknown>> = [];

  for (const part of parts) {
    // 早期 tool_call 片段落库时没有 type 字段（只有 id/name/arguments），
    // 不归一会整段被丢弃，最后回落成一张空白卡片。
    const raw = part as Record<string, unknown> | undefined;
    const pt = part?.type || (raw?.name && raw?.arguments !== undefined ? 'tool_call' : undefined);
    if (pt === 'token_usage' || pt === 'metrics') continue;
    if (pt === 'thinking') {
      const txt = typeof part.content === 'string' ? part.content : '';
      content.push({
        type: 'thinking',
        status: 'complete',
        collapsed: true,
        data: { title: '思考过程', text: txt },
      });
      continue;
    }

    if (pt === 'turn_start') {
      const pr = part as Record<string, unknown>;
      const nested =
        pr.data && typeof pr.data === 'object' && !Array.isArray(pr.data) ? (pr.data as Record<string, unknown>) : {};
      const tr = pr.turn ?? nested.turn;
      const prev = content.filter((x) => x.type === 'turn_start').length;
      const turn = typeof tr === 'number' && !Number.isNaN(tr) ? tr : Number(tr) || prev + 1;
      const turnData: Record<string, unknown> = { turn };
      const an = pr.agent_name ?? nested.agent_name ?? agentLabel;
      if (typeof an === 'string' && an.trim()) {
        turnData.agent_name = an.trim();
      }
      content.push({
        type: 'turn_start',
        data: turnData,
        expanded: true,
      });
      continue;
    }

    if (pt === 'text') {
      appendAssistantMarkdown(content, typeof part.content === 'string' ? part.content : '');
    } else if (pt === 'user_confirm') {
      const data: Record<string, unknown> = { ...(part as Record<string, unknown>) };
      delete data.type;
      // 已批准/拒绝的确认：历史里直接显示结果并锁住按钮，避免重复点击落到 410。
      if (data.approved === true) {
        data.confirm_submitted = true;
        data.selected_display = '允许执行';
      } else if (data.approved === false) {
        data.confirm_submitted = true;
        data.selected_display = '取消';
      }
      content.push({ type: 'user_confirm', data });
    } else if (pt === 'tool_call') {
      content.push({
        type: 'tool_call',
        data: normalizeHistoryToolCallData(part),
      });
    } else if (pt === 'tool_result') {
      mergeHistoryToolResult(content, part);
    } else if (
      pt === 'retrieval' ||
      pt === 'plan' ||
      pt === 'todo_update' ||
      pt === 'citation' ||
      pt === 'tool_confirm' ||
      pt === 'sse_error'
    ) {
      const raw = { ...(part as Record<string, unknown>) };
      delete raw.type;
      content.push({
        type: pt,
        data: raw,
        ...(pt === 'retrieval' ? { expanded: false } : {}),
        ...(pt === 'plan' ? { expanded: true } : {}),
      });
    } else if (pt) {
      const fallback = typeof part.content === 'string' ? part.content : `\`\`\`json\n${JSON.stringify(part)}\n\`\`\``;
      appendAssistantMarkdown(content, fallback);
    }
  }
  return content.length ? content : [{ type: 'markdown', data: '' }];
}

/** 会话历史中 role=cancel 的展示文案（兼容 parts / 顶层字符串字段） */
function extractCancelMessageTextFromApi(item: Record<string, unknown>): string {
  const parts = Array.isArray(item.parts) ? item.parts : null;
  if (parts?.length) {
    let acc = '';
    for (const p of parts as SessionHistoryPart[]) {
      if (p?.type === 'text' && typeof p.content === 'string') {
        acc += p.content;
      } else if (p?.type === 'cancel' && typeof p.content === 'string') {
        acc += p.content;
      }
    }
    const t = acc.trim();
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
/**
 * 把 role=tool 的结果消息并回上一条 assistant 的 tool_call 卡片。
 * 后端把工具结果单独存成 role=tool 消息（extra 里带 tool_call_id/name），
 * 不并回的话历史里工具卡一直「执行中」，结果还会以原始 JSON 文本单独出现。
 */
function mergeToolMessagesIntoAssistant(apiMessages: any[]): any[] {
  const out: any[] = [];
  for (const item of apiMessages) {
    const role = String(item?.role || '').toLowerCase();
    if (role !== 'tool') {
      out.push(item);
      continue;
    }
    let extra: Record<string, unknown> = {};
    const rawExtra = (item as Record<string, unknown>).extra;
    try {
      extra = typeof rawExtra === 'string' ? JSON.parse(rawExtra) : ((rawExtra as Record<string, unknown>) || {});
    } catch {
      extra = {};
    }
    const name = extra.name;
    const callId = extra.tool_call_id;
    // 结果消息不一定紧跟在调用消息后面（确认流中间还夹着一条 user_confirm），
    // 所以往前逐个 assistant 消息找真正持有该 tool_call 的那条。
    let target: any = null;
    let call: Record<string, unknown> | undefined;
    for (let i = out.length - 1; i >= 0 && !target; i -= 1) {
      const m = out[i];
      if (String(m?.role || '').toLowerCase() !== 'assistant' || !Array.isArray(m.parts)) continue;
      const calls = (m.parts as Array<Record<string, unknown>>).filter(
        (p) => p?.type === 'tool_call' || (!p?.type && p?.name),
      );
      if (!calls.length) continue;
      const byId = callId ? calls.find((p) => p.tool_call_id === callId || p.id === callId) : undefined;
      const byName = name ? [...calls].reverse().find((p) => p?.name === name) : undefined;
      const hit = byId || byName;
      if (hit) {
        target = m;
        call = hit;
      }
    }
    // 找不到对应调用就保持原样，不吞掉结果。
    if (!target) {
      out.push(item);
      continue;
    }
    target.parts.push({
      type: 'tool_result',
      tool_call_id: callId || call?.id || call?.tool_call_id || '',
      name: name || call?.name || 'tool',
      result: (item as Record<string, unknown>).content,
      // 用户拒绝的执行：卡片标为未执行并给出明确文案（否则会显示成「调用失败」）。
      ...(extra.approved === false ? { success: false, error: '用户拒绝执行' } : {}),
    });
  }
  return out;
}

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
      continue;
    }
    out.push(cur);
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

const convertApiToTDesignFormat = (apiMessages: any[]) => {
  const merged = mergeToolMessagesIntoAssistant(mergeAdjacentAssistantCancelForHistory(apiMessages));
  const converted = merged.map((item) => {
    const roleLc = String(item.role || '').toLowerCase();
    if (roleLc === 'cancel') {
      return {
        role: 'cancel',
        variant: 'text',
        content: [],
        cancelText: extractCancelMessageTextFromApi(item),
      };
    }

    const parts: SessionHistoryPart[] | undefined = Array.isArray(item.parts) ? item.parts : undefined;

    if (parts && parts.length > 0) {
      if (String(item.role || '').toLowerCase() === 'user') {
        let userText = '';
        for (const p of parts) {
          if (p?.type === 'text' && typeof p.content === 'string') {
            userText += p.content;
          }
        }
        return {
          role: 'user',
          variant: 'base',
          content: [{ type: 'text', data: userText }],
        };
      }
      const agentObj = item.agent;
      const agentLabel =
        agentObj && typeof agentObj === 'object'
          ? ((agentObj as Record<string, unknown>).display_name ?? (agentObj as Record<string, unknown>).name)
          : undefined;
      const assistantContent = convertAssistantPartsToContent(
        parts,
        typeof agentLabel === 'string' ? agentLabel : undefined,
      );
      if (item._mergedCancelText) {
        terminateIncompleteAssistantBlocksForCancel(assistantContent);
      }
      return {
        role: 'assistant',
        variant: 'text',
        content: assistantContent,
        ...pickCancelTailFromMerged(item),
      };
    }

    if (String(item.role || '').toLowerCase() === 'user') {
      return {
        role: 'user',
        variant: 'base',
        content: [
          {
            type: 'text',
            data: item.content || '',
          },
        ],
      };
    }
    const content: Array<Record<string, unknown>> = [];
    const reasoning = typeof item.reasoning === 'string' ? item.reasoning.trim() : '';
    const textData = item.readingContent ?? item.content ?? '';

    if (reasoning) {
      content.push({
        type: 'thinking',
        status: 'complete',
        collapsed: true,
        data: {
          title: '思考过程',
          text: reasoning,
        },
      });
    }
    content.push({
      type: 'markdown',
      data: textData,
    });

    if (item._mergedCancelText) {
      terminateIncompleteAssistantBlocksForCancel(content);
    }
    return {
      role: 'assistant',
      variant: 'text',
      content,
      ...pickCancelTailFromMerged(item),
    };
  });
  // 过期确认：把对应工具卡的「执行中」收敛为未执行（pending 已被 TTL 清掉，不会再有结果）。
  expireStaleConfirmCalls(converted);
  return converted;
};

/** 过期确认：按工具名把对应的未完成 tool_call 标成「确认已过期，未执行」。 */
function expireStaleConfirmCalls(list: any[]) {
  for (let i = 0; i < list.length; i += 1) {
    const blocks = Array.isArray(list[i]?.content) ? (list[i].content as Array<Record<string, any>>) : [];
    for (const block of blocks) {
      if (block?.type !== 'user_confirm' || !(block.data as Record<string, unknown>)?.expired) continue;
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
    }
  }
}

const loadSession = (id: string, data: any) => {
  const cached = sessionLiveChatMap.value.get(id);
  if (cached && cached.length > 0) {
    sessionId.value = id;
    pendingHistoryClientKey.value = null;
    isNewChat.value = false;
    chatList.value = cached;
    scrollChatListToBottom();
    return;
  }

  sessionId.value = id;
  pendingHistoryClientKey.value = null;
  isNewChat.value = false;
  const source = extractSessionHistoryMessages(data);
  if (source.length > 0) {
    chatList.value = convertApiToTDesignFormat(source);
  } else {
    chatList.value = [createWelcomeMessageSnapshot()];
  }
  sessionLiveChatMap.value.set(id, chatList.value);
  scrollChatListToBottom();
};

defineExpose({
  doNewChat: clearConfirm,
  loadSession,
  /** loadPreparedAnalysis：恢复由仓库任务预先建立的分析会话。 */
  loadPreparedAnalysis: async (preparedSessionId: string, prompt: string, data: any) => {
    const source = extractSessionHistoryMessages(data);
    if (source.length > 0) {
      loadSession(preparedSessionId, data);
      return;
    }
    clearConfirm();
    if (!selectedModel.value) await fetchModels();
    sessionId.value = preparedSessionId;
    pendingHistoryClientKey.value = null;
    isNewChat.value = true;
    inputEnter(prompt);
  },
  /** startPreparedAnalysis：使用预生成会话和上下文启动仓库分析。 */
  startPreparedAnalysis: async (preparedSessionId: string, prompt: string) => {
    clearConfirm();
    if (!selectedModel.value) await fetchModels();
    sessionId.value = preparedSessionId;
    pendingHistoryClientKey.value = null;
    isNewChat.value = true;
    inputEnter(prompt);
  },
});

// 打开进展页面（由 AIChatWindow provide）
const openProgress = inject<() => void>('openProgress', () => {});
/** 进展侧栏详情：流式 tool_result 等自动推送「应出现在进展里」的最新内容；纯 text 不写入进展面板 */
const openProgressDetail = inject<SseEventDetailOpener | null>(SSE_EVENT_DETAIL_OPENER_KEY, null);

// 输入法组合开始
const handleCompositionStart = () => {
  isComposing.value = true;
};

// 输入法组合结束
const handleCompositionEnd = () => {
  isComposing.value = false;
};

// 组件卸载时清理事件监听器
onBeforeUnmount(() => {
  isUnmounted = true;
  activeStreamHandles.forEach((handle) => {
    handle.controller.abort();
    handle.reader?.cancel().catch(() => undefined);
  });
  activeStreamHandles.clear();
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

const chatList = ref([createWelcomeMessageSnapshot()]);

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
    for (const q of raw as Array<ApiSuggestedQuestion | string>) {
      // 接口可能返回三种形态：纯字符串（后端 AGENT_SUGGESTED_QUESTIONS 是 CSV 字符串列表）、
      // {question, category} 或 {prompt, category}。任一形态都归一为 SuggestionItem，
      // 否则推荐问题会被整条丢弃（欢迎区一条都渲染不出来）。
      const obj = (typeof q === 'string' ? null : (q as ApiSuggestedQuestion)) ?? {};
      const question =
        typeof q === 'string'
          ? q.trim()
          : typeof obj.question === 'string'
            ? obj.question.trim()
            : typeof obj.prompt === 'string'
              ? obj.prompt.trim()
              : '';
      if (!question) continue;
      const cat = typeof obj.category === 'string' ? obj.category.trim() : '';
      items.push({
        category: cat,
        prompt: question,
      });
    }
    cachedSuggestions.value = items;
    applyCachedSuggestionsToWelcomeFirstMessage();
  } catch (e) {
    console.warn('fetch suggested questions error', e);
  }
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

const onStop = function () {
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
    void aiApi.cancelChat({ session_id: sid }).catch((e) => {
      console.warn('cancel chat failed', e);
    });
  }
};

function handleRetry(assistantMessageIndex: number) {
  if (isCurrentSessionStreaming.value) return;
  let userText = '';
  for (let i = assistantMessageIndex - 1; i >= 0; i--) {
    const item = chatList.value[i] as Record<string, any>;
    if (String(item?.role || '').toLowerCase() === 'user') {
      const content = item.content;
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
      i++;
      const start = i;
      while (i < contents.length && contents[i].type !== 'turn_start') {
        i++;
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
        i++;
      }
      chunks.push(...partitionAssistantContentSlice(contents, start, i));
    }
  }
  return chunks;
}

/** 根据事件数据推断状态：loading | success | error */
function getEventStatus(content: { type: string; data?: any; status?: string }): 'loading' | 'success' | 'error' {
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
      if (d.result != null) return d.result.success ? 'success' : 'error';
      return 'loading';
    case 'tool_result':
      return d.success ? 'success' : 'error';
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

function findLastOpenThinkingIndex(content: { type?: string; status?: string }[]) {
  for (let i = content.length - 1; i >= 0; i--) {
    const c = content[i];
    if (c?.type === 'thinking' && c.status === 'pending') return i;
  }
  return -1;
}

/** 在工具调用等节点前结束当前思考段，便于下一段 thinking 新开一块；完成后默认展开，由用户点击收起 */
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

const inputEnter = function (inputValue: string) {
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
  // 模型服务不可用时明说，而不是让消息发出去换一个后端 500
  if (!selectedModel.value && modelLoadFailed.value) {
    MessagePlugin.warning('模型服务不可用（AI 服务未运行或未配置模型），请稍后重试或联系管理员');
    return;
  }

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
  const item = chatList.value[messageIndex];
  if (!item || String(item.role || '').toLowerCase() !== 'assistant') return;
  const block = item.content[contentIndex];
  if (!block || block.type !== 'user_confirm') return;
  if (block.data?.confirm_submitted || block.data?.confirm_submitting) return;

  const confirmId = block.data?.confirm_id;
  const sid = sessionId.value;
  if (!confirmId || !sid) {
    ChatToast.error('缺少确认信息，请重新发起对话');
    return;
  }

  // 选项 value 由后端下发：allow=批准，deny=拒绝；旧事件没有 value 时按批准处理。
  const denied = selectedValues.some((v) => ['deny', 'cancel', 'reject'].includes(String(v).toLowerCase()));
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

  // 批准：把选择回灌给模型继续同一轮；拒绝：明确告知不要重试。
  const userMsg = denied
    ? `我拒绝了这次操作，请停止执行，也不要重试。${note ? `补充说明：${note}` : ''}`
    : `我选择了 ${displayText}${note ? `，补充说明：${note}` : ''}`;
  await handleData(userMsg, {
    continueSameAssistant: true,
    assistantMessageIndex: messageIndex,
  });
}

/** 向仓库分析调用方回传失败会话，优先保留流请求绑定的会话标识。 */
function notifyPreparedAnalysisFailure(streamSessionId: string, message: string) {
  emit('session-failed', { sessionId: streamSessionId || sessionId.value || '', message });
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
  /**
   * 当前视图是否就是这个流：chatList.value 每次事件都会换新数组，
   * 直接用引用比较会恒为 false（进展面板因此从未自动打开）。
   */
  const isViewingThisStream = () => {
    if (chatList.value === streamChatListRef) return true;
    if (streamSessionId && sessionId.value === streamSessionId) return true;
    return false;
  };
  let streamSessionId = typeof sessionId.value === 'string' && sessionId.value ? sessionId.value : null;
  if (streamSessionId) {
    sessionLiveChatMap.value.set(streamSessionId, streamChatListRef);
  }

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

  const sidForStream = typeof sessionId.value === 'string' && sessionId.value.trim() ? sessionId.value.trim() : '';
  const pkForStream = pendingHistoryClientKey.value?.trim() || '';
  if (!sidForStream && !pkForStream) {
    console.warn('handleData: missing session_id and pending placeholder');
    return;
  }
  let streamTrackingKey = sidForStream || pkForStream;
  addStreamingSessionKey(streamTrackingKey);
  loading.value = true;
  const controller = new AbortController();
  const streamHandle: ActiveStreamHandle = { key: streamTrackingKey, controller, reader: null };
  activeStreamHandles.add(streamHandle);
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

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
      model: selectedModel.value || '',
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
    const pageCtx = chatPageContext();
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

    loading.value = false;

    reader = response.body.getReader();
    streamHandle.reader = reader;
    const decoder = new TextDecoder();

    let buffer = '';
    let isThinkingComplete = false; // 标记思考是否已完成
    let receivedSessionId: string | null = null; // 接收到的 session_id
    let isStreamFinished = false; // 标记流是否正常结束
    // 后端每轮结束都会发 done（TerminalEvent）；EOF 却没收到 done = 网关/上游中途断开。
    let receivedTerminalEvent = false;
    /** done 的 finish_reason：stop=正常，forced_final=服务端强制收尾，timed_out=上游超时。 */
    let finishReason = '';
    /** 当前 SSE 事件类型（标准格式 event: xxx 下一行的 data 按此解析） */
    let currentEventType = '';

    readLoop: while (true) {
      if (controller.signal.aborted) {
        break readLoop;
      }
      const { done, value } = await reader.read();
      if (done) {
        isStreamFinished = true;
        // 冲刷 TextDecoder 与末尾无换行的半行，避免最后一个事件（如 done）被丢弃。
        buffer += decoder.decode();
        if (buffer && !buffer.endsWith('\n')) buffer += '\n';
      } else {
        if (controller.signal.aborted) {
          break readLoop;
        }
        buffer += decoder.decode(value, { stream: true });
      }

      // 按行分割处理 SSE：每段为 event: <类型> 下一行 data: {"content": "..."}
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (controller.signal.aborted) {
          break readLoop;
        }
        if (!line.trim()) continue;

        // 解析 event 类型（thinking=思考过程，text=正文，data=含 session_id 等元数据）
        if (line.startsWith('event:')) {
          currentEventType = line.substring(6).trim();
          continue;
        }

        if (currentEventType === 'token_usage' || currentEventType === 'metrics') continue;

        // 解析 data 行：JSON 形如 {"content": "..."}
        if (line.startsWith('data:')) {
          try {
            const jsonStr = line.substring(5).trim();
            if (jsonStr) {
              const jsonData = JSON.parse(jsonStr);

              // done = 后端终态事件（finish_reason/session_id/query_id），是"回答完整"的凭据。
              if (currentEventType === 'done') {
                receivedTerminalEvent = true;
                finishReason = String(jsonData.finish_reason || '');
              }

              // event: data 时保存后端返回的 session_id（供后续请求与取消接口使用）
              if (currentEventType === 'data' && jsonData.session_id) {
                receivedSessionId = String(jsonData.session_id);
                if (!streamSessionId) {
                  streamSessionId = receivedSessionId;
                  sessionLiveChatMap.value.set(streamSessionId, streamChatListRef);
                }
                if (
                  receivedSessionId &&
                  streamTrackingKey !== receivedSessionId &&
                  streamTrackingKey.startsWith('pending-')
                ) {
                  migrateStreamingSessionKey(streamTrackingKey, receivedSessionId);
                  streamTrackingKey = receivedSessionId;
                  streamHandle.key = receivedSessionId;
                }
                if (chatList.value === streamChatListRef) {
                  sessionId.value = receivedSessionId;
                  isNewChat.value = false;
                }
                const pk = pendingHistoryClientKey.value;
                if (pk) {
                  emit('session-bound', {
                    clientKey: pk,
                    sessionId: receivedSessionId,
                  });
                  pendingHistoryClientKey.value = null;
                }
              }

              // turn_start：新轮次边界，整轮可折叠展示
              if (currentEventType === 'turn_start') {
                sealOpenThinkingBlocks(lastItem, startTime);
                const tr = jsonData.turn;
                const prevTurns = lastItem.content.filter((x: { type?: string }) => x.type === 'turn_start').length;
                const turn = typeof tr === 'number' && !Number.isNaN(tr) ? tr : Number(tr) || prevTurns + 1;
                lastItem.content.push({
                  type: 'turn_start',
                  data: { ...jsonData, turn },
                  expanded: true,
                });
                chatList.value = [...chatList.value];
              }

              // thinking：有未闭合段则追加；否则新起一段（多轮思考互不合并）
              // 兼容两种增量字段：ai-service 端 SSE 发的是 delta，历史 parts 用的是 content。
              const thinkingChunk =
                typeof jsonData.content === 'string' ? jsonData.content : jsonData.delta;
              if (currentEventType === 'thinking' && typeof thinkingChunk === 'string') {
                const idx = findLastOpenThinkingIndex(lastItem.content);
                if (idx >= 0) {
                  const thinkingBlock = lastItem.content[idx];
                  const newText = (thinkingBlock.data?.text || '') + thinkingChunk;
                  lastItem.content[idx] = {
                    ...thinkingBlock,
                    data: { ...thinkingBlock.data, text: newText },
                  };
                } else {
                  lastItem.content.push({
                    type: 'thinking',
                    status: 'pending',
                    collapsed: true,
                    data: {
                      title: '思考中...',
                      text: thinkingChunk,
                    },
                  });
                }
                // 不在每个 token 后强制布局；Vue 会合并同一批 SSE 更新，避免长回答拖慢主线程。
                chatList.value = [...chatList.value];
              }

              // text：仅更新对话区 markdown，不写入进展面板（进展只跟工具等需要侧栏展示的事件）
              // 同上：ai-service 发 delta，这里兼容 content/delta 两种字段。
              const textDelta = typeof jsonData.content === 'string' ? jsonData.content : jsonData.delta;
              if (currentEventType === 'text' && typeof textDelta === 'string') {
                const chunk = textDelta;
                const hasAnswerContent = chunk.length > 0;
                if (hasAnswerContent && !isThinkingComplete) {
                  isThinkingComplete = true;
                  sealOpenThinkingBlocks(lastItem, startTime);
                  chatList.value = [...chatList.value];
                }
                if (chunk.length > 0) {
                  const md = ensureMarkdownBlock(lastItem);
                  md.data = (md.data || '') + chunk;
                }
                chatList.value = [...chatList.value];
              }

              // 其余 SSE：插入前闭合当前思考段，避免与后续 thinking 糊成一段
              if (currentEventType === 'retrieval') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'retrieval',
                  data: { ...jsonData },
                  expanded: false,
                });
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'tool_call') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'tool_call',
                  data: { ...jsonData },
                });
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'tool_result') {
                // 契约归一（tool_call_id||id / result||content / success||!error）
                // 收在 utils/toolResult 里，避免渲染层再猜字段。
                if (!applyToolResult(lastItem.content, jsonData)) {
                  lastItem.content.push({
                    type: 'tool_result',
                    data: { ...jsonData },
                  });
                }
                // 仅当前正在查看的会话允许打开右侧进展面板，
                // 避免切到其他会话后，后台流式事件把进展面板弹出来。
                if (openProgressDetail && !progressAutoOpened && isViewingThisStream()) {
                  progressAutoOpened = true;
                  const outcome = normalizeToolOutcome(jsonData);
                  const payload: Record<string, unknown> = {
                    success: outcome.success,
                    error: outcome.error,
                    result: outcome.result,
                  };
                  const tname = typeof jsonData.name === 'string' && jsonData.name.trim() ? jsonData.name : '工具结果';
                  openProgressDetail({
                    title: tname,
                    content: buildToolResultDetailContent(payload),
                    format: 'plaintext',
                  });
                }
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'plan') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'plan',
                  data: {
                    plan_id: jsonData.plan_id,
                    title: jsonData.title,
                    steps: Array.isArray(jsonData.steps) ? jsonData.steps.map((s: any) => ({ ...s })) : [],
                  },
                  expanded: true,
                });
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'step_start') {
                const planBlock = lastItem.content.find(
                  (c: any) => c.type === 'plan' && c.data?.plan_id === jsonData.plan_id,
                );
                if (planBlock?.data?.steps) {
                  let step = planBlock.data.steps.find((s: any) => s.id === jsonData.step_id);
                  if (!step) {
                    step = {
                      id: jsonData.step_id,
                      title: jsonData.title,
                      status: 'running',
                      description: '',
                    };
                    planBlock.data.steps.push(step);
                  } else {
                    step.status = jsonData.status || 'running';
                    step.title = jsonData.title ?? step.title;
                  }
                  chatList.value = [...chatList.value];
                }
              }
              if (currentEventType === 'step_update') {
                const planBlock = lastItem.content.find(
                  (c: any) => c.type === 'plan' && c.data?.plan_id === jsonData.plan_id,
                );
                const step = planBlock?.data?.steps?.find((s: any) => s.id === jsonData.step_id);
                if (step) {
                  step.status = jsonData.status ?? step.status;
                  step.progress = jsonData.progress;
                  step.message = jsonData.message;
                  chatList.value = [...chatList.value];
                }
              }
              if (currentEventType === 'step_done') {
                const planBlock = lastItem.content.find(
                  (c: any) => c.type === 'plan' && c.data?.plan_id === jsonData.plan_id,
                );
                const step = planBlock?.data?.steps?.find((s: any) => s.id === jsonData.step_id);
                if (step) {
                  step.status = jsonData.status || 'completed';
                  step.result = jsonData.result;
                  chatList.value = [...chatList.value];
                }
              }
              if (currentEventType === 'citation') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'citation',
                  data: { ...jsonData },
                });
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'user_confirm') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'user_confirm',
                  data: { ...jsonData },
                });
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'tool_confirm') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'tool_confirm',
                  data: { ...jsonData },
                });
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'todo_update') {
                sealOpenThinkingBlocks(lastItem, startTime);
                const existing = lastItem.content.find((c: any) => c.type === 'todo_update');
                if (existing) {
                  existing.data = { ...jsonData };
                } else {
                  lastItem.content.push({
                    type: 'todo_update',
                    data: { ...jsonData },
                  });
                }
                chatList.value = [...chatList.value];
              }
              if (currentEventType === 'error') {
                sealOpenThinkingBlocks(lastItem, startTime);
                lastItem.content.push({
                  type: 'sse_error',
                  data: { ...jsonData },
                });
                chatList.value = [...chatList.value];
              }
            }
          } catch (e) {
            console.error('JSON解析错误:', e, '原始数据:', line);
          }
          // 一个事件处理完再决定是否跟到底：文本/思考/工具卡都在长高。
          scheduleAutoFollow();
        }
      }
      if (done) break readLoop;
    }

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
    if (sealedEndThinking) {
      chatList.value = [...chatList.value];
    }

    // 流正常结束后，保存缓存和更新 session_id
    if (isStreamFinished) {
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
        chatList.value = [...chatList.value];
      }

      // 回答完成后收起 retrieval / plan 的展开区域
      lastItem.content.forEach((c: { type?: string; expanded?: boolean }) => {
        if ((c.type === 'retrieval' || c.type === 'plan') && c.expanded !== undefined) {
          c.expanded = false;
        }
      });

      // 更新 session_id
      if (receivedSessionId && chatList.value === streamChatListRef) {
        sessionId.value = receivedSessionId;
        isNewChat.value = false;
      }
      if (streamSessionId) {
        sessionLiveChatMap.value.set(streamSessionId, streamChatListRef);
        emit('session-finished', { sessionId: streamSessionId });
      }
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
    activeStreamHandles.delete(streamHandle);
    if (!isUnmounted) {
      loading.value = false;
      removeStreamingSessionKey(streamTrackingKey);
      // 收尾时思考块会折叠、表格会重排，再补一次贴底（用户上滚过则不动）。
      if (followBottom.value) scrollChatListToBottom();
    }
  }
};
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
