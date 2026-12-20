<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <!-- 漏洞管理（TuxBuddy#32 分期 1）：节点包清单 × OSV 匹配结果展示 + 手动扫描。 -->
  <div class="page-container security-page">
    <h3 class="security-intro">
      漏洞管理基于节点已上报的软件包清单在控制面集中匹配漏洞库（OSV.dev），漏洞库不下发节点。
      扫描默认关闭，由管理员在服务端开启漏洞扫描（vuln.scan_enabled）后才能手动/定时扫描。
    </h3>

    <div class="stat-row">
      <div v-for="item in statCards" :key="item.label" class="stat-card" :class="item.tone">
        <div class="stat-value">{{ item.value }}</div>
        <div class="stat-label">{{ item.label }}</div>
      </div>
    </div>

    <div class="security-toolbar">
      <t-select v-model="filters.severity" clearable placeholder="严重度" style="width: 140px" @change="reloadFindings">
        <t-option v-for="sev in SEVERITIES" :key="sev.value" :value="sev.value" :label="sev.label" />
      </t-select>
      <t-select v-model="filters.status" clearable placeholder="状态" style="width: 130px" @change="reloadFindings">
        <t-option value="open" label="未修复" />
        <t-option value="resolved" label="已解决" />
      </t-select>
      <t-select v-model="filters.agent_id" clearable filterable placeholder="节点" style="width: 200px" @change="reloadFindings">
        <t-option v-for="agent in agentOptions" :key="agent.value" :value="agent.value" :label="agent.label" />
      </t-select>
      <search-box v-model="filters.keyword" placeholder="CVE 编号 / 漏洞 ID / 包名" @submit="reloadFindings" @reset="clearFilters" />
      <t-tooltip :content="summary?.scan_enabled ? '触发一次项目扫描（异步执行）' : '扫描未启用：需管理员在服务端配置中开启漏洞扫描（vuln.scan_enabled）'">
        <t-button theme="primary" :disabled="!summary?.scan_enabled || scanSubmitting" :loading="scanSubmitting" @click="onTriggerScan">
          <template #icon><t-icon name="search" /></template>
          立即扫描
        </t-button>
      </t-tooltip>
      <t-button variant="outline" @click="reloadAll">
        <template #icon><t-icon name="refresh" /></template>
        刷新
      </t-button>
    </div>

    <t-alert
      v-if="lastBanner"
      :theme="lastBanner.theme"
      class="scan-banner"
    >{{ lastBanner.text }}</t-alert>

    <t-loading :loading="findingsLoading">
      <t-empty v-if="!findingsLoading && findings.length === 0" title="暂无漏洞记录（扫描开启并执行后在此展示）" />
      <t-table v-else row-key="id" hover stripe :data="findings" :columns="findingColumns" :pagination="{ current: pagination.current, pageSize: pagination.pageSize, total: pagination.total, onChange: onPageChange }">
        <template #severity="{ row }">
          <t-tag :theme="severityTheme(row.severity)" light>{{ severityLabel(row.severity) }}</t-tag>
        </template>
        <template #vuln="{ row }">
          <div class="vuln-id">
            <span class="mono">{{ row.cve_id || row.vulnerability_id }}</span>
            <t-tag v-if="row.cve_id && row.cve_id !== row.vulnerability_id" size="small" variant="outline">{{ row.vulnerability_id }}</t-tag>
          </div>
        </template>
        <template #summary="{ row }">
          <span class="vuln-summary">{{ row.summary }}</span>
        </template>
        <template #pkg="{ row }">
          <span class="mono">{{ row.package_name }}</span>
          <span class="pkg-version"> {{ row.installed_version }}</span>
          <div v-if="row.fixed_version" class="pkg-fixed">修复版本：<span class="mono">{{ row.fixed_version }}</span></div>
        </template>
        <template #status="{ row }">
          <t-tag :theme="row.status === 'open' ? 'danger' : 'success'" light>
            {{ row.status === 'open' ? '未修复' : '已解决' }}
          </t-tag>
        </template>
        <template #last_seen_at="{ row }">{{ formatTime(row.last_seen_at, 'm') }}</template>
        <template #agent="{ row }">{{ agentLabel(row.agent_id) }}</template>
        <template #op="{ row }">
          <t-link
            v-if="row.status === 'open'"
            theme="primary"
            @click="openFixPlan(row.agent_id)"
          >修复计划</t-link>
        </template>
      </t-table>
    </t-loading>

    <t-card class="scan-history-card" title="扫描记录">
      <t-loading :loading="scansLoading">
        <t-empty v-if="!scansLoading && scans.length === 0" title="暂无扫描记录" />
        <t-table v-else row-key="id" hover stripe :data="scans" :columns="scanColumns" :pagination="null">
          <template #trigger="{ row }">{{ row.trigger === 'manual' ? '手动' : '定时' }}</template>
          <template #status="{ row }">
            <t-tag :theme="scanStatusTheme(row.status)" light>{{ scanStatusLabel(row.status) }}</t-tag>
          </template>
          <template #counts="{ row }">
            <span>节点 {{ row.agents_scanned }}/{{ row.agents_total }} · 新增 {{ row.findings_new }} · 续在 {{ row.findings_updated }} · 解决 {{ row.findings_resolved }}</span>
          </template>
          <template #started_at="{ row }">{{ formatTime(row.started_at, 'm') }}</template>
          <template #message="{ row }">
            <span class="scan-message">{{ row.message || '—' }}</span>
          </template>
        </t-table>
      </t-loading>
    </t-card>

    <!-- 修复计划抽屉（TuxBuddy#32 分期 2）：预览只读，下发需确认且受
         vuln.remediation_enabled 总开关门控。 -->
    <t-drawer v-model:visible="fixPlanVisible" header="节点修复计划" size="560px" :footer="false">
      <t-loading :loading="fixPlanLoading">
        <t-empty v-if="!fixPlanLoading && !fixPlan" title="暂无修复计划（该节点无未修复发现）" />
        <template v-else-if="fixPlan">
          <t-alert
            :theme="fixPlan.remediation_enabled ? 'info' : 'warning'"
            class="fixplan-banner"
          >
            <template v-if="fixPlan.remediation_enabled">
              修复通过运维任务（package_install）下发安装最新可用包；固定版本依赖软件仓已同步到含修复的上游。
            </template>
            <template v-else>
              修复下发未启用：需在服务端设置 vuln.remediation_enabled=true 后才能下发。
            </template>
          </t-alert>
          <div class="fixplan-command">
            <div class="fixplan-command-label">等价命令预览</div>
            <code>{{ fixPlan.command || '—' }}</code>
          </div>
          <t-table
            row-key="package_name"
            hover stripe
            :data="fixPlan.items"
            :columns="fixPlanColumns"
            :pagination="null"
            :selected-row-keys="fixPlanSelected"
            @select-change="(keys: Array<string>) => (fixPlanSelected = keys)"
          >
            <template #pkg="{ row }">
              <span class="mono">{{ row.package_name }}</span>
              <div class="pkg-version">{{ row.installed_version }}</div>
            </template>
            <template #fixed="{ row }">
              <span v-for="fixed in row.fixed_versions" :key="fixed" class="mono fixplan-fixed">{{ fixed }}</span>
              <span v-if="row.fixed_versions.length === 0" class="pkg-version">未知（安装仓库最新）</span>
            </template>
            <template #cves="{ row }">
              <t-space size="4px" break-line>
                <t-tag v-for="cve in row.cve_ids" :key="cve" size="small" variant="outline">{{ cve }}</t-tag>
                <t-tag v-if="row.cve_ids.length === 0" size="small" variant="outline">{{ '未知' }}</t-tag>
              </t-space>
            </template>
          </t-table>
          <div class="console-dialog-actions">
            <t-space size="10px">
              <t-button variant="outline" @click="fixPlanVisible = false">取消</t-button>
              <t-popconfirm
                :content="`确认对 ${fixPlanAgentLabel} 下发 ${fixPlanSelected.length} 个包的修复任务？`"
                theme="warning"
                @confirm="submitRemediate"
              >
                <t-button
                  theme="primary"
                  :disabled="!fixPlan.remediation_enabled || fixPlanSelected.length === 0"
                  :loading="remediateSubmitting"
                >确认下发修复</t-button>
              </t-popconfirm>
            </t-space>
          </div>
        </template>
      </t-loading>
    </t-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { notifyError } from '@/manage/notify';
import { formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import {
  instanceApi,
  securityApi,
  type VulnFinding,
  type VulnFixPlan,
  type VulnScanRun,
  type VulnSummary,
} from '@/manage/api';
import SearchBox from '@/manage/components/SearchBox.vue';

const { projectId, bindScope } = useProjectScope();

const SEVERITIES = [
  { value: 'CRITICAL', label: '严重' },
  { value: 'HIGH', label: '高危' },
  { value: 'MEDIUM', label: '中危' },
  { value: 'LOW', label: '低危' },
  { value: 'UNKNOWN', label: '未知' },
];

const summary = ref<VulnSummary | null>(null);
const findings = ref<VulnFinding[]>([]);
const findingsLoading = ref(false);
const scans = ref<VulnScanRun[]>([]);
const scansLoading = ref(false);
const scanSubmitting = ref(false);
const agents = ref<Array<{ id: number; hostname: string; ip: string }>>([]);
const filters = reactive({ severity: '', status: 'open', agent_id: undefined as number | undefined, keyword: '' });
const pagination = reactive({ current: 1, pageSize: 50, total: 0 });

const findingColumns = [
  { colKey: 'severity', title: '严重度', width: 90 },
  { colKey: 'vuln', title: '漏洞', width: 210 },
  { colKey: 'summary', title: '描述', ellipsis: true },
  { colKey: 'pkg', title: '命中包', width: 280 },
  { colKey: 'ecosystem', title: '生态', width: 120 },
  { colKey: 'agent', title: '节点', width: 160 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'last_seen_at', title: '最近发现', width: 150 },
  { colKey: 'op', title: '操作', width: 110 },
];

const scanColumns = [
  { colKey: 'id', title: '#', width: 60 },
  { colKey: 'trigger', title: '触发', width: 80 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'counts', title: '结果', minWidth: 260 },
  { colKey: 'started_at', title: '开始时间', width: 150 },
  { colKey: 'message', title: '说明', ellipsis: true },
];

const statCards = computed(() => {
  const counts = summary.value?.severity_counts ?? {};
  const card = (label: string, value: number, tone: string) => ({ label, value, tone });
  return [
    card('未修复合计', summary.value?.open_total ?? 0, 'total'),
    card('严重', counts.CRITICAL ?? 0, 'critical'),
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
  return themes[status] ?? 'default';
}

// 扫描横幅：展示最近一次任务的终态摘要（running 由轮询刷新）。
const lastBanner = computed(() => {
  const run = summary.value?.last_run;
  if (!run) return null;
  if (run.status === 'running') {
    return { theme: 'info', text: `扫描进行中（任务 #${run.id}，${run.trigger === 'manual' ? '手动' : '定时'}触发）…` };
  }
  const label = scanStatusLabel(run.status);
  const themeByStatus: Record<string, string> = { success: 'success', partial: 'warning' };
  return {
    theme: themeByStatus[run.status] ?? 'error',
    text: `最近扫描 #${run.id} ${label}：节点 ${run.agents_scanned}/${run.agents_total} · 新增 ${run.findings_new} · 解决 ${run.findings_resolved}${run.message ? ` · ${run.message}` : ''}`,
  };
});

function severityLabel(severity: string): string {
  return SEVERITIES.find((item) => item.value === severity)?.label ?? severity;
}

function severityTheme(severity: string): string {
  const themes: Record<string, string> = { CRITICAL: 'danger', HIGH: 'warning', MEDIUM: 'primary', LOW: 'default' };
  return themes[severity] ?? 'default';
}

async function loadSummary() {
  try {
    summary.value = await securityApi.summary(projectId.value);
  } catch (error: any) {
    notifyError(error, '加载漏洞概览失败');
  }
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
    const data = await securityApi.findings(projectId.value, {
      severity: filters.severity || undefined,
      status: filters.status || undefined,
      agent_id: filters.agent_id || undefined,
      keyword: filters.keyword || undefined,
      page: pagination.current,
      page_size: pagination.pageSize,
    });
    findings.value = data.list || [];
    pagination.total = Number(data.total ?? findings.value.length);
  } catch (error: any) {
    notifyError(error, '加载漏洞列表失败');
  } finally {
    findingsLoading.value = false;
  }
}

async function reloadScans() {
  if (!projectId.value) return;
  scansLoading.value = true;
  try {
    const data = await securityApi.scans(projectId.value, 20);
    scans.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载扫描记录失败');
  } finally {
    scansLoading.value = false;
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
  filters.agent_id = undefined;
  filters.keyword = '';
  pagination.current = 1;
  reloadFindings();
}

async function onTriggerScan() {
  if (!projectId.value) return;
  scanSubmitting.value = true;
  try {
    await securityApi.triggerScan(projectId.value);
    MessagePlugin.success('扫描已触发，任务在后台执行');
    loadSummary();
    reloadScans();
  } catch (error: any) {
    notifyError(error, '触发扫描失败');
  } finally {
    scanSubmitting.value = false;
  }
}

// ---- 修复计划（TuxBuddy#32 分期 2）----
const fixPlanVisible = ref(false);
const fixPlanLoading = ref(false);
const remediateSubmitting = ref(false);
const fixPlan = ref<VulnFixPlan | null>(null);
const fixPlanAgentID = ref(0);
const fixPlanSelected = ref<Array<string>>([]);
const fixPlanColumns = [
  { colKey: 'row-selection', type: 'single' as const, width: 40 },
  { colKey: 'pkg', title: '待升级包', width: 170 },
  { colKey: 'fixed', title: '修复版本', width: 130 },
  { colKey: 'cves', title: '关联 CVE' },
];
const fixPlanAgentLabel = computed(() => agentLabel(fixPlanAgentID.value));

async function openFixPlan(agentID: number) {
  fixPlanAgentID.value = agentID;
  fixPlanVisible.value = true;
  fixPlanLoading.value = true;
  fixPlan.value = null;
  fixPlanSelected.value = [];
  try {
    fixPlan.value = await securityApi.fixPlan(agentID);
  } catch (error: any) {
    notifyError(error, '加载修复计划失败');
    fixPlanVisible.value = false;
  } finally {
    fixPlanLoading.value = false;
  }
}

async function submitRemediate() {
  if (!fixPlan.value || fixPlanSelected.value.length === 0) return;
  remediateSubmitting.value = true;
  try {
    const findingIDs = fixPlan.value.items
      .filter((item) => fixPlanSelected.value.includes(item.package_name))
      .flatMap((item) => item.finding_ids);
    const result = await securityApi.remediate(fixPlanAgentID.value, findingIDs);
    MessagePlugin.success(`修复任务 #${result?.task?.id ?? ''} 已下发（${(result?.packages ?? []).join('、')}）`);
    fixPlanVisible.value = false;
    reloadFindings();
  } catch (error: any) {
    notifyError(error, '下发修复失败');
  } finally {
    remediateSubmitting.value = false;
  }
}

// 扫描进行中时低频轮询刷新横幅与列表（20s，无则一次定时器都不留）。
let pollTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePoll() {
  if (summary.value?.last_run?.status !== 'running') return;
  pollTimer = setTimeout(() => {
    loadSummary().finally(() => {
      if (summary.value?.last_run?.status !== 'running' && pollTimer) {
        reloadFindings();
        reloadScans();
        pollTimer = null;
        return;
      }
      schedulePoll();
    });
  }, 20000);
}

onMounted(() => {
  bindScope();
  loadAgents();
  reloadAll();
  schedulePoll();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.security-intro {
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

    &.critical .stat-value { color: var(--td-error-color); }
    &.high .stat-value { color: var(--td-warning-color); }
    &.total .stat-value { color: var(--td-brand-color); }
  }
}

.security-toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.scan-banner {
  margin-bottom: 12px;
}

.vuln-id {
  display: flex;
  gap: 6px;
  align-items: center;

  .mono {
    font-family: monospace;
  }
}

.vuln-summary {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.pkg-version {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.pkg-fixed {
  color: var(--td-success-color);
  font-size: 12px;

  .mono {
    font-family: monospace;
  }
}

.fixplan-banner {
  margin-bottom: 12px;
}

.fixplan-command {
  margin-bottom: 12px;

  .fixplan-command-label {
    color: var(--td-text-color-secondary);
    font-size: 12px;
    margin-bottom: 4px;
  }

  code {
    display: block;
    padding: 8px 10px;
    border-radius: 6px;
    background: var(--td-bg-color-component);
    font-size: 12px;
    word-break: break-all;
  }
}

.fixplan-fixed {
  display: block;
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
