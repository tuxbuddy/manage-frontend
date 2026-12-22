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
        v-for="session in orderedSessions"
        :key="session.session_id"
        class="history-item"
        :class="{ active: currentSession === session.session_id }"
        @click="selectSession(session)"
      >
        <div class="session-content">
          <!-- 就地重命名：回车/失焦提交，空标题取消 -->
          <t-input
            v-if="renamingId === session.session_id"
            v-model="renameValue"
            size="small"
            autofocus
            @enter="commitRename"
            @blur="commitRename"
          />
          <!-- 标题取后端 title（首问生成）；存量会话回退到 summary 的首行 -->
          <HistorySessionTitle v-else :text="sessionDisplayTitle(session)" />
        </div>
        <div class="session-actions">
          <t-tooltip :content="isPinned(session.session_id, session) ? '取消置顶' : '置顶'">
            <t-button variant="text" size="small" @click.stop="togglePin(session.session_id)">
              <star-filled-icon v-if="isPinned(session.session_id, session)" />
              <star-icon v-else />
            </t-button>
          </t-tooltip>
          <t-tooltip content="重命名">
            <t-button variant="text" size="small" @click.stop="startRename(session)">
              <edit-icon />
            </t-button>
          </t-tooltip>
          <t-tooltip content="导出 Markdown">
            <t-button variant="text" size="small" @click.stop="exportSession(session)">
              <download-icon />
            </t-button>
          </t-tooltip>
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
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';

import { DeleteIcon, DownloadIcon, EditIcon, StarFilledIcon, StarIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import HistorySessionTitle from '@/pages/ai/components/HistorySessionTitle.vue';
import aiApi from '@/service/ai';
import { sessionDisplayTitle } from '@/pages/ai/utils/sessionTitle';

/** 缓存历史会话的展示信息和本地交互状态。 */
interface Session {
  session_id: string;
  title?: string;
  summary?: string;
  pinned?: boolean;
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

/** 按当前搜索条件重新读取第一页会话。 */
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
      syncPinnedFromServer(list);
      hasMore.value = false;
    } else {
      const data = await aiApi.getSessionsList({
        page: 1,
        limit: PAGE_LIMIT,
      });
      list = parseSessionsPayload(data);
      if (seq !== fetchSeq) return;
      sessions.value = list;
      syncPinnedFromServer(list);
      hasMore.value = list.length >= PAGE_LIMIT;
    }
  } catch (e) {
    if (seq === fetchSeq) {
      sessions.value = [];
      hasMore.value = false;
      // 失败与「暂无会话」视觉相同会误导用户以为没有历史——补一条可见提示
      MessagePlugin.warning('会话列表加载失败（AI 服务可能未运行），请稍后重试');
    }
    console.error(e);
  } finally {
    if (seq === fetchSeq) {
      loading.value = false;
      emit('changeLoading', false);
    }
  }
};

/** 滚动到列表末端时追加会话，避免重复加载同一页。 */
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
        syncPinnedFromServer(sessions.value);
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

/** 搜索条件变化或组件销毁时取消尚未发出的延迟查询。 */
function clearKeywordDebounce() {
  if (keywordDebounceTimer) {
    clearTimeout(keywordDebounceTimer);
    keywordDebounceTimer = null;
  }
}

watch(
  () => props.keyword,
  () => {
    clearKeywordDebounce();
    keywordDebounceTimer = setTimeout(() => {
      keywordDebounceTimer = null;
      void getSessionList();
    }, KEYWORD_DEBOUNCE_MS);
  },
);

// 组件卸载后撤销未触发的搜索防抖，避免销毁后仍补发一次列表请求。
onBeforeUnmount(() => {
  clearKeywordDebounce();
});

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
    { session_id: clientKey, title: '新会话' },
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
      { session_id: realId, title: '新会话' },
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

/** 仅替换编号匹配的历史标题，避免切换对话时改错条目。 */
function updateSessionTitle(sessionId: string, title: string) {
  const idx = sessions.value.findIndex((s) => s.session_id === sessionId);
  if (idx === -1) return;
  const next = [...sessions.value];
  next[idx] = { ...next[idx], title };
  sessions.value = next;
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
  updateSessionTitle,
  updateSessionSummary,
  getCurrentSessionId,
});
// ---------- 置顶 / 重命名 / 导出 ----------

const PINNED_KEY = 'AI_PINNED_SESSIONS';
const pinnedIds = ref<string[]>(readPinned());

/** 恢复本地置顶列表，缓存不可读时按空列表处理。 */
function readPinned(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PINNED_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    return [];
  }
}

