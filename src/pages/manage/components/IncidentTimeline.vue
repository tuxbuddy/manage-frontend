<template>
  <div ref="panel" class="trail" data-testid="incident-timeline" tabindex="-1">
    <div v-if="current && parent" class="related" data-testid="related-history" role="region" aria-label="关联故障记录">
      <div class="context">
        <span>关联记录 · 只读</span>
        <span>{{ route }}</span>
      </div>
      <strong :title="current.title">故障 #{{ current.id }} · {{ current.title }}</strong>
      <div class="actions">
        <el-button v-if="pages.length > 2" link type="primary" :disabled="loading" @click="goBack">
          返回故障 #{{ parent.id }}
        </el-button>
        <el-button link type="primary" @click="closeRelated">收起记录</el-button>
      </div>
    </div>
    <article v-for="entry in current?.events" :key="entry.id">
      <div class="head">
        <span>{{ formatTime(entry.created_at) }}</span>
        <strong>{{ dutyVerbs[entry.action] || entry.action }}</strong>
        <span>{{ entry.actor_id ? (entry.actor_name || '#' + entry.actor_id) : '系统' }}</span>
        <span v-if="entry.group_name">{{ entry.group_name }} {{ entry.owner_name }}</span>
        <span v-if="entry.alert_id">告警 #{{ entry.alert_id }}</span>
        <template v-if="entry.related_id">
          <span v-if="visited.has(entry.related_id)">已访问故障 #{{ entry.related_id }}</span>
          <el-button v-else link type="primary" :disabled="loading" :data-linked-event="entry.id"
            @click="follow(entry.related_id, entry.id)">
            故障 #{{ entry.related_id }} 的记录
          </el-button>
        </template>
      </div>
      <p v-if="entry.note">{{ noteText(entry) }}</p>
    </article>
    <el-button v-if="current?.more" link type="primary" :loading="loading" @click="older">加载更早记录</el-button>
  </div>
</template>
<script lang="ts" setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { dutyApi, type IncidentDetail, type IncidentEvent } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { notifyError } from '@/manage/notify';
import { dutyVerbs, readAccessDenied } from '../utils/incident';

interface Page {
  id: number;
  title: string;
  events: IncidentEvent[];
  more: boolean;
  expanded: boolean;
  via?: number;
}

const props = defineProps<{ detail: IncidentDetail }>();
const emit = defineEmits<{ (event: 'access-denied'): void }>();
const panel = ref<HTMLElement>();
const pages = ref<Page[]>([]);
const current = computed(() => pages.value[pages.value.length - 1]);
const parent = computed(() => pages.value[pages.value.length - 2]);
const visited = computed(() => new Set(pages.value.map(p => p.id)));
const route = computed(() => {
  const ids = pages.value.map(p => `#${p.id}`);
  return (ids.length > 4 ? [ids[0], '…', ...ids.slice(-2)] : ids).join(' → ');
});
const loading = ref(false);
let request = 0;
let scope = 0;

function noteText(entry: IncidentEvent) {
  if (entry.action === 'resolved' && entry.actor_id === 0) {
    if (entry.note === 'observed') return '已观测到连续正常样本';
    if (entry.note === 'upstream') return '上游已报告恢复';
  }
  return entry.note;
}

function validPage(data: IncidentDetail, project: number, id: number, before = Infinity) {
  return data.incident?.id === id && data.incident.project_id === project && Array.isArray(data.events)
    && (!data.more || data.events.length > 0) && data.events.every((e, i, rows) =>
    !!e && Number.isSafeInteger(e.id) && e.id > 0 && e.id < (i ? rows[i - 1].id : before)
      && (e.project_id === undefined || e.project_id === project)
      && (e.incident_id === undefined || e.incident_id === id)
      && (e.related_id === undefined || (Number.isSafeInteger(e.related_id) && e.related_id > 0)));
}

// Retain older immutable rows only when the refreshed first page meets a known ID.
function refreshed(data: IncidentDetail, saved?: Page) {
  const { id, title } = data.incident;
  const head = data.events;
  const edge = head[head.length - 1]?.id;
  if (data.more && saved && edge) {
    const index = saved.events.findIndex(row => row.id === edge);
    if (index >= 0 && (saved.expanded || loading.value)) {
      saved.title = title;
      saved.events = [...head, ...saved.events.slice(index + 1)];
      return saved;
    }
  }
  return { id, title, events: head, more: data.more, expanded: false, via: saved?.via };
}

