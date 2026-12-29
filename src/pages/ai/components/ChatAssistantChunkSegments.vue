<template>
  <template v-for="(chunk, chunkIdx) in displayChunks" :key="chunkIdx">
    <div v-if="chunk.kind === 'timeline'" class="sse-event-group">
      <div
        v-for="(row, ri) in chunk.rows"
        :key="ri"
        class="sse-event-row"
        :class="[
          `sse-event-row--${row.content.type}`,
          row.content.type === 'retrieval' || row.content.type === 'plan'
            ? 'sse-event-row--expandable'
            : false,
        ]"
      >
        <span class="sse-event-row__status">
          <loading-icon
            v-if="row.eventStatus === 'loading'"
            class="sse-event-row__status-icon sse-event-row__status-icon--loading"
          />
          <close-icon
            v-else-if="row.eventStatus === 'error'"
            class="sse-event-row__status-icon sse-event-row__status-icon--error"
          />
          <error-circle-filled-icon
            v-else-if="row.eventStatus === 'warning'"
            class="sse-event-row__status-icon sse-event-row__status-icon--warning"
          />
          <time-icon
            v-else-if="row.eventStatus === 'review'"
            class="sse-event-row__status-icon sse-event-row__status-icon--review"
          />
          <check-circle-filled-icon
            v-else
            class="sse-event-row__status-icon sse-event-row__status-icon--success"
          />
        </span>
        <div class="sse-event-row__main">
          <div
            v-if="row.content.type === 'thinking'"
            class="thinking-container thinking-container--in-timeline"
          >
            <t-chat-thinking
              :content="{
                title: row.content.data?.title,
                text: row.content.data?.text,
              }"
              :status="row.content.status"
              :collapsed="row.content.collapsed"
              animation="moving"
              @collapsed-change="
                onThinkingRowCollapsed(row.contentIndex, $event)
              "
            />
          </div>
          <div
            v-else-if="row.content.type === 'markdown'"
            class="sse-text-event-card"
          >
            <markdown-renderer :content="row.content.data" />
          </div>
          <sse-event-card
            v-else
            :type="row.content.type"
            :content="row.content"
            :message-index="messageIndex"
            :content-index="row.contentIndex"
            @toggle-expand="onSseToggleExpand"
            @user-confirm-select="emit('userConfirmSelect', $event)"
            @retry="(mi) => emit('retry', mi)"
            @open-source="(payload) => emit('openSource', payload)"
          />
        </div>
      </div>
    </div>

    <template v-else>
      <div v-if="chunk.content.type === 'thinking'" class="thinking-container">
        <t-chat-thinking
          :content="{
            title: chunk.content.data?.title,
            text: chunk.content.data?.text,
          }"
          :status="chunk.content.status"
          :collapsed="chunk.content.collapsed"
          animation="moving"
          @collapsed-change="onThinkingRowCollapsed(chunk.contentIndex, $event)"
        />
      </div>
      <div
        v-else-if="chunk.content.type === 'markdown'"
        class="sse-text-event-card"
      >
        <markdown-renderer :content="chunk.content.data" />
      </div>
      <div
        v-else-if="chunk.content.type === 'suggestion'"
        class="suggestion-list"
      >
        <div
          v-for="(sug, sugIdx) in chunk.content.data"
          :key="sugIdx"
          class="suggestion-item"
          role="button"
          tabindex="0"
          @click="emit('suggestionClick', normalizeSuggestion(sug))"
        >
          <div class="suggestion-item__body">
            <span
              v-if="suggestionCategory(sug)"
              class="suggestion-item__category"
              >{{ suggestionCategory(sug) }}</span
            >
            <span
              :class="[
                'suggestion-item__question',
                !suggestionCategory(sug) && 'suggestion-item__question--solo',
              ]"
              >{{ suggestionPrompt(sug) }}</span
            >
          </div>
        </div>
      </div>
      <div
        v-else-if="chunk.content.type === 'attachment'"
        class="chat-attachment-list"
      >
        <template v-for="(file, fileIdx) in chunk.content.data" :key="fileIdx">
          <div
            v-if="file.fileType === 'image'"
            class="chat-attachment-item chat-attachment-item--image"
          >
            <a
              v-if="file.url"
              :href="file.url"
              target="_blank"
              rel="noopener noreferrer"
              class="chat-attachment-link"
            >
              <img
                :src="file.url"
                :alt="file.name"
                class="chat-attachment-img"
              />
            </a>
            <span class="chat-attachment-name">{{ file.name }}</span>
          </div>
          <a
            v-else
            :href="file.url"
            target="_blank"
            rel="noopener noreferrer"
            class="chat-attachment-item chat-attachment-item--file"
          >
            <span class="chat-attachment-name">{{ file.name }}</span>
            <span class="chat-attachment-size">{{
              formatFileSize(file.size)
            }}</span>
          </a>
        </template>
      </div>
      <markdown-renderer v-else :content="fallbackContent(chunk.content.data)" />
    </template>
  </template>