/** 更新置顶顺序并尝试在浏览器保存。 */
function writePinned(next: string[]) {
  pinnedIds.value = next;
  try {
    localStorage.setItem(PINNED_KEY, JSON.stringify(next));
  } catch {
    // 无 storage（隐私模式/单测）：置顶仅本次会话生效。
  }
}

/** 已置顶 = 本地标记或服务端 pinned（服务端为准，本地只是老后端/离线降级）。 */
function isPinned(id: string, session?: Session): boolean {
  if (session?.pinned) return true;
  return pinnedIds.value.includes(id);
}

/** 用服务端返回的 pinned 覆盖本地缓存：换设备/换浏览器也能看到同样的置顶。 */
function syncPinnedFromServer(list: Session[]) {
  if (!list.some((s) => Object.prototype.hasOwnProperty.call(s, 'pinned'))) return;
  writePinned(list.filter((s) => s.pinned).map((s) => s.session_id));
}

/**
 * 切换置顶：本地先变（按钮立刻响应），服务端失败再回滚并提示。
 * 老后端没有 /sessions/pin 时静默保留本地状态，不打断操作。
 */
async function togglePin(id: string) {
  const nextPinned = !isPinned(id);
  const before = [...pinnedIds.value];
  writePinned(nextPinned ? [id, ...before.filter((x) => x !== id)] : before.filter((x) => x !== id));
  const target = sessions.value.find((s) => s.session_id === id);
  if (target) target.pinned = nextPinned;
  try {
    await aiApi.pinSession({ session_id: id, pinned: nextPinned });
  } catch {
    writePinned(before);
    if (target) target.pinned = !nextPinned;
    MessagePlugin.warning('置顶状态未能保存，请稍后重试');
  }
}

/** 置顶在前，其余保持接口顺序（updated_at DESC）。 */
const orderedSessions = computed(() => {
  const pinned = new Set(pinnedIds.value);
  sessions.value.forEach((s) => {
    if (s.pinned) pinned.add(s.session_id);
  });
  return [...sessions.value].sort(
    (a, b) => Number(pinned.has(b.session_id)) - Number(pinned.has(a.session_id)),
  );
});

const renamingId = ref('');
const renameValue = ref('');

/** 以当前会话标题初始化重命名输入框。 */
function startRename(session: Session) {
  renamingId.value = session.session_id;
  renameValue.value = sessionDisplayTitle(session);
  nextTick(() => {
    const input = document.querySelector<HTMLInputElement>('.history-item .t-input__inner');
    input?.focus();
    input?.select();
  });
}

/** 提交当前编辑的标题并同步历史列表。 */
async function commitRename() {
  const id = renamingId.value;
  const title = renameValue.value.trim();
  renamingId.value = '';
  if (!id || !title) return;
  try {
    await aiApi.renameSession({ session_id: id, title });
    updateSessionTitle(id, title);
    MessagePlugin.success('已重命名');
  } catch (error) {
    MessagePlugin.error(error instanceof Error ? error.message : '重命名失败');
  }
}

/** 将会话响应中的消息整理为可导出的 Markdown 文档。 */
function markdownFromMessages(sessionId: string, payload: unknown): string {
  const data = (payload || {}) as Record<string, unknown>;
  const list = Array.isArray(data.messages) ? data.messages : [];
  const lines = [`# 会话 ${sessionId}`, '', `> 导出时间 ${new Date().toLocaleString()}`, ''];
  for (const raw of list as Array<Record<string, unknown>>) {
    const role = String(raw.role || '');
    const content = typeof raw.content === 'string' ? raw.content.trim() : '';
    if (!content) continue;
    const label = role === 'user' ? '用户' : role === 'assistant' ? '助手' : role === 'tool' ? '工具结果' : role;
    lines.push(`## ${label}`, '', content, '');
  }
  return lines.join('\n');
}

/** 按会话编号获取完整记录并下载本地副本。 */
async function exportSession(session: Session) {
  try {
    const payload = await aiApi.getSession(session.session_id);
    const markdown = markdownFromMessages(session.session_id, payload);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${sessionDisplayTitle(session)}.md`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    MessagePlugin.error(error instanceof Error ? error.message : '导出失败');
  }
}

/** 将选中的对话及列表摘要传递给聊天窗口。 */
const selectSession = (session: Session) => {
  currentSession.value = session.session_id;
  emit('select', session.session_id, session.title ?? '', session.summary ?? '');
};
/** 处理历史会话删除和列表更新。 */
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