function reset() {
  scope += 1;
  request += 1;
  loading.value = false;
  pages.value = [];
}
function focusTimeline(eventId?: number) {
  nextTick(() => {
    const link = eventId && panel.value?.querySelector<HTMLElement>(`[data-linked-event="${eventId}"]`);
    const element = link || panel.value;
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: link ? 'center' : 'start' });
  });
}
function closeRelated() {
  request += 1;
  loading.value = false;
  const via = pages.value[1]?.via;
  pages.value.splice(1);
  focusTimeline(via);
}

watch(() => props.detail, (data, previous) => {
  const { project_id: project, id } = data.incident;
  if (previous?.incident.project_id !== project || previous.incident.id !== id) reset();
  if (!validPage(data, project, id)) {
    reset();
    notifyError(new Error('记录范围或顺序不一致'), '读取时间线失败');
    return;
  }
  const root = refreshed(data, pages.value[0]);
  pages.value[0] = root;
  const linked = pages.value[1];
  if (linked && !root.events.some(e => e.id === linked.via && e.related_id === linked.id)) {
    request += 1;
    loading.value = false;
    pages.value.splice(1);
  }
}, { immediate: true });

async function read(id: number, cursor?: number) {
  request += 1;
  const token = request;
  const activeScope = scope;
  loading.value = true;
  const project = props.detail.incident.project_id;
  try {
    const data = cursor ? await dutyApi.detail(project, id, undefined, cursor) : await dutyApi.detail(project, id);
    if (request !== token) return;
    if (!validPage(data, project, id, cursor)) throw new Error('记录范围或顺序不一致');
    return data;
  } catch (err) {
    // Closing a related view cancels navigation, but a denial still applies to
    // every view of this incident. Never clear a different project's details.
    if (activeScope !== scope) return;
    if (readAccessDenied(err)) {
      reset();
      emit('access-denied');
    } else if (request === token) notifyError(err, cursor ? '读取时间线失败' : '关联记录无法读取');
  } finally {
    if (request === token) loading.value = false;
  }
}

async function older() {
  const page = current.value;
  if (loading.value || !page?.more || !page.events.length) return;
  const cursor = page.events[page.events.length - 1].id;
  const data = await read(page.id, cursor);
  if (!data || current.value !== page) return;
  page.expanded = true;
  page.events = [...page.events, ...data.events];
  page.more = data.more;
}

async function follow(id: number, via: number) {
  const source = current.value;
  const linked = (e: IncidentEvent) => e.id === via && e.related_id === id;
  if (loading.value || visited.value.has(id) || !source?.events.some(linked)) return;
  const data = await read(id);
  if (!data || current.value?.id !== source.id || !current.value.events.some(linked)) return;
  pages.value.push({ ...refreshed(data), via });
  focusTimeline();
}

// Going back is another project-scoped read, including when a page was expanded.
async function goBack() {
  const prior = parent.value;
  if (loading.value || !prior || pages.value.length < 3) return;
  const data = await read(prior.id);
  if (!data || parent.value !== prior) return;
  const { via } = current.value;
  pages.value.splice(-2, 2, refreshed(data, prior));
  focusTimeline(via);
}

onUnmounted(reset);
</script>

<style scoped lang="less">
.trail { scroll-margin-top: 12px; outline-offset: 3px; }
article { padding: 10px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.head { color: var(--el-text-color-secondary); display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; }
.head strong { font-size: 13px; color: var(--el-text-color-primary); }
p { margin: 4px 0; white-space: pre-line; overflow-wrap: anywhere; }

.related {
  position: sticky;
  top: calc(0px - var(--el-drawer-padding-primary, 0px));
  z-index: 1;
  padding: 10px 12px;
  border-left: 3px solid var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  overflow-wrap: anywhere;
  font-size: 13px;
}
.related strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.context, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.context { margin-bottom: 5px; font-size: 12px; color: var(--el-text-color-regular); }
.actions { margin-top: 6px; }
.actions :deep(.el-button) { margin: 0; min-height: 32px; white-space: normal; }
@media (max-height: 480px) {
  .related { position: static; }
}
</style>
