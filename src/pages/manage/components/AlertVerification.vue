<template>
  <!-- 告警详情 · 处理效果验证（manage-frontend#29 点 2/3/4）：
       用户显式选定指标/改善方向/阈值/窗口后创建验证任务（
       仅浏览详情零写入）。创建后按 ID 轮询，展示基线采集进度与预计完成时间；
       终态展示前后样本量、变化幅度、阈值、证据编号与逐指标判定。
       改善 / 未改善 / 证据不足 / 已取消 / 请求失败分别呈现；验证通过也不
       自动关闭告警、不触发修复命令。切换告警/退出抽屉即丢弃迟到响应并停止轮询。 -->
  <div class="alert-verify">
    <h4 class="alert-verify__title">处理效果验证</h4>

    <!-- 尚未创建：显式表单（仅用户点击「创建验证」才发请求）。 -->
    <template v-if="!task && !loadError">
      <div class="alert-verify__form">
        <el-alert v-if="unidentified" :closable="false" type="warning"
          title="这条告警缺少对象身份，无法复测同一实例。请检查采集标签并选择带有目标标识的告警。"/>
        <div v-else class="alert-verify__scope" data-testid="verification-scope">
          <strong>验证范围</strong> · 节点 #{{ alert.agent_id }} · {{ targetText(scopeLabel, scopeValue) }}
          <p v-if="scopeLabel">仅比较同一对象。基线窗与验证窗的前后两半都需有样本，替换实例或数据不足时无法判定。</p>
          <p v-else>按节点汇总所选指标，结论仅适用于节点范围。</p>
        </div>
        <el-input v-if="manualTarget && !unidentified" v-model="form.target_value" size="small"
          aria-label="容器 ID" placeholder="准确的容器 ID" :maxlength="192"/>
        <div class="alert-verify__row">
          <span class="alert-verify__label">对比指标</span>
          <el-select v-model="form.source" :disabled="locked" size="small" style="width: 110px" @change="onSourceChange">
            <el-option value="metric" label="节点指标"/>
            <el-option value="bpf" label="eBPF 直方图"/>
          </el-select>
          <!-- 指标候选来自接口目录（metric: /metrics/names，bpf: /bpf/kinds），
               不在硬编码清单里编造；目录缺失时可自由手输（allow-create）。 -->
          <el-select
            v-model="form.name" :disabled="locked" size="small" style="width: 170px" filterable allow-create
            default-first-option placeholder="选择或输入指标名"
          >
            <el-option v-for="c in candidates" :key="c" :value="c" :label="c"/>
          </el-select>
          <el-select v-model="form.agg" size="small" style="width: 90px">
            <el-option v-for="a in aggOptions" :key="a" :value="a" :label="a"/>
          </el-select>
        </div>
        <div class="alert-verify__row">
          <span class="alert-verify__label">改善方向</span>
          <el-select v-model="form.direction" size="small" style="width: 150px">
            <el-option value="decrease" label="下降（延迟/使用率类）"/>
            <el-option value="increase" label="上升（吞吐/可用类）"/>
          </el-select>
          <span class="alert-verify__label">最小改善</span>
          <el-input-number v-model="form.min_pct" size="small" :min="1" :max="100" style="width: 110px"/>
          <span class="alert-verify__unit">%</span>
        </div>
        <div class="alert-verify__row">
          <span class="alert-verify__label">基线窗</span>
          <el-input-number v-model="form.baseline_window_sec" size="small" :min="60" :step="60" style="width: 110px"/>
          <span class="alert-verify__unit">秒</span>
          <span class="alert-verify__label">验证窗</span>
          <el-input-number v-model="form.verify_window_sec" size="small" :min="60" :step="60" style="width: 110px"/>
          <span class="alert-verify__unit">秒</span>
          <span class="alert-verify__label">基线后延迟</span>
          <el-input-number v-model="form.verify_after_sec" size="small" :min="1" :step="60" style="width: 110px"/>
          <span class="alert-verify__unit">秒</span>
        </div>
        <el-input v-model="description" size="small" :maxlength="512" aria-label="本轮处置动作"
          placeholder="本轮拟验证的处置动作，例如调整订单容器的 CPU 配额"/>
        <div class="alert-verify__actions">
          <el-button type="primary" size="small" :loading="creating" :disabled="!formValid" @click="createVerification">
            创建验证
          </el-button>
          <span class="alert-verify__hint">
            将读取过去 {{ form.baseline_window_sec }} 秒的基线。请等基线采集完成再处理故障。
          </span>
        </div>
      </div>
    </template>

    <!-- 已有任务：进度 / 结果 -->
    <div v-else v-loading="polling">
      <el-alert v-if="loadError" type="warning" :closable="false" :title="loadError"/>
      <el-alert v-else-if="scopeMismatch" type="warning" :closable="false"
        title="该任务缺少原始对象标识或与本告警范围不一致，无法用它判断当前对象的改善情况。"/>
      <template v-else-if="task">
        <div v-for="s in task.selectors" :key="selectorKey(s)" class="alert-verify__scope" data-testid="verification-scope">
          <strong>验证范围</strong> · 节点 #{{ task.agent_id }} · {{ targetText(s.target_label, s.target_value) }}
        </div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="本轮处置" :span="2">{{ task.action || '未填写' }}</el-descriptions-item>
          <el-descriptions-item label="操作者">{{ task.operator_name || '未记录' }}</el-descriptions-item>
          <el-descriptions-item label="轮次">{{ task.attempt_id }}</el-descriptions-item>
          <el-descriptions-item label="验证任务">
            <code class="alert-verify__code">#{{ task.id }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="statusTheme" light size="small">{{ statusLabel }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="对比指标" :span="2">
            <code v-for="s in task.selectors" :key="selectorKey(s)" class="alert-verify__code" style="margin-right: 8px">
              {{ s.source }}:{{ s.name }}:{{ s.agg }}
            </code>
          </el-descriptions-item>
          <el-descriptions-item label="基线采集">
            {{ task.baseline_at ? formatTime(task.baseline_at) + ' 已采集' : isTerminal ? '未采到有效基线' : `进行中（约 ${task.baseline_window_sec} 秒）` }}
          </el-descriptions-item>
          <el-descriptions-item label="验证窗">
            <template v-if="task.verify_at">
              {{ formatTime(task.verify_at) }} 起 {{ task.verify_window_sec }} 秒
              <span v-if="etaText">（{{ etaText }}）</span>
            </template>
            <template v-else-if="isTerminal">未开始</template>
            <template v-else>基线采集完成后 {{ task.verify_after_sec }} 秒开始</template>
          </el-descriptions-item>
          <el-descriptions-item v-if="task.message && !task.message.startsWith('verdict=')" label="说明" :span="2">{{ reasonText(task.message) }}</el-descriptions-item>
        </el-descriptions>

        <!-- 前后对比证据（终态；#29 点 3：样本量/变化幅度/阈值/证据编号/判定） -->
        <template v-if="task.evidence">
          <div class="alert-verify__evidence-head">
            <span>证据 <code class="alert-verify__code">{{ task.evidence.evidence_id }}</code></span>
            <el-tag :type="overallTheme" light size="small">{{ overallLabel }}</el-tag>
          </div>
          <verification-evidence-time :at="task.evidence.generated_at"/>
          <el-table :data="task.evidence.metrics" size="small" border>
            <el-table-column prop="selector" label="指标" min-width="150">
              <template #default="{ row }"><code class="alert-verify__code">{{ selectorText(row.selector) }}</code></template>
            </el-table-column>
            <el-table-column label="处理前" width="120">
              <template #default="{ row }">{{ summaryText(row.before, row.selector) }}</template>
            </el-table-column>
            <el-table-column label="处理后" width="120">
              <template #default="{ row }">{{ summaryText(row.after, row.selector) }}</template>
            </el-table-column>
            <el-table-column label="变化幅度" width="90">
              <template #default="{ row }">
                <span :class="row.verdict === 'pass' ? 'alert-verify__pass' : ''">{{ formatDelta(row) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="阈值" width="90">
              <template #default="{ row }">≥{{ row.threshold }}% {{ row.direction === 'decrease' ? '↓' : '↑' }}</template>
            </el-table-column>
            <el-table-column label="判定" width="138">
              <template #default="{ row }">
                <el-tag :type="metricTheme(row.verdict)" light size="small">{{ metricLabel(row.verdict) }}</el-tag>
                <span v-if="row.reason" class="alert-verify__reason" :title="row.reason">{{ reasonText(row.reason) }}</span>
              </template>
            </el-table-column>
          </el-table>
          <p class="alert-verify__note">
            验证仅说明所选范围内的指标变化，不能证明故障已恢复或改善由某次操作造成。验证不会自动关闭告警或触发修复命令。
            窗口：基线 [{{ shortTime(task.evidence.baseline_window.from) }}, {{ shortTime(task.evidence.baseline_window.to) }})<template v-if="task.verify_at">、
              验证 [{{ shortTime(task.evidence.verify_window.from) }}, {{ shortTime(task.evidence.verify_window.to) }})</template>。
          </p>
        </template>

        <el-input v-if="task.status !== 'succeeded'" v-model="description" size="small"
          :maxlength="isTerminal ? 512 : 500" :aria-label="isTerminal ? '重试处置动作' : '取消原因'"
          :placeholder="isTerminal ? '本轮新动作，留空表示再次取证' : '如需取消，请填写取消原因'"/>
        <div class="alert-verify__actions">
          <el-button v-if="!isTerminal" size="small" plain :loading="pendingChange" @click="cancelTask">取消验证</el-button>
          <el-button
            v-if="isTerminal && ['failed', 'inconclusive', 'canceled'].includes(task.status)"
            size="small" plain :loading="retrying" @click="retryTask"
          >重新验证</el-button>
          <el-button v-if="isTerminal" size="small" plain :disabled="retrying" @click="newTask">新建独立验证</el-button>
        </div>
      </template>
      <el-button v-if="scopeMismatch || loadError" size="small" @click="newTask">新建独立验证</el-button>
    </div>
    <verification-history :alert="alert" :mismatch="mismatch" :revision="historyRevision" @resume="resume"/>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import { ElMessage as MessagePlugin } from 'element-plus';
import { notifyError } from '@/manage/notify';
import { formatTime } from '@/manage/format';
import {
  bpfApi,
  metricApi,
  verifyApi,
  VERIFY_TERMINAL_STATUSES,
  type AlertInstance,
  type VerificationTask,
  type VerifySelector,
  type VerifySummary,
} from '@/manage/api';
import {
  forgetVerificationTask,
  recallVerificationTask,
  rememberVerificationTask,
} from '@/pages/manage/utils/alert-verification';

import { containerMetric, selectorKey, targetText } from '@/pages/manage/utils/alert-signal';

import VerificationHistory from './VerificationHistory.vue';
import VerificationEvidenceTime from './VerificationEvidenceTime.vue';
import { verifyLabels } from '../utils/incident';

let alive = true;
let generation = 0;
const description = ref('');
const pendingChange = ref(false);


const props = defineProps<{ alert: AlertInstance }>();

// ---- 显式创建表单（预填一组通用默认；创建即开始采基线） ----
const form = reactive({
  source: 'metric' as 'metric' | 'bpf',
  name: props.alert.kind || '',
  target_value: '',
  agg: 'avg',
  direction: 'decrease' as 'decrease' | 'increase',
  min_pct: 20,
  baseline_window_sec: 600,
  verify_window_sec: 600,
  verify_after_sec: 300,
});
const aggOptions = computed(() =>
  form.source === 'bpf' ? ['p50', 'p95', 'p99'] : ['avg', 'max', 'min', 'p50', 'p95', 'p99'],
);
const locked = computed(() => !!props.alert.target_label ||
  (props.alert.source === 'metric' && containerMetric(props.alert.kind)));
const manualTarget = computed(() => !locked.value && form.source === 'metric' && containerMetric(form.name.trim()));
const unidentified = computed(() => (locked.value && (!props.alert.target_label || !props.alert.target_value))
  || (manualTarget.value && props.alert.target_label === undefined));
const scopeLabel = computed(() => props.alert.target_label || (manualTarget.value ? 'container_id' : ''));
const scopeValue = computed(() => props.alert.target_value || (manualTarget.value ? form.target_value.trim() : ''));
const formValid = computed(() => !unidentified.value && form.name.trim() !== '' && form.min_pct > 0
  && form.verify_after_sec > 0 && form.baseline_window_sec > 0 && form.verify_window_sec > 0
  && (!scopeLabel.value || (!!scopeValue.value && !/[,=\r\n\t]/.test(scopeValue.value))));

// 指标候选目录（验收点 2：来自接口清单，不在前端硬编码指标名）。取不到
// （旧服务缺路由/无数据）时保持空候选、纯手输，不阻塞创建。
const candidates = ref<string[]>([]);
async function loadCandidates() {
  candidates.value = [];
  try {
    const projectId = Number(props.alert.project_id);
    if (form.source === 'metric') {
      const data = await metricApi.names(projectId);
      if (alive) candidates.value = (data.list || []).slice(0, 50);
    } else {
      const data = await bpfApi.kinds(projectId);
      if (alive) {
        candidates.value = (data.list || []).map((row) => row?.kind || '').filter(Boolean).slice(0, 50);
      }
    }
  } catch {
    if (alive) candidates.value = [];
  }
}

function onSourceChange() {
  if (!aggOptions.value.includes(form.agg)) form.agg = form.source === 'bpf' ? 'p99' : 'avg';
  loadCandidates();
}

const task = ref<VerificationTask | null>(null);
const historyRevision = computed(() => task.value ? [task.value.id, task.value.attempt_id, task.value.status].join('-') : '');
function mismatch(current: VerificationTask) {
  if (Number(current.project_id) !== Number(props.alert.project_id) || Number(current.agent_id) !== Number(props.alert.agent_id)) return true;
  if (current.resource_id && props.alert.resource_id && current.resource_id !== props.alert.resource_id) return true;
  if (current.case_ref?.startsWith('alert:') && current.case_ref !== `alert:${props.alert.id}`) return true;
  if (locked.value && (!current.selectors?.length || unidentified.value)) return true;
  if (current.selectors?.some(sel => {
    if (sel.source === 'metric' && containerMetric(sel.name) && (sel.target_label !== 'container_id' || !sel.target_value)) return true;
    return locked.value && (sel.source !== 'metric' || sel.name !== props.alert.kind
      || sel.target_label !== scopeLabel.value || sel.target_value !== scopeValue.value);
  })) return true;
  if (!current.selectors?.some(sel => sel.target_label) || !current.evidence) return false;
  // Task metadata alone cannot prove that the saved evidence used that scope.
  const metrics = current.evidence.metrics || [];
  return metrics.length !== current.selectors.length || current.selectors.some(sel => !metrics.some(m =>
    m.selector === selectorKey(sel) && m.target_label === sel.target_label && m.target_value === sel.target_value));
}
const scopeMismatch = computed(() => !!task.value && mismatch(task.value));
const creating = ref(false);
const retrying = ref(false);
const polling = ref(false);
const loadError = ref('');

const isTerminal = computed(() => !!task.value && VERIFY_TERMINAL_STATUSES.has(task.value.status));

const statusLabel = computed(() => task.value && (verifyLabels[task.value.status] || task.value.status));
const statusTheme = computed(() => {
  switch (task.value?.status) {
  case 'succeeded': return 'success';
  case 'failed': return 'danger';
  case 'inconclusive': return 'warning';
  case 'canceled': return 'info';
  default: return 'primary';
  }
});
const overallLabel = computed(() => {
  switch (task.value?.evidence?.verdict) {
  case 'succeeded': return '判定：已改善';
  case 'failed': return '判定：未改善';
  default: return '判定：证据不足';
  }
});
const overallTheme = computed(() => {
  if (task.value?.evidence?.verdict === 'succeeded') return 'success';
  return task.value?.evidence?.verdict === 'failed' ? 'danger' : 'warning';
});

/** 预计完成时刻 = verify_at + verify_window_sec（ms#117：worker 迟到不改窗口）。 */
const etaText = computed(() => {
  if (!task.value?.verify_at || isTerminal.value) return '';
  const end = new Date(new Date(task.value.verify_at).getTime() + task.value.verify_window_sec * 1000);
  const sec = Math.round((end.getTime() - Date.now()) / 1000);
  if (sec <= 0) return '即将出结果';
  return sec > 90 ? `约 ${Math.round(sec / 60)} 分钟后出结果` : `约 ${sec} 秒后出结果`;
});

function metricLabel(v: string) {
  if (v === 'pass') return '达标';
  return v === 'fail' ? '未达标' : '证据不足';
}
function metricTheme(v: string) {
  if (v === 'pass') return 'success';
  return v === 'fail' ? 'danger' : 'warning';
}
function reasonText(reason: string) {
  const explanations: Record<string, string> = {
    'no samples in baseline window': '基线窗内无样本',
    'no samples in verify window': '验证窗内无样本',
    'insufficient baseline samples for target': '原对象的基线样本不足',
    'target samples do not cover both halves of the baseline window': '基线窗前后样本覆盖不足',
    'target samples do not cover both halves of the verify window': '验证窗前后样本覆盖不足',
    'baseline value is zero or agg unsupported': '基线为零或不支持该聚合方式',
  };
  if (reason.startsWith('improvement ')) return '改善幅度未达阈值';
  return explanations[reason] || reason;
}

function selectorText(key: string) {
  const sel = task.value?.selectors.find(item => selectorKey(item) === key);
  return sel ? `${sel.name} · ${sel.agg}` : key;
}
function formatNum(n: number) {
  return Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2);
}

function summaryText(s: VerifySummary, key: string) {
  if (!s || s.count === 0) return '无样本';
  const agg = key.slice(key.lastIndexOf(':') + 1);
  const value = s[agg as keyof VerifySummary];
  if (typeof value !== 'number') return '无可用值';
  return `${s.count} 样本 · ${agg === 'avg' ? '均值' : agg} ${formatNum(value)}${s.incomplete ? '（覆盖不足）' : ''}`;
}
function formatDelta(row: { delta_pct: number; verdict: string }) {
  if (row.verdict === 'inconclusive') return '-';
  return `${row.delta_pct >= 0 ? '+' : ''}${row.delta_pct.toFixed(1)}%`;
}
function shortTime(t: string) {
  return formatTime(t);
}

// ---- 迟到响应丢弃（切告警/退出抽屉即 alive=false，同时停轮询） ----
let pollTimer: ReturnType<typeof setTimeout> | null = null;
function stopPolling() {
  if (pollTimer !== null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}
onUnmounted(() => {
  alive = false;
  stopPolling();
});

async function fetchTask(taskId: number, opts: { silent?: boolean } = {}) {
  generation += 1;
  const request = generation;
  if (!opts.silent) polling.value = true;
  try {
    const data = await verifyApi.get(taskId);
    if (!alive || request !== generation) return;
    loadError.value = '';
    task.value = data.task?.id === taskId ? data.task : null;
    if (!task.value) loadError.value = `验证任务 #${taskId} 详情为空`;
  } catch (e: any) {
    if (!alive || request !== generation) return;
    const raw = String(e?.message || '');
    loadError.value = /not found/i.test(raw)
      ? `验证任务 #${taskId} 不存在或已被清理`
      : `验证任务加载失败：${raw || '未知错误'}`;
    task.value = null;
    // 任务已被清理：同时清掉会话复访缓存，避免下次打开重复注定失败的查询。
    if (/not found/i.test(raw)) forgetVerificationTask(props.alert);
  } finally {
    if (!opts.silent && alive && request === generation) polling.value = false;
  }
}


function schedulePoll() {
  stopPolling();
  if (!alive || !task.value || isTerminal.value) return;
  pollTimer = setTimeout(async () => {
    if (!alive || !task.value) return;
    await fetchTask(task.value.id, { silent: true });
    if (alive && !pendingChange.value && !isTerminal.value) schedulePoll();
  }, 5000);
}


onMounted(async () => {
  // 按 ID 复访：告警字段优先，会话内复访缓存兜底（创建后抽屉重开/切回
  // 可重新访问该任务）；都无则停在表单——浏览详情零写入。
  const existing = recallVerificationTask(props.alert);
  loadCandidates();
  if (existing > 0) {
    await fetchTask(existing);
    // 复访到非终态任务时恢复轮询（与创建后同一节奏）。
    if (alive && task.value && !isTerminal.value) schedulePoll();
  }
});

function newTask() {
  stopPolling();
  generation += 1;
  description.value = '';
  polling.value = false;
  loadError.value = '';
  task.value = null;
}

async function resume(id: number) {
  if (creating.value || pendingChange.value || retrying.value) return;
  stopPolling();
  description.value = '';
  await fetchTask(id);
  schedulePoll();
}

async function createVerification() {
  if (!formValid.value || creating.value) return;
  creating.value = true;
  try {
    const selector: VerifySelector = { source: form.source, name: form.name.trim(), agg: form.agg };
    if (scopeLabel.value) {
      selector.target_label = scopeLabel.value;
      selector.target_value = scopeValue.value;
    }
    const data = await verifyApi.create(Number(props.alert.project_id), {
      action: description.value.trim() || undefined,
      agent_id: Number(props.alert.agent_id),
      case_ref: `alert:${props.alert.id}`,
      diagnosis_task_id: props.alert.diagnosis_task_id ? Number(props.alert.diagnosis_task_id) : undefined,
      baseline_window_sec: form.baseline_window_sec,
      verify_window_sec: form.verify_window_sec,
      verify_after_sec: form.verify_after_sec,
      selectors: [selector],
      thresholds: [{ selector: selectorKey(selector), direction: form.direction, min_pct: form.min_pct }],
    });
    if (!alive) return;
    task.value = data.task || null;
    description.value = '';
    if (task.value) rememberVerificationTask(props.alert, task.value.id);
    MessagePlugin.success(`验证任务 #${task.value?.id} 已创建，正在采集基线`);
    schedulePoll();
  } catch (e: any) {
    if (!alive) return;
    // 权限不足等以服务端回执原文透传，不在前端编造判定。
    notifyError(e, '创建验证任务失败');
  } finally {
    if (alive) creating.value = false;
  }
}

async function cancelTask() {
  const current = task.value;
  if (!current || pendingChange.value) return;
  generation += 1;
  pendingChange.value = true;
  stopPolling();
  try {
    const data = await verifyApi.cancel(current.id, current.attempt_id, description.value.trim());
    if (!alive) return;
    task.value = data.task || current;
    description.value = '';
    stopPolling();
  } catch (e) {
    if (!alive) return;
    notifyError(e, '取消验证任务失败');
    await fetchTask(current.id);
  } finally {
    pendingChange.value = false;
    schedulePoll();
  }
}

async function retryTask() {
  const current = task.value;
  if (!current || retrying.value) return;
  retrying.value = true;
  try {
    const data = await verifyApi.retry(current.id, current.attempt_id, description.value.trim());
    if (!alive) return;
    task.value = data.task || current;
    description.value = '';
    loadError.value = '';
    schedulePoll();
  } catch (e) {
    if (!alive) return;
    notifyError(e, '重试验证任务失败');
    await fetchTask(current.id);
    schedulePoll();
  } finally {
    if (alive) retrying.value = false;
  }
}
</script>

<style lang="less" scoped>
.alert-verify {
  margin-top: 4px;
}

.alert-verify__title {
  margin: 14px 0 8px;
  font-size: 14px;
  font-weight: 600;
}

.alert-verify__form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.alert-verify__row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.alert-verify__label {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.alert-verify__unit {
  color: var(--td-text-color-secondary);
  font-size: 12px;
  margin-right: 6px;
}

.alert-verify__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}

.alert-verify__hint {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.alert-verify__code {
  font-family: monospace;
  font-size: 12px;
}

.alert-verify__evidence-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 10px 0 6px;
  font-size: 13px;
}

.alert-verify__reason {
  margin-left: 6px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.alert-verify__pass {
  color: var(--el-color-success, #67c23a);
  font-weight: 600;
}

.alert-verify__note {
  margin: 8px 0 0;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.alert-verify__scope {
  padding: 10px 12px;
  margin: 4px 0;
  background: var(--el-fill-color-lighter);
  border-radius: 4px;
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.alert-verify__scope p {
  margin: 2px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
