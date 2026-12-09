<template>
  <!--
    侧栏仅展示会话列表与摘要；点开会话后由父组件 aiApi.getSession → Chat.loadSession 拉详情。
    详情消息体为新结构 history[].parts[]（按 type 渲染，与 SSE 对话一致），解析在 Chat.vue。
  -->
  <!-- 侧栏宽度、搜索框圆角：见 style/index.css 变量与 common.less .history-sidebar-wrap / .history-search-wrap -->
  <div class="history-sidebar">
    <t-loading
      v-if="loading"
      size="small"
      :inheritColor="true"
      class="history-loading"
    ></t-loading>
    <div ref="listRef" class="history-list" @scroll.passive="onListScroll">
      <div
        v-for="session in sessions"
        :key="session.session_id"
        class="history-item"
        :class="{ active: currentSession === session.session_id }"
        @click="selectSession(session)"
      >
        <div class="session-content">
          <!-- v-if 放在包裹层，避免 t-tooltip 与 v-if 同节点触发 slot 警告 -->
          <HistorySessionTitle v-if="session.summary" :text="session.summary" />
          <div v-else class="session-title">新对话</div>
        </div>
        <div class="session-actions">
          <t-popconfirm
            theme="warning"
            content="确认删除此对话？"
            :popup-props="{ placement: 'right' }"
            @confirm="deleteSession(session.session_id)"
          >
            <t-button variant="text" size="small" @click.stop>
              <delete-icon />
            </t-button>
          </t-popconfirm>
        </div>
      </div>
      <div v-if="loadingMore" class="history-load-more">
        <t-loading size="small" :inheritColor="true" />
        <span class="history-load-more__text">加载中…</span>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';

import { DeleteIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import HistorySessionTitle from '@/pages/ai/components/HistorySessionTitle.vue';
import aiApi from '@/service/ai';

interface Session {
  session_id: string;
  summary?: string;
}

const props = withDefaults(defineProps<{ keyword?: string }>(), {
  keyword: '',
});

const PAGE_LIMIT = 50;

const loading = ref(false);
const loadingMore = ref(false);
const sessions = ref<Session[]>([]);
const currentSession = ref('');
const page = ref(1);
/** 是否可能还有下一页（本页满 limit 条则继续尝试加载） */
const hasMore = ref(true);
const listRef = ref<HTMLElement | null>(null);
const emit = defineEmits(['changeLoading', 'new-chat', 'select', 'delete']);

/** 从接口 JSON 中解析 sessions 数组（兼容 { sessions } 与 { code, data: { sessions } }） */
function parseSessionsPayload(data: unknown): Session[] {
  if (!data || typeof data !== 'object') return [];
  const d = data as Record<string, unknown>;
  if (d.code === 0 && d.data && typeof d.data === 'object') {
    const inner = d.data as Record<string, unknown>;
    const list = inner.sessions;
    return Array.isArray(list) ? (list as Session[]) : [];
  }
  const list = d.sessions;
  return Array.isArray(list) ? (list as Session[]) : [];
}

/** 请求序号，避免防抖/快速输入时旧请求覆盖新结果 */
let fetchSeq = 0;

function trimmedKeyword(): string {
  return (props.keyword || '').trim();
}

/** 是否处于接口搜索模式（有 keyword 时走 /sessions/search，无分页加载更多） */
function isSearchMode(): boolean {
  return trimmedKeyword().length > 0;
}

const getSessionList = async () => {
  const seq = ++fetchSeq;
  loading.value = true;
  page.value = 1;
  hasMore.value = true;
  emit('changeLoading', true);
  try {
    const kw = trimmedKeyword();
    let list: Session[];
    if (kw) {
      const data = await aiApi.searchSessions({
        keyword: kw,
        limit: PAGE_LIMIT,
      });
      list = parseSessionsPayload(data);
      if (seq !== fetchSeq) return;
      sessions.value = list;
      hasMore.value = false;
    } else {
      const data = await aiApi.getSessionsList({
        page: 1,
        limit: PAGE_LIMIT,
      });
      list = parseSessionsPayload(data);
      if (seq !== fetchSeq) return;
      sessions.value = list;
      hasMore.value = list.length >= PAGE_LIMIT;
    }
  } catch (e) {
    if (seq === fetchSeq) {
      sessions.value = [];
      hasMore.value = false;
    }
    console.error(e);
  } finally {
    if (seq === fetchSeq) {
      loading.value = false;
      emit('changeLoading', false);
    }
  }
};

const loadMoreSessions = async () => {
  if (isSearchMode()) return;
  if (!hasMore.value || loadingMore.value || loading.value) return;
  const nextPage = page.value + 1;
  loadingMore.value = true;
  try {
    const data = await aiApi.getSessionsList({
      page: nextPage,
      limit: PAGE_LIMIT,
    });
    const list = parseSessionsPayload(data);
    if (list.length === 0) {
      hasMore.value = false;
    } else {
      const seen = new Set(sessions.value.map((s) => s.session_id));
      const merged = list.filter((s) => !seen.has(s.session_id));
      if (merged.length === 0) {
        hasMore.value = false;
      } else {
        sessions.value = [...sessions.value, ...merged];
        page.value = nextPage;
        if (list.length < PAGE_LIMIT) {
          hasMore.value = false;
        }
      }
    }
  } catch (e) {
    console.error(e);
  } finally {
    loadingMore.value = false;
  }
};

/** 距底部阈值（px）内触发加载更多 */
const SCROLL_LOAD_THRESHOLD = 48;

function onListScroll() {
  const el = listRef.value;
  if (!el || !hasMore.value || loadingMore.value || loading.value) return;
  const { scrollTop, clientHeight, scrollHeight } = el;
  if (scrollTop + clientHeight >= scrollHeight - SCROLL_LOAD_THRESHOLD) {
    void loadMoreSessions();
  }
}

const KEYWORD_DEBOUNCE_MS = 300;
let keywordDebounceTimer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.keyword,
  () => {
    if (keywordDebounceTimer) clearTimeout(keywordDebounceTimer);
    keywordDebounceTimer = setTimeout(() => {
      keywordDebounceTimer = null;
      void getSessionList();
    }, KEYWORD_DEBOUNCE_MS);
  },
);

