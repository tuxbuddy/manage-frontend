<template>
  <section v-loading="busy" class="history" data-testid="verification-history">
    <div class="history-head">
      <strong>复测历史 <span v-if="!error">{{ total }} 次</span></strong>
      <el-button link type="primary" @click="load(1)">刷新历史</el-button>
    </div>
    <p v-if="error" role="status">历史加载失败，请刷新或核对访问权限。</p>
    <p v-else-if="!rows.length && !busy">尚无复测记录</p>
    <details v-for="item in rows" :key="item.id + '-' + item.attempt_id" data-testid="attempt">
      <summary>
        <span class="name">#{{ item.id }} · 第 {{ item.attempt_id }} 轮</span>
        <span>{{ formatTime(item.attempt_started_at || item.created_at, 'm') }} {{ item.operator_name || '未记录' }}</span>
        <b>{{ mismatch(item) ? '目标待核对' : verifyLabels[item.status] || item.status }}</b>
        <div>{{ item.action || '未填写处置说明' }}</div>
      </summary>
      <div class="body">
        <p>原目标 节点 #{{ item.agent_id }} · {{ item.resource_id }}</p>
        <p v-for="sel in item.selectors" :key="selectorKey(sel)">
          <code>{{ sel.name }} · {{ sel.agg }}</code> {{ targetText(sel.target_label, sel.target_value) }}
        </p>
        <p v-if="item.canceled_by_name">取消人 {{ item.canceled_by_name }}</p>
        <p v-if="item.message && !item.message.startsWith('verdict=')">{{ item.message }}</p>
        <template v-if="!mismatch(item)">
          <template v-if="item.evidence">
            <p>证据 <code>{{ item.evidence_id }}</code></p>
            <verification-evidence-time :at="item.evidence.generated_at"/>
            <p v-for="m in item.evidence.metrics" :key="m.selector">
              {{ m.selector }} {{ describe(m.before, m.selector) }} → {{ describe(m.after, m.selector) }}
              <b v-if="m.verdict !== 'inconclusive'"> {{ m.delta_pct.toFixed(1) }}%</b>
              <span v-else> 证据不足</span>
            </p>
          </template>
          <details v-if="item.evidence || item.baseline">
            <summary>展开窗口、阈值与原始证据</summary>
            <pre>{{ JSON.stringify({ thresholds: item.thresholds, baseline: item.baseline, evidence: item.evidence }, null, 2) }}</pre>
          </details>
          <el-button v-if="!item.archived" link type="primary" @click="$emit('resume', item.id)">查看该任务当前轮次</el-button>
          <span v-else>已归档 · 只读</span>
        </template>
        <p v-else>这轮证据与当前告警目标不一致，无法据此判断改善。</p>
      </div>
    </details>
    <el-pagination v-if="total > 10" small layout="prev, pager, next" :page-size="10"
      :current-page="page" :total="total" @current-change="load"/>
  </section>
</template>
<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue';
import { verifyApi, type AlertInstance, type VerificationTask, type VerifySummary } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { selectorKey, targetText } from '../utils/alert-signal';
import { relatesToAlert, verifyLabels } from '../utils/incident';
import VerificationEvidenceTime from './VerificationEvidenceTime.vue';

const props = defineProps<{
  alert: AlertInstance;
  revision: string;
  mismatch: (row: VerificationTask) => boolean;
}>();
defineEmits<{ (event: 'resume', task: number): void }>();
const rows = ref<VerificationTask[]>([]);
const page = ref(1);
const total = ref(0);
const busy = ref(false);
const error = ref(false);
let request = 0;
function describe(sample: VerifySummary, key: string) {
  if (!sample?.count) return '无样本';
  const v = sample[key.slice(key.lastIndexOf(':') + 1) as keyof VerifySummary];
  return `${sample.count} 样本 · ${typeof v === 'number' ? Number(v.toPrecision(5)) : '无可用值'}`;
}
async function load(index: number) {
  request += 1;
  const revision = request;
  busy.value = true;
  try {
    const data = await verifyApi.history(props.alert.id, index);
    if (revision !== request) return;
    if (!Array.isArray(data.list) || data.list.some(row => !relatesToAlert(props.alert, row))) throw new Error('history scope');
    rows.value = data.list;
    total.value = data.total;
    page.value = index;
    error.value = false;
  } catch {
    if (revision !== request) return;
    rows.value = [];
    total.value = 0;
    error.value = true;
  } finally {
    if (revision === request) busy.value = false;
  }
}
watch(() => [
  props.alert.project_id, props.alert.id, props.alert.agent_id, props.alert.resource_id, props.revision,
], (current, previous) => {
  // Clear the old scope before starting a new request. An in-place refresh
  // of the same alert may preserve the current rows until the response.
  if (!previous || current.slice(0, 4).some((id, i) => id !== previous[i])) {
    rows.value = [];
    page.value = 1;
    total.value = 0;
    error.value = false;
  }
  load(1);
}, { immediate: true });
onUnmounted(() => { request += 1; });
</script>

<style scoped lang="less">
.history { margin-top: 18px; border-top: 1px solid var(--el-border-color-lighter); font-size: 13px; }
.history-head { display: flex; justify-content: space-between; align-items: center; margin: 10px 0; }
.history-head span, summary > span:not(.name) { color: var(--el-text-color-secondary); }
details { border-top: 1px solid var(--el-border-color-lighter); padding: 10px 0; overflow-wrap: anywhere; }
summary { cursor: pointer; line-height: 1.7; }
summary > span { margin-right: 12px; }
.name { font-weight: 600; }
summary div { padding-left: 14px; }
.body { background: var(--el-fill-color-lighter); padding: 6px 14px; margin-top: 8px; border-radius: 6px; }
pre { white-space: pre-wrap; max-height: 18rem; overflow: auto; }
</style>
