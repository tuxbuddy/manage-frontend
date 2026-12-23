<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <!-- 安全基线（TuxBuddy#35 一期）：baseline-scanner 插件双引擎
       （oscap+SSG 优先 / Lynis 兜底）发现展示 + 手动扫描。 -->
  <div class="page-container baseline-page">
    <h3 class="baseline-intro">
      安全基线基于节点侧 baseline-scanner 插件执行只读核查：优先使用系统 OpenSCAP+SSG（CIS 基线），缺失时回退捆绑的
      Lynis，只上报不合规项，控制面按「最新完整批次」对账。扫描默认关闭，由管理员在服务端开启基线扫描（baseline.scan_enabled）后才能手动/定时触发。
    </h3>

    <div class="stat-row">
      <div v-for="item in statCards" :key="item.label" class="stat-card" :class="item.tone">
        <div class="stat-value">{{ item.value }}</div>
        <div class="stat-label">{{ item.label }}</div>
      </div>
    </div>

    <div class="baseline-toolbar">
      <el-select v-model="filters.severity" clearable placeholder="严重度" style="width: 140px" @change="reloadFindings">
        <el-option v-for="sev in SEVERITIES" :key="sev.value" :value="sev.value" :label="sev.label"/>
      </el-select>
      <el-select v-model="filters.engine" clearable placeholder="引擎" style="width: 130px" @change="reloadFindings">
        <el-option value="oscap" label="OpenSCAP"/>
        <el-option value="lynis" label="Lynis"/>
      </el-select>
      <el-select v-model="filters.status" clearable placeholder="状态" style="width: 130px" @change="reloadFindings">
        <el-option value="open" label="未整改"/>
        <el-option value="resolved" label="已整改"/>
      </el-select>
      <el-select v-model="filters.agent_id" clearable filterable placeholder="节点" style="width: 200px" @change="reloadFindings">
        <el-option v-for="agent in agentOptions" :key="agent.value" :value="agent.value" :label="agent.label"/>
      </el-select>
      <search-box v-model="filters.keyword" placeholder="基线项 ID / 描述" @submit="reloadFindings" @reset="clearFilters" />
      <el-tooltip :content="summary?.scan_enabled ? '触发一次项目基线扫描（节点侧异步执行）' : '扫描未启用：需管理员在服务端配置中开启基线扫描（baseline.scan_enabled）'">
        <el-button type="primary" :disabled="!summary?.scan_enabled || scanSubmitting" :loading="scanSubmitting" @click="onTriggerScan">
          <template #icon><MIcon name="search"/></template>
          立即扫描
        </el-button>
      </el-tooltip>
      <el-button plain @click="reloadAll">
        <template #icon><MIcon name="refresh"/></template>
        刷新
      </el-button>
    </div>

    <el-alert
      v-if="lastBanner"
      :theme="lastBanner.theme"
      class="scan-banner">{{ lastBanner.text }}</el-alert>

    <div v-loading="findingsLoading">
      <el-empty v-if="!findingsLoading && findings.length === 0" description="暂无基线发现（扫描开启并执行后在此展示）"/>
      <MTable v-else row-key="id" hover stripe :data="findings" :columns="findingColumns" :pagination="{ current: pagination.current, pageSize: pagination.pageSize, total: pagination.total, onChange: onPageChange }">
        <template #severity="{ row }">
          <el-tag :type="severityTheme(row.severity)" light>{{ severityLabel(row.severity) }}</el-tag>
        </template>
        <template #baseline="{ row }">
          <span class="mono baseline-id">{{ row.baseline_id }}</span>
        </template>
        <template #title="{ row }">
          <el-tooltip v-if="row.remediation" :content="row.remediation" placement="top">
            <span class="baseline-title">{{ row.title }}</span>
          </el-tooltip>
          <span v-else class="baseline-title">{{ row.title }}</span>
        </template>
        <template #engine="{ row }">
          <el-tag size="small" effect="plain">{{ row.engine === 'oscap' ? 'OpenSCAP' : 'Lynis' }}</el-tag>
        </template>
        <template #status="{ row }">
          <el-tag :type="row.status === 'open' ? 'danger' : 'success'" light>
            {{ row.status === 'open' ? '未整改' : '已整改' }}
          </el-tag>
        </template>
        <template #last_seen_at="{ row }">{{ formatTime(row.last_seen_at, 'm') }}</template>
        <template #agent="{ row }">{{ agentLabel(row.agent_id) }}</template>
      </MTable>
    </div>

    <el-card class="scan-history-card" title="扫描记录">
      <div v-loading="scansLoading">
        <el-empty v-if="!scansLoading && scans.length === 0" description="暂无扫描记录"/>
        <MTable v-else row-key="id" hover stripe :data="scans" :columns="scanColumns" :pagination="null">
          <template #trigger="{ row }">{{ row.trigger === 'manual' ? '手动' : '定时' }}</template>
          <template #status="{ row }">
            <el-tag :type="scanStatusTheme(row.status)" light>{{ scanStatusLabel(row.status) }}</el-tag>
          </template>
          <template #counts="{ row }">
            <span>节点 {{ row.agents_scanned }}/{{ row.agents_total }}{{ row.agents_failed ? ` · 失败 ${row.agents_failed}` : '' }}</span>
          </template>
          <template #started_at="{ row }">{{ formatTime(row.started_at, 'm') }}</template>
          <template #message="{ row }">
            <span class="scan-message">{{ row.message || '—' }}</span>
          </template>
        </MTable>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { ElMessage as MessagePlugin } from 'element-plus';