onMounted(() => {
  void getSessionList();
});

const clearSelection = () => {
  currentSession.value = '';
};

const hasSelectedSession = () => {
  return currentSession.value !== '';
};

/** 新会话占位（与 Chat 内 pending-* 一致）：置顶、选中、summary 为「新会话」 */
function addPlaceholderSession(clientKey: string) {
  if (sessions.value.some((s) => s.session_id === clientKey)) return;
  sessions.value = [
    { session_id: clientKey, summary: '新会话' },
    ...sessions.value,
  ];
  currentSession.value = clientKey;
}

/** 占位 id 替换为后端返回的真实 session_id */
function bindPlaceholderToRealId(clientKey: string, realId: string) {
  sessions.value = sessions.value.filter((s) => s.session_id !== realId);
  const idx = sessions.value.findIndex((s) => s.session_id === clientKey);
  if (idx === -1) {
    sessions.value = [
      { session_id: realId, summary: '新会话' },
      ...sessions.value,
    ];
  } else {
    const next = [...sessions.value];
    next[idx] = { ...next[idx], session_id: realId };
    sessions.value = next;
  }
  if (currentSession.value === clientKey) {
    currentSession.value = realId;
  }
}

function updateSessionSummary(sessionId: string, summary: string) {
  const idx = sessions.value.findIndex((s) => s.session_id === sessionId);
  if (idx === -1) return;
  const next = [...sessions.value];
  next[idx] = { ...next[idx], summary };
  sessions.value = next;
}

function getCurrentSessionId() {
  return currentSession.value;
}

defineExpose({
  clearSelection,
  hasSelectedSession,
  getSessionList,
  addPlaceholderSession,
  bindPlaceholderToRealId,
  updateSessionSummary,
  getCurrentSessionId,
});
const selectSession = (session: Session) => {
  currentSession.value = session.session_id;
  emit('select', session.session_id, session.summary ?? '');
};
const deleteSession = async (id: string) => {
  if (id.startsWith('pending-')) {
    sessions.value = sessions.value.filter((s) => s.session_id !== id);
    if (currentSession.value === id) {
      currentSession.value = '';
      emit('new-chat');
    }
    return;
  }
  try {
    await aiApi.deleteSession(id);
    sessions.value = sessions.value.filter((s) => s.session_id !== id);
    currentSession.value = '';
    emit('new-chat');
  } catch (e) {
    console.error(e);
    // 删除失败必须给反馈：此前静默吞掉，用户点确定后列表毫无变化。
    MessagePlugin.error(e instanceof Error ? e.message : '删除对话失败');
  }
};
</script>
<style scoped>
.history-sidebar {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.history-loading {
  margin-top: 8px;
  text-align: center;
}

.history-list {
  flex: 1;
  overflow-y: auto;
  margin-top: 8px;
}

.history-item {
  position: relative;
  display: flex;
  align-items: center;
  padding: 8px 6px;
  cursor: pointer;
  margin: 0 8px;
  border-radius: var(--td-radius-medium);
}

.history-item:hover {
  background: var(--chat-history-item-hover);
}

.history-item.active {
  background: var(--chat-history-item-active);
}

.session-content {
  flex: 1;
  overflow: hidden;
  padding: 0px 4px;
  display: flex;
  align-items: center;
}

.history-item:hover .session-content {
  padding-right: 28px;
}

.session-title {
  font-size: 12px;
  color: var(--chat-history-text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.session-actions {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.history-item:hover .session-actions {
  opacity: 1;
  pointer-events: auto;
}

.history-load-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 8px;
  color: var(--chat-history-text-secondary, var(--td-text-color-secondary));
  font-size: 12px;
}

.history-load-more--hint {
  opacity: 0.75;
}

.history-load-more__text {
  font-size: 12px;
}
</style>
