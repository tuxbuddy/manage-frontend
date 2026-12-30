<template>
  <section class="queue" data-testid="incident-queue">
    <header>
      <el-radio-group v-model="status" aria-label="筛选故障" @change="select">
        <el-radio-button v-for="f in filters" :key="f.value" :value="f.value">{{ f.label }}</el-radio-button>
      </el-radio-group>
      <span>{{ total }} 条故障</span>
      <el-button plain :loading="busy" @click="load(page)">刷新队列</el-button>
    </header>
    <el-alert v-if="failed" title="读取故障记录失败，请刷新。" type="warning" :closable="false"/>
    <el-empty v-if="!busy && !failed && !rows.length" description="当前筛选下没有故障记录"/>
    <div v-loading="busy">
      <article v-for="item in rows" :key="item.id" :data-incident="item.id">
        <div>
          <div class="title">
            <el-tag size="small" :type="item.status === 'closed' ? 'info' : item.owner_id ? 'primary' : 'warning'">
              {{ item.status === 'closed' ? '已结束' : item.owner_id ? '处理中' : '待认领' }}
            </el-tag>
            <button type="button" @click="$emit('open', item.id)">#{{ item.id }} {{ item.title || '未命名故障' }}</button>
          </div>
          <template v-if="item.preview">
            <div class="scope" data-testid="signal-scope">
              <el-tag v-if="item.preview.severity" size="small" :type="severityTheme(item.preview.severity)" light>
                {{ severityLabel(item.preview.severity) }}
              </el-tag>
              <button type="button" @click="$emit('view', item.preview.alert_id)">
                告警 #{{ item.preview.alert_id }}
              </button>
              <span v-if="item.preview.agent_id">节点 #{{ item.preview.agent_id }}</span>
              <span v-if="item.preview.target_label">{{ targetText(item.preview.target_label, item.preview.target_value) }}</span>
              <span v-else>{{ item.preview.kind }}</span>
              <small>触发于 {{ formatTime(item.preview.fired_at) }}</small>
            </div>
            <div v-if="item.preview.peers?.length" class="related" data-testid="nearby-cases">
              <span>同一节点和资源前后 10 分钟内的候选关联（仅未结束故障）</span>
              <button v-for="peer in item.preview.peers" :key="peer.incident_id" type="button"
                @click="$emit('view', peer.alert_id)">
                #{{ peer.incident_id }} {{ peer.rule_name || peer.kind }}
                <span v-if="peer.target_label"> · {{ targetText(peer.target_label, peer.target_value) }}</span>
              </button>
              <span v-if="item.preview.more">还有其他候选，请在故障详情核对</span>
            </div>
          </template>
          <small v-else-if="item.preview === null">当前没有可查看的原始告警，交接记录仍可回访。</small>
          <p>{{ item.impact || '影响范围待核对' }} <span v-if="item.next_step"> · 下一步 {{ item.next_step }}</span></p>
          <small>
            <template v-if="item.preview">共 {{ item.preview.alert_count }} 条告警 · {{ item.preview.active_count }} 条告警中 · </template>
            更新于 {{ formatTime(item.updated_at) }}
          </small>
        </div>
        <div>
          <b>{{ item.group_name }}</b> · {{ item.owner_name || '未指派' }}
          <p>{{ dutySource[item.assignment_source] }}</p>
          <small v-if="item.claim_by">认领截止 {{ formatTime(item.claim_by) }}</small>
        </div>
        <el-button type="primary" plain @click="$emit('open', item.id)">查看故障</el-button>
      </article>
    </div>
    <el-pagination v-if="total > 20" layout="prev, pager, next" :total="total" :page-size="20"
      :current-page="page" @current-change="load"/>
  </section>
</template>
<script lang="ts" setup>
import { ref, watch, onUnmounted } from 'vue';
import { dutyApi, type IncidentListItem } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { dutySource } from '../utils/incident';
import { severityLabel, severityTheme, targetText } from '../utils/alert-signal';

const props = defineProps<{ project: number; revision: number }>();
defineEmits<{
  (event: 'open', id: number): void;
  (event: 'view', id: number): void;
}>();
const filters = [
  { value: 'open', label: '未结束' }, { value: 'unclaimed', label: '待认领' },
  { value: 'mine', label: '由我处理' }, { value: 'closed', label: '已结束' }, { value: '', label: '全部' },
];
const busy = ref(false);
const failed = ref(false);
const rows = ref<IncidentListItem[]>([]);
const status = ref('open');
const page = ref(1);
const total = ref(0);
let version = 0;
async function load(index: number) {
  version += 1;
  const request = version;
  if (!props.project) return;
  busy.value = true;
  try {
    const data = await dutyApi.list(props.project, status.value, index);
    if (version !== request) return;
    if (!data.list.length && index > 1) { await load(1); return; }
    page.value = index;
    rows.value = data.list;
    total.value = data.total;
    failed.value = false;
  } catch {
    if (version === request) { failed.value = true; rows.value = []; total.value = 0; }
  } finally {
    if (version === request) busy.value = false;
  }
}
function select() { load(1); }
watch(() => props.project, () => {
  rows.value = [];
  total.value = 0;
  select();
}, { immediate: true });
watch(() => props.revision, () => { load(page.value); });
onUnmounted(() => { version += 1; });
</script>
<style scoped lang="less">
.queue { font-size: 14px; }
header, .title, .scope, .related { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
header { padding: 6px 0 18px; }
header > span { color: var(--el-text-color-secondary); margin-right: auto; }
article { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, 26%) auto; align-items: center; border-top: 1px solid var(--el-border-color-lighter); padding: 16px 4px; gap: 18px; overflow-wrap: anywhere; }
button:not(.el-button) { cursor: pointer; background: none; border: none; padding: 0; font: inherit; font-weight: 600; color: var(--el-color-primary); text-align: left; }
p { margin: 8px 0 4px; line-height: 1.5; color: var(--el-text-color-regular); }
small { color: var(--el-text-color-secondary); }
.scope, .related {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.5;
  gap: 6px 12px;
  color: var(--el-text-color-regular);
}
.scope small { font-size: 12px; }
.related {
  padding: 6px 10px;
  border-left: 2px solid var(--el-color-primary-light-5);
  background: var(--el-fill-color-light);
}
button:not(.el-button):hover, button:not(.el-button):focus-visible { text-decoration: underline; }
article > div, .scope > *, .related > * { min-width: 0; max-width: 100%; }
@media (max-width: 720px) {
  article { grid-template-columns: 1fr auto; gap: 12px; }
  article > div:first-child { grid-column: 1 / -1; }
}
</style>
