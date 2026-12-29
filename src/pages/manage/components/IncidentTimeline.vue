<template>
  <div class="trail" data-testid="incident-timeline">
    <article v-for="entry in events" :key="entry.id">
      <div class="head">
        <span>{{ formatTime(entry.created_at) }}</span>
        <strong>{{ dutyVerbs[entry.action] || entry.action }}</strong>
        <span>{{ entry.actor_id ? (entry.actor_name || '#' + entry.actor_id) : '系统' }}</span>
        <span v-if="entry.group_name">{{ entry.group_name }} {{ entry.owner_name }}</span>
        <span v-if="entry.alert_id">告警 #{{ entry.alert_id }}</span>
        <el-button v-if="entry.related_id && !readonly" link type="primary" @click="previous(entry.related_id)">
          故障 #{{ entry.related_id }} 的记录
        </el-button>
      </div>
      <p v-if="entry.note">{{ entry.note }}</p>
    </article>
    <el-button v-if="more" link type="primary" :loading="loading" @click="older">加载更早记录</el-button>
    <div v-if="prior" class="previous">
      <div class="head">
        <strong>故障 #{{ prior.incident.id }} · {{ prior.incident.title }}</strong>
        <el-button link type="primary" @click="closeRelated">收起记录</el-button>
      </div>
      <incident-timeline :detail="prior" readonly @access-denied="loseAccess"/>
    </div>
  </div>
</template>
<script lang="ts" setup>
import { watch, ref, onUnmounted } from 'vue';
import { dutyApi, type IncidentDetail, type IncidentEvent } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { notifyError } from '@/manage/notify';
import { dutyVerbs, readAccessDenied } from '../utils/incident';

const props = defineProps<{ detail: IncidentDetail; readonly?: boolean }>();
const emit = defineEmits<{ (event: 'access-denied'): void }>();
const events = ref<IncidentEvent[]>([]);
const loading = ref(false);
const more = ref(false);
const prior = ref<IncidentDetail>();
let seq = 0;
let related = 0;
let expandedOlder = false;
function closeRelated() {
  related += 1;
  prior.value = undefined;
}
function loseAccess() {
  seq += 1;
  closeRelated();
  loading.value = false;
  expandedOlder = false;
  more.value = false;
  events.value = [];
  emit('access-denied');
}

watch(() => props.detail, (data, previous) => {
  const head = data.events || [];
  const same = previous?.incident.project_id === data.incident.project_id && previous.incident.id === data.incident.id;
  // The API orders immutable events by descending ID. IDs are not contiguous.
  // Keep the older page only when it joins the refreshed page at a known event.
  const edge = head[head.length - 1]?.id;
  const overlap = same && data.more && edge ? events.value.findIndex(row => row.id === edge) : -1;
  if (overlap >= 0 && (expandedOlder || loading.value)) {
    events.value = [...head, ...events.value.slice(overlap + 1)];
    return;
  }
  if (!same || (previous?.more && overlap < 0) || loading.value) {
    seq += 1;
    loading.value = false;
    expandedOlder = false;
    closeRelated();
  }
  more.value = data.more;
  events.value = head;
  if (prior.value && !head.some(row => row.related_id === prior.value?.incident.id)) closeRelated();
}, { immediate: true });
async function older() {
  const cursor = events.value[events.value.length - 1]?.id;
  if (loading.value || !more.value || !cursor) return;
  const token = seq;
  loading.value = true;
  try {
    const { project_id: p, id } = props.detail.incident;
    const data = await dutyApi.detail(p, id, undefined, cursor);
    if (seq !== token) return;
    if (data.incident.id !== id || data.incident.project_id !== p || !Array.isArray(data.events)
      || (data.more && !data.events.length) || data.events.some((row, index) => !Number.isSafeInteger(row.id)
        || row.id <= 0 || row.id >= (index ? data.events[index - 1].id : cursor))) {
      throw new Error('时间线范围或顺序不一致');
    }
    expandedOlder = true;
    events.value = [...events.value, ...data.events];
    more.value = data.more;
  } catch (err) {
    if (seq !== token) return;
    if (readAccessDenied(err)) loseAccess();
    else notifyError(err, '读取时间线失败');
  } finally {
    if (seq === token) loading.value = false;
  }
}
async function previous(id: number) {
  const token = seq;
  related += 1;
  const read = related;
  try {
    const project = props.detail.incident.project_id;
    const result = await dutyApi.detail(project, id);
    if (seq !== token || read !== related || !events.value.some(e => e.related_id === id)) return;
    if (result.incident.id !== id || result.incident.project_id !== project) throw new Error('关联记录范围不一致');
    prior.value = result;
  } catch (err) {
    if (seq !== token || read !== related) return;
    if (readAccessDenied(err)) loseAccess();
    else notifyError(err, '关联记录无法读取');
  }
}
onUnmounted(() => { seq += 1; });
</script>
<style scoped lang="less">
article { padding: 10px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.head { color: var(--el-text-color-secondary); display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; }
.head strong { font-size: 13px; color: var(--el-text-color-primary); }
p { margin: 4px 0; white-space: pre-line; overflow-wrap: anywhere; }
.previous { padding: 12px; background: var(--el-fill-color-lighter); margin-top: 10px; }
</style>
