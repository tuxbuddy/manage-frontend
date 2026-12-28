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
        <el-button link type="primary" @click="prior = undefined">收起记录</el-button>
      </div>
      <incident-timeline :detail="prior" readonly/>
    </div>
  </div>
</template>
<script lang="ts" setup>
import { watch, ref, onUnmounted } from 'vue';
import { dutyApi, type IncidentDetail, type IncidentEvent } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { notifyError } from '@/manage/notify';
import { dutyVerbs } from '../utils/incident';

const props = defineProps<{ detail: IncidentDetail; readonly?: boolean }>();
const events = ref<IncidentEvent[]>([]);
const loading = ref(false);
const more = ref(false);
const prior = ref<IncidentDetail>();
let seq = 0;
watch(() => props.detail, (data) => {
  seq += 1;
  loading.value = false;
  more.value = data.more;
  events.value = data.events || [];
  prior.value = undefined;
}, { immediate: true });
async function older() {
  const token = seq;
  loading.value = true;
  try {
    const { project_id: p, id } = props.detail.incident;
    const cursor = events.value[events.value.length - 1]?.id;
    const data = await dutyApi.detail(p, id, undefined, cursor);
    if (seq !== token) return;
    events.value = [...events.value, ...data.events];
    more.value = data.more;
  } catch (err) {
    if (seq === token) notifyError(err, '读取时间线失败');
  } finally {
    if (seq === token) loading.value = false;
  }
}
let related = 0;
async function previous(id: number) {
  const token = seq;
  related += 1;
  const read = related;
  try {
    const result = await dutyApi.detail(props.detail.incident.project_id, id);
    if (seq === token && read === related) prior.value = result;
  } catch (err) {
    if (seq === token && read === related) notifyError(err, '关联记录无法读取');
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