</template>

<script setup lang="ts">
import {
  CheckCircleFilledIcon,
  ErrorCircleFilledIcon,
  TimeIcon,
  CloseIcon,
  LoadingIcon,
} from 'tdesign-icons-vue-next';
import { computed } from 'vue';
import MarkdownRenderer from '@/pages/ai/components/MarkdownRenderer.vue';
import TChatThinking from '@/pages/ai/components/AiThinking.vue';
import SseEventCard from '@/pages/ai/components/SseEventCard.vue';

type TimelineOrSingleChunk =
  | {
      kind: 'timeline';
      rows: Array<{ content: any; contentIndex: number }>;
    }
  | { kind: 'single'; content: any; contentIndex: number };

const props = defineProps<{
  chunks: TimelineOrSingleChunk[];
  messageIndex: number;
  messageRole: string;
  getEventStatus: (content: {
    type: string;
    data?: any;
    status?: string;
  }) => 'loading' | 'success' | 'error' | 'warning' | 'review';
  formatFileSize: (bytes: number) => string;
}>();

// 诊断工具可能携带较长的报告，每行只解析一次状态。
const displayChunks = computed(() => props.chunks.map((chunk) => {
  if (chunk.kind !== 'timeline') return chunk;
  return {
    ...chunk,
    rows: chunk.rows.map(row => ({ ...row, eventStatus: props.getEventStatus(row.content) })),
  };
}));

const emit = defineEmits<{
  thinkingCollapsed: [e: unknown, contentIndex: number];
  toggleSseExpand: [messageIndex: number, contentIndex: number];
  suggestionClick: [sug: { category: string; prompt: string }];
  retry: [messageIndex: number];
  openSource: [payload: { doc: string; index: number; title?: string; content?: string }];
  userConfirmSelect: [
    payload: {
      messageIndex: number;
      contentIndex: number;
      selectedValues: string[];
      displayText: string;
      inputText?: string;
    },
  ];
}>();

/** 兼容历史消息里仍带 title 的项 */
function suggestionCategory(sug: Record<string, unknown>): string {
  const c = sug?.category;
  return typeof c === 'string' ? c.trim() : '';
}