import { notifyError } from '@/manage/notify';
import { formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import {
  baselineApi,
  instanceApi,
  type BaselineFinding,
  type BaselineScanRun,
  type BaselineSummary,
} from '@/manage/api';
import SearchBox from '@/manage/components/SearchBox.vue';

const { projectId, bindScope } = useProjectScope();

// 基线扫描不产生 CRITICAL（配置类发现上限 HIGH）。
const SEVERITIES = [
  { value: 'HIGH', label: '高危' },
  { value: 'MEDIUM', label: '中危' },
  { value: 'LOW', label: '低危' },
  { value: 'UNKNOWN', label: '未知' },
];

const summary = ref<BaselineSummary | null>(null);
const findings = ref<BaselineFinding[]>([]);
const findingsLoading = ref(false);
const scans = ref<BaselineScanRun[]>([]);
const scansLoading = ref(false);
const scanSubmitting = ref(false);
const agents = ref<Array<{ id: number; hostname: string; ip: string }>>([]);
const filters = reactive({ severity: '', status: 'open', engine: '', agent_id: undefined as number | undefined, keyword: '' });
const pagination = reactive({ current: 1, pageSize: 50, total: 0 });

const findingColumns = [
  { colKey: 'severity', title: '严重度', width: 90 },
  { colKey: 'baseline', title: '基线项', width: 240 },
  { colKey: 'title', title: '描述', ellipsis: true },
  { colKey: 'engine', title: '引擎', width: 110 },
  { colKey: 'agent', title: '节点', width: 160 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'last_seen_at', title: '最近发现', width: 150 },
];

const scanColumns = [
  { colKey: 'id', title: '#', width: 60 },
  { colKey: 'trigger', title: '触发', width: 80 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'counts', title: '结果', minWidth: 200 },
  { colKey: 'started_at', title: '开始时间', width: 150 },
  { colKey: 'message', title: '说明', ellipsis: true },
];

const statCards = computed(() => {
  const counts = summary.value?.severity_counts ?? {};
  const card = (label: string, value: number, tone: string) => ({ label, value, tone });
  return [
    card('未整改合计', summary.value?.open_total ?? 0, 'total'),
    card('高危', counts.HIGH ?? 0, 'high'),
    card('中危', counts.MEDIUM ?? 0, 'medium'),
    card('低危', counts.LOW ?? 0, 'low'),
    card('未知严重度', counts.UNKNOWN ?? 0, 'unknown'),
  ];
});

const agentOptions = computed(() =>
  agents.value.map((agent) => ({ value: agent.id, label: `${agent.hostname} (${agent.ip})` })),
);

function agentLabel(agentID: number): string {
  const agent = agents.value.find((item) => item.id === agentID);
  return agent ? agent.hostname : `#${agentID}`;
}

function scanStatusLabel(status: string): string {
  const labels: Record<string, string> = { running: '进行中', success: '完成', partial: '部分完成', failed: '失败' };
  return labels[status] ?? status;
}

function scanStatusTheme(status: string): string {
  const themes: Record<string, string> = { running: 'primary', success: 'success', partial: 'warning', failed: 'danger' };
  return themes[status] ?? 'info';
}

// 扫描横幅：展示最近一次任务的终态摘要（running 由轮询刷新）。
const lastBanner = computed(() => {
  const run = summary.value?.last_run;
  if (!run) return null;
  if (run.status === 'running') {
    return { theme: 'info', text: `基线扫描进行中（任务 #${run.id}，${run.trigger === 'manual' ? '手动' : '定时'}触发；节点侧扫描可达数十分钟）…` };
  }
  const label = scanStatusLabel(run.status);
  const themeByStatus: Record<string, string> = { success: 'success', partial: 'warning' };
  return {
    theme: themeByStatus[run.status] ?? 'error',
    text: `最近扫描 #${run.id} ${label}：节点 ${run.agents_scanned}/${run.agents_total}${run.message ? ` · ${run.message}` : ''}`,
  };
});

function severityLabel(severity: string): string {
  return SEVERITIES.find((item) => item.value === severity)?.label ?? severity;
}

function severityTheme(severity: string): string {
  const themes: Record<string, string> = { HIGH: 'danger', MEDIUM: 'warning', LOW: 'primary' };
  return themes[severity] ?? 'info';
}

async function loadAgents() {
  try {
    // 节点下拉用；page_size 守卫（issue #24）上限 100，超出走 fetchAllPages。
    const data = await instanceApi.listInstances(projectId.value, { page: 1, page_size: 100 });
    agents.value = (data.list || []).map((item: any) => ({
      id: Number(item.id), hostname: item.hostname || `#${item.id}`, ip: item.ip || '-',
    }));
  } catch {
    agents.value = [];
  }
}

async function reloadFindings() {
  if (!projectId.value) return;
  findingsLoading.value = true;
  try {
    const data = await baselineApi.findings(projectId.value, {
      severity: filters.severity || undefined,
      status: filters.status || undefined,
      engine: filters.engine || undefined,
      agent_id: filters.agent_id || undefined,
      keyword: filters.keyword || undefined,
      page: pagination.current,
      page_size: pagination.pageSize,
    });
    findings.value = data.list || [];
    pagination.total = Number(data.total ?? findings.value.length);
  } catch (error: any) {
    notifyError(error, '加载基线列表失败');
  } finally {
    findingsLoading.value = false;
  }
}

async function reloadScans() {
  if (!projectId.value) return;
  scansLoading.value = true;
  try {
    const data = await baselineApi.scans(projectId.value, 20);
    scans.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载扫描记录失败');
  } finally {
    scansLoading.value = false;
  }
}

// 扫描进行中时低频轮询刷新横幅与列表（20s，无则一次定时器都不留）。
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let pollDisposed = false;

function clearPollTimer() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

function schedulePoll(refresh: () => Promise<void>) {
  if (pollDisposed || summary.value?.last_run?.status !== 'running') return;
  pollTimer = setTimeout(() => {
    pollTimer = null;
    refresh().finally(() => {
      // 卸载后不再续期，也不触发收尾刷新（否则会在页面销毁后继续发请求）。
      if (pollDisposed) return;
      if (summary.value?.last_run?.status !== 'running') {
        reloadFindings();
        reloadScans();
      }
    });
  }, 20000);
}

async function loadSummary() {
  try {
    summary.value = await baselineApi.summary(projectId.value);
  } catch (error: any) {
    notifyError(error, '加载基线概览失败');
  }
  // 首次加载/手动触发后若扫描仍在进行，补上轮询（此前只在 onMounted 调
  // schedulePoll，而当时 summary 尚未返回，导致进行中的任务永远不刷新）。
  if (!pollDisposed && summary.value?.last_run?.status === 'running' && !pollTimer) {
    schedulePoll(loadSummary);
  }
}

function reloadAll() {
  loadSummary();
  reloadFindings();
  reloadScans();
}

function onPageChange(next: { current: number; pageSize: number }) {
  pagination.current = next.current;
  pagination.pageSize = next.pageSize;
  reloadFindings();
}

function clearFilters() {
  filters.severity = '';
  filters.status = 'open';
  filters.engine = '';
  filters.agent_id = undefined;
  filters.keyword = '';
  pagination.current = 1;
  reloadFindings();
}

async function onTriggerScan() {
  if (!projectId.value) return;
  scanSubmitting.value = true;
  try {
    await baselineApi.triggerScan(projectId.value);
    MessagePlugin.success('基线扫描已触发，节点在后台执行');
    loadSummary();
    reloadScans();
  } catch (error: any) {
    notifyError(error, '触发扫描失败');
  } finally {
    scanSubmitting.value = false;
  }
}

onBeforeUnmount(() => {
  pollDisposed = true;
  clearPollTimer();
});

onMounted(() => {
  bindScope();
  loadAgents();
  reloadAll();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.baseline-intro {
  margin: 0 0 12px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.6;
}

.stat-row {
  display: flex;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;

  .stat-card {
    flex: 1;
    min-width: 120px;
    padding: 10px 14px;
    border-radius: 8px;
    background: var(--td-bg-color-container);

    .stat-value {
      font-size: 22px;
      font-weight: 600;
    }

    .stat-label {
      margin-top: 2px;
      color: var(--td-text-color-secondary);
      font-size: 12px;
    }

    &.high .stat-value { color: var(--td-error-color); }
    &.total .stat-value { color: var(--td-brand-color); }
  }
}

.baseline-toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.scan-banner {
  margin-bottom: 12px;
}

.baseline-id {
  font-family: monospace;
  font-size: 12px;
  word-break: break-all;
}

.baseline-title {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.scan-history-card {
  margin-top: 14px;
}

.scan-message {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}
</style>
