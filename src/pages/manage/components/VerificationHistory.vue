<template>
  <section v-loading="busy" class="history" data-testid="verification-history">
    <div class="history-head">
      <strong>复测历史 <span v-if="!error">{{ total }} 次</span></strong>
      <el-button link type="primary" @click="load(targetPage)">刷新历史</el-button>
    </div>
    <p v-if="error" role="status">历史加载失败，请刷新或核对访问权限。</p>
    <p v-else-if="!rows.length && !busy">尚无复测记录</p>
    <details v-for="item in rows" :key="item.id + '-' + item.attempt_id" data-testid="attempt">
      <summary>
        <span class="name">#{{ item.id }} · 第 {{ item.attempt_id }} 轮</span>
        <span>{{ formatTime(item.attempt_started_at || item.created_at, 'm') }} {{ item.operator_name || '未记录' }}</span>
        <b>{{ statusText(item) }}</b>
        <div>{{ item.action || '未填写处置说明' }}</div>
      </summary>
      <div class="body">
        <p>原目标 节点 #{{ item.agent_id }} · {{ item.resource_id }}</p>
        <p v-for="sel in item.selectors" :key="selectorKey(sel)">
          <code>{{ sel.name }} · {{ sel.agg }}</code> {{ targetText(sel.target_label, sel.target_value) }}
          <span v-if="!mismatch(item) && reportedScope(sel, item)" class="reported" data-testid="reported-quantile">{{ reportedScope(sel, item) }}</span>
        </p>
        <p v-if="item.canceled_by_name">取消人 {{ item.canceled_by_name }}</p>
        <p v-if="item.message && !item.message.startsWith('verdict=')">{{ reasonText(item.message) }}</p>
        <template v-if="!mismatch(item)">
          <p v-if="evidenceWarning(item)" role="status" class="review">{{ evidenceWarning(item) }}</p>
          <template v-if="item.evidence">
            <p>证据 <code>{{ item.evidence_id }}</code></p>
            <verification-evidence-time :at="item.evidence.generated_at"/>
            <div v-for="(m, index) in item.evidence.metrics" :key="m.selector + ':' + index" class="comparison">
              <code>{{ m.selector }}</code>
              <div>{{ sampleText(m, 'before', true, quantileForRow(item, m)) }} → {{ sampleText(m, 'after', true, quantileForRow(item, m)) }}</div>
              <div>阈值 {{ thresholdText(m) }}</div>
              <template v-if="!evidenceWarning(item)">
                <div>改善幅度 {{ deltaText(m) }} · <b>{{ metricLabel(m.verdict) }}</b></div>
                <div v-if="m.delta_basis === 'absolute_baseline'">负基线按绝对值计算</div>
                <div v-if="m.reason">{{ reasonText(m.reason) }}</div>
              </template>
            </div>
            <verification-comparison :task="item" @access-denied="loseAccess"/>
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
    <el-pagination v-if="total > pageSize" small layout="prev, pager, next" :page-size="pageSize"
      :current-page="page" :total="total" @current-change="load"/>
  </section>
</template>
<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue';
import { verifyApi, type AlertInstance, type VerificationTask } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { selectorKey, targetText } from '../utils/alert-signal';
import { readAccessDenied, relatesToAlert, verifyLabels } from '../utils/incident';
import VerificationEvidenceTime from './VerificationEvidenceTime.vue';
import VerificationComparison from './VerificationComparison.vue';
import { deltaText, evidenceWarning, metricLabel, quantileForRow, reasonText, reportedScope, sampleText, summaryVerdict, thresholdText } from '../utils/verification-evidence';

const props = defineProps<{
  alert: AlertInstance;
  revision: number;
  mismatch: (row: VerificationTask) => boolean;
}>();
const emit = defineEmits<{
  (event: 'resume', task: number): void;
  (event: 'access-denied'): void;
}>();
const rows = ref<VerificationTask[]>([]);
const pageSize = 10;
const page = ref(1);
// The pager reflects the last response. A click can already be fetching another page.
let targetPage = 1;
const total = ref(0);
const busy = ref(false);
const error = ref(false);
let request = 0;
function loseAccess() {
  request += 1;
  rows.value = [];
  total.value = 0;
  busy.value = false;
  error.value = true;
  emit('access-denied');
}
function statusText(row: VerificationTask) {
  if (props.mismatch(row)) return '目标待核对';
  if (evidenceWarning(row)) return '待复核';
  return summaryVerdict(row) || verifyLabels[row.status] || row.status;
}
async function load(index: number): Promise<void> {
  targetPage = index;
  request += 1;
  const revision = request;
  busy.value = true;
  try {
    const data = await verifyApi.history(props.alert.id, index);
    if (revision !== request) return;
    if (!Array.isArray(data.list) || data.list.some(row => !relatesToAlert(props.alert, row))) throw new Error('history scope');
    if (!Number.isSafeInteger(data.total) || data.total < 0) throw new Error('history total');
    const last = Math.max(1, Math.ceil(data.total / pageSize));
    if (!data.list.length && index > last) {
      if (data.total) return load(last);
      targetPage = 1;
    }
    rows.value = data.list;
    total.value = data.total;
    page.value = targetPage;
    error.value = false;
  } catch (cause) {
    if (revision !== request) return;
    rows.value = [];
    total.value = 0;
    error.value = true;
    if (readAccessDenied(cause)) emit('access-denied');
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
    load(1);
    return;
  }
  // A background signal refresh must not displace a pending page turn.
  // A task change, however, needs a newer read even if one is in flight.
  if (!busy.value || current[4] !== previous[4]) load(targetPage);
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
summary b { display: inline-block; white-space: nowrap; }
summary div { padding-left: 14px; }
.body { background: var(--el-fill-color-lighter); padding: 6px 14px; margin-top: 8px; border-radius: 6px; }
.comparison { margin: 8px 0; line-height: 1.65; font-variant-numeric: tabular-nums; }
.reported { display: block; margin-top: 4px; line-height: 1.65; }
.comparison code { white-space: normal; }
.review { border-left: 3px solid var(--el-color-warning); padding-left: 8px; }
pre { white-space: pre-wrap; max-height: 18rem; overflow: auto; }
</style>