/** fallbackContent：读取当前消息可展示的回退内容。 */
function fallbackContent(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  try {
    return `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``;
  } catch {
    return String(value);
  }
}

/** suggestionPrompt：把推荐问题的多种响应形态归一为可填入的提示词。 */
function suggestionPrompt(sug: Record<string, unknown> | string): string {
  // 三种形态都认：纯字符串、{prompt}、{question}（接口实际返回哪种由后端配置决定）。
  if (typeof sug === 'string') return sug.trim();
  const p = sug?.prompt;
  if (typeof p === 'string' && p.trim()) return p.trim();
  const q = (sug as { question?: unknown } | undefined)?.question;
  if (typeof q === 'string' && q.trim()) return q.trim();
  const t = sug?.title;
  return typeof t === 'string' ? t.trim() : '';
}

function normalizeSuggestion(sug: Record<string, unknown>) {
  // 2026Q2 重构后 suggested-questions 接口只返回 question/category，
  // 历史 `target_agent` 字段不再处理。
  return {
    category: suggestionCategory(sug),
    prompt: suggestionPrompt(sug),
  };
}

function onThinkingRowCollapsed(contentIndex: number, e: unknown) {
  emit('thinkingCollapsed', e, contentIndex);
}

function onSseToggleExpand(mi: number, ci: number) {
  emit('toggleSseExpand', mi, ci);
}
</script>

<style lang="less" scoped>
@import '../style/common.less';

.sse-event-group {
  margin-top: 10px;
  position: relative;
  padding-left: 28px;
}

.sse-event-group::before {
  content: '';
  position: absolute;
  left: 12px;
  top: 0;
  bottom: 0;
  width: 0;
  border-left: 2px dashed var(--td-border-level-1-color);
  pointer-events: none;
  z-index: 0;
}

.sse-event-row {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 10px;

  &:last-child {
    margin-bottom: 0;
  }
}

.sse-event-row__status {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  margin-left: -28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--td-bg-color-container);
  box-shadow: none;
}

.sse-event-row__status-icon {
  width: 20px;
  height: 20px;
  filter: none;
}

.sse-event-row__status-icon--loading {
  color: var(--td-brand-color);
  animation: sse-loading-spin 0.8s linear infinite;
}

.sse-event-row__status-icon--error {
  color: var(--td-error-color);
}

.sse-event-row__status-icon--warning {
  color: var(--td-warning-color);
}

.sse-event-row__status-icon--review {
  color: var(--td-brand-color);
}

.sse-event-row__status-icon--success {
  color: var(--td-success-color);
}

.sse-event-row__main {
  flex: 1;
  min-width: 0;
}

.sse-text-event-card {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 10px 12px;
  background: var(--td-bg-color-container);
  border-radius: 8px;
  border: 1px solid var(--td-border-level-1-color);
  font-size: 14px;
}

.thinking-container--in-timeline {
  width: 100%;
  min-width: 0;
  margin: 0;
}

.suggestion-list {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
}

.suggestion-item {
  display: block;
  width: fit-content;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px 12px;
  background-color: var(--chat-suggestion-card-bg);
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.2s ease;
}

.suggestion-item:hover {
  background-color: var(--chat-suggestion-card-hover-bg);
}

.suggestion-item:active {
  background-color: var(--chat-suggestion-card-active-bg);
  transition-duration: 0.08s;
}

.suggestion-item:focus-visible {
  outline: 2px solid var(--td-brand-color-6);
  outline-offset: 2px;
}

.suggestion-item__body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 0;
}

.suggestion-item__category {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--chat-suggestion-category-color);
}

.suggestion-item__question {
  font-size: 12px;
  line-height: 1.4;
  color: var(--chat-suggestion-question-color);
}

.suggestion-item__question--solo {
  font-size: 13px;
  color: var(--chat-suggestion-category-color);
}

@keyframes sse-loading-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.chat-attachment-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
}

.chat-attachment-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background-color: var(--chat-history-bg);
  border-radius: 6px;
  color: var(--td-text-color-primary);
  font-size: 14px;
  text-decoration: none;

  &:hover {
    background-color: var(--td-bg-color-container);
  }
}

.chat-attachment-item--image {
  flex-direction: column;
  align-items: flex-start;
  padding: 0;
  background: none;
}

.chat-attachment-link {
  display: block;
  border-radius: 6px;
  overflow: hidden;
  background-color: var(--chat-history-bg);
}

.chat-attachment-img {
  max-width: 280px;
  max-height: 200px;
  display: block;
  object-fit: contain;
  vertical-align: top;
}

.chat-attachment-name {
  margin-top: 4px;
  word-break: break-all;
}

.chat-attachment-item--file .chat-attachment-name {
  margin-top: 0;
}

.chat-attachment-size {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
</style>
