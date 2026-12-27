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
          <p>{{ item.impact || '影响范围待核对' }} <span v-if="item.next_step"> · 下一步 {{ item.next_step }}</span></p>
          <small>更新于 {{ formatTime(item.updated_at) }}</small>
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
import { dutyApi, type Incident } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { dutySource } from '../utils/incident';

const props = defineProps<{ project: number; revision: number }>();
defineEmits<{ (event: 'open', id: number): void }>();
const filters = [
  { value: 'open', label: '未结束' }, { value: 'unclaimed', label: '待认领' },
  { value: 'mine', label: '由我处理' }, { value: 'closed', label: '已结束' }, { value: '', label: '全部' },
];
const busy = ref(false);
const failed = ref(false);
const rows = ref<Incident[]>([]);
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
header, .title { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
header { padding: 6px 0 18px; }
header > span { color: var(--el-text-color-secondary); margin-right: auto; }
article { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, 26%) auto; align-items: center; border-top: 1px solid var(--el-border-color-lighter); padding: 16px 4px; gap: 18px; overflow-wrap: anywhere; }
button:not(.el-button) { cursor: pointer; background: none; border: none; padding: 0; font: inherit; font-weight: 600; color: var(--el-color-primary); text-align: left; }
p { margin: 8px 0 4px; line-height: 1.5; color: var(--el-text-color-regular); }
small { color: var(--el-text-color-secondary); }
@media (max-width: 720px) {
  article { grid-template-columns: 1fr auto; gap: 12px; }
  article > div:first-child { grid-column: 1 / -1; }
}
</style>
