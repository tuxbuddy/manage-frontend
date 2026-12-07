<template>
  <div v-if="agent">
    <t-card :bordered="false">
      <template #title>
        <div class="detail-title">
          <t-button variant="text" size="small" @click="back">← 返回实例</t-button>
          <span class="detail-host">{{ agent.hostname || agent.ip || `#${agent.id}` }}</span>
          <t-tag :theme="agent.online === 'online' ? 'success' : 'default'" variant="light">
            {{ agent.online === 'online' ? '在线' : '离线' }}
          </t-tag>
          <t-tag :theme="agent.status === 'allowed' ? 'success' : 'danger'" variant="outline">
            {{ agent.status }}
          </t-tag>
        </div>
      </template>
      <template #actions>
        <t-button variant="outline" :loading="loading" @click="reloadAll">刷新</t-button>
      </template>

      <div class="manage-stat-grid">
        <div class="manage-stat"><span>IP</span><b>{{ agent.ip || '-' }}</b></div>
        <div class="manage-stat"><span>操作系统</span><b>{{ agent.os_name || agent.os_family || '-' }}</b></div>
        <div class="manage-stat"><span>内核</span><b>{{ agent.os_kernel || '-' }}</b></div>
        <div class="manage-stat"><span>Agent 版本</span><b>{{ agent.agent_version || '-' }}</b></div>
        <div class="manage-stat"><span>最后心跳</span><b>{{ formatTime(agent.last_seen_at) }}</b></div>
        <div class="manage-stat"><span>插件</span><b>{{ plugins.length }}</b></div>
      </div>
    </t-card>

    <t-card :bordered="false" class="manage-section">
      <t-tabs v-model="tab">
        <t-tab-panel value="overview" label="概览">
          <t-descriptions :column="3" bordered size="small">
            <t-descriptions-item label="ID">{{ agent.id }}</t-descriptions-item>
            <t-descriptions-item label="Agent UUID">{{ agent.agent_uuid }}</t-descriptions-item>
            <t-descriptions-item label="集群">{{ clusterName }}</t-descriptions-item>
            <t-descriptions-item label="MAC">{{ agent.mac || '-' }}</t-descriptions-item>
            <t-descriptions-item label="固资">{{ agent.asset_id || '-' }}</t-descriptions-item>
            <t-descriptions-item label="SN">{{ agent.sn || '-' }}</t-descriptions-item>
            <t-descriptions-item label="架构">{{ agent.arch || '-' }}</t-descriptions-item>
            <t-descriptions-item label="设备类型">{{ agent.server_sub_type || '-' }}</t-descriptions-item>
            <t-descriptions-item label="负责人">{{ agent.maintainer || '-' }}</t-descriptions-item>
            <t-descriptions-item label="备负责人">{{ agent.maintainer_bak || '-' }}</t-descriptions-item>
            <t-descriptions-item label="业务线">{{ agent.business_level1 || '-' }}</t-descriptions-item>
            <t-descriptions-item label="部门">{{ agent.department || '-' }}</t-descriptions-item>
            <t-descriptions-item label="CPU">{{ agent.cpu_count || '-' }}</t-descriptions-item>
            <t-descriptions-item label="内存">{{ formatKB(agent.memory_kb) }}</t-descriptions-item>
            <t-descriptions-item label="磁盘">{{ formatKB(agent.disk_kb) }}</t-descriptions-item>
          </t-descriptions>
        </t-tab-panel>

        <t-tab-panel value="asset" label="资产">
          <t-form :data="assetForm" label-align="top">
            <div class="manage-form-grid">
              <t-form-item label="主机名"><t-input v-model="assetForm.hostname" /></t-form-item>
              <t-form-item label="IP"><t-input v-model="assetForm.ip" /></t-form-item>
              <t-form-item label="固资"><t-input v-model="assetForm.asset_id" /></t-form-item>
              <t-form-item label="SN"><t-input v-model="assetForm.sn" /></t-form-item>
              <t-form-item label="操作系统"><t-input v-model="assetForm.os_name" /></t-form-item>
              <t-form-item label="内核"><t-input v-model="assetForm.os_kernel" /></t-form-item>
              <t-form-item label="负责人"><t-input v-model="assetForm.maintainer" /></t-form-item>
              <t-form-item label="备负责人"><t-input v-model="assetForm.maintainer_bak" /></t-form-item>
              <t-form-item label="业务线"><t-input v-model="assetForm.business_level1" /></t-form-item>
              <t-form-item label="部门"><t-input v-model="assetForm.department" /></t-form-item>
              <t-form-item label="集群">
                <t-select v-model="assetForm.cluster_id" clearable>
                  <t-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name" />
                </t-select>
              </t-form-item>
            </div>
            <t-button theme="primary" :loading="saving" @click="saveAsset">保存资产信息</t-button>
          </t-form>
          <t-divider>多 IP 映射</t-divider>
          <div class="manage-toolbar">
            <t-input v-model="ipInput" placeholder="附加 IP" style="width: 220px" @enter="addIP" />
            <t-checkbox v-model="ipPrimary">主 IP</t-checkbox>
            <t-button variant="outline" @click="addIP">添加</t-button>
          </div>
          <t-table row-key="id" size="small" :data="ipRows" :columns="ipColumns">
            <template #ip_action="{ row }">
              <t-button variant="text" size="small" theme="danger" @click="removeIP(row)">删除</t-button>
            </template>
          </t-table>
        </t-tab-panel>

        <t-tab-panel value="inventory" label="软件清单">
          <div class="manage-toolbar">
            <t-input v-model="packageKeyword" placeholder="包名 / 版本" clearable style="width: 260px"
              @enter="loadPackages" />
            <t-button variant="outline" @click="loadPackages">查询</t-button>
            <span class="detail-muted">共 {{ inventory?.packages?.length || 0 }} 个包</span>
          </div>
          <t-table row-key="id" size="small" :data="packages" :columns="packageColumns" />
          <t-divider>补丁（{{ inventory?.patches?.length || 0 }}）</t-divider>
          <t-table row-key="id" size="small" :data="inventory?.patches || []" :columns="patchColumns" />
          <t-divider>系统参数（{{ inventory?.system_args?.length || 0 }}）</t-divider>
          <t-table row-key="id" size="small" :data="inventory?.system_args || []" :columns="argColumns" />
        </t-tab-panel>

        <t-tab-panel value="sysinfo" label="系统信息">
          <div class="manage-toolbar">
            <t-select v-model="pluginName" style="width: 190px" @change="onPluginChange">
              <t-option v-for="name in pluginNameOptions" :key="name" :value="name" :label="name" />
            </t-select>
            <t-select v-model="pluginGroup" style="width: 190px" @change="loadPluginData">
              <t-option v-for="group in pluginGroupOptions" :key="group" :value="group" :label="group" />
            </t-select>
            <t-input v-model="pluginKeyword" placeholder="指标名 / 值" clearable style="width: 220px"
              @enter="loadPluginData" />
            <t-checkbox v-model="pluginLatest">仅最新</t-checkbox>
            <t-button variant="outline" @click="loadPluginData">查询</t-button>
            <span class="detail-muted">共 {{ pluginRows.length }} 条</span>
          </div>
          <t-empty v-if="pluginGroups.length === 0" title="暂无插件数据（确认 sysinfo-collector / os-monitor 插件已启用）" />
          <t-table v-else row-key="id" size="small" :data="pluginRows" :columns="pluginDataColumns" />
        </t-tab-panel>

        <t-tab-panel value="plugins" label="插件">
          <div class="manage-toolbar">
            <span class="detail-muted">启用/禁用/运行通过运维任务下发，agent 需开启 enable_ops 与 allow_plugin_management。</span>
          </div>
          <t-table row-key="id" size="small" :data="plugins" :columns="pluginColumns">
            <template #status="{ row }">
              <t-tag :theme="pluginStatusTheme(row.status)" variant="light">{{ pluginStatusLabel(row.status) }}</t-tag>
            </template>
            <template #enabled="{ row }">{{ row.enabled ? '启用' : '禁用' }}</template>
            <template #last_run="{ row }">{{ formatTime(row.last_run_at) }}</template>
            <template #action="{ row }">
              <t-space size="small">
                <t-button variant="text" size="small" @click="pluginAct(row, 'run')">运行</t-button>
                <t-button v-if="row.running" variant="text" size="small" @click="pluginAct(row, 'stop')">停止</t-button>
                <t-button v-if="row.enabled" variant="text" size="small" theme="warning"
                  @click="pluginAct(row, 'disable')">禁用</t-button>
                <t-button v-else variant="text" size="small" theme="success"
                  @click="pluginAct(row, 'enable')">启用</t-button>
              </t-space>
            </template>
          </t-table>
        </t-tab-panel>

        <t-tab-panel value="metrics" label="监控">
          <div class="manage-toolbar">
            <t-select v-model="metric" style="width: 220px" placeholder="选择指标" @change="loadMetricSamples">
              <t-option v-for="name in metricNames" :key="name" :value="name" :label="name" />
            </t-select>
            <t-select v-model="range" style="width: 140px" @change="loadMetricSamples">
              <t-option value="15m" label="最近 15 分钟" />
              <t-option value="1h" label="最近 1 小时" />
              <t-option value="6h" label="最近 6 小时" />
              <t-option value="24h" label="最近 24 小时" />
            </t-select>
            <t-button variant="outline" @click="loadMetrics">刷新</t-button>
          </div>
          <div class="manage-chart">
            <svg :viewBox="`0 0 ${chartWidth} ${chartHeight}`" preserveAspectRatio="none">
              <polyline :points="points" fill="none" stroke="#0052d9" stroke-width="2" />
            </svg>
            <div class="manage-chart-axis">
              <span>{{ samples[0] ? formatTime(samples[0].ts) : '' }}</span>
              <span>{{ samples[samples.length - 1] ? formatTime(samples[samples.length - 1].ts) : '' }}</span>
            </div>
          </div>
          <t-table row-key="row_key" size="small" :data="latestRows" :columns="latestColumns" />
        </t-tab-panel>

        <t-tab-panel value="operations" label="运维任务">
          <t-table row-key="id" size="small" :data="opsTasks" :columns="opsColumns">
            <template #status="{ row }">
              <t-tag :theme="opsStatusTheme(row.status)" variant="light">{{ row.status }}</t-tag>
            </template>
          </t-table>
        </t-tab-panel>

        <t-tab-panel value="commands" label="命令记录">
          <t-table row-key="id" size="small" :data="commandActions" :columns="commandColumns">
            <template #status="{ row }">
              <t-tag :theme="opsStatusTheme(row.status)" variant="light">{{ row.status }}</t-tag>
            </template>
          </t-table>
        </t-tab-panel>
      </t-tabs>
    </t-card>
  </div>

  <t-card v-else :bordered="false">
    <t-loading :loading="loading" size="small" />
    <t-empty v-if="!loading" title="实例不存在或无权限" />
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  commandApi,
  instanceApi,
  metricApi,
  opsApi,
  type Agent,
  type Cluster,
  type CommandAction,
  type InventoryPackage,
  type InventoryPlugin,
  type InventoryView,
  type MetricSample,
  type OpsTask,
  type PluginDatum,
  type PluginGroup,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

const route = useRoute();
const router = useRouter();
const agentId = Number(route.params.id || 0);
const agent = ref<Agent | null>(null);
const clusters = ref<Cluster[]>([]);
const tab = ref('overview');
const loading = ref(false);
const saving = ref(false);
const inventory = ref<InventoryView | null>(null);
const packages = ref<InventoryPackage[]>([]);
const packageKeyword = ref('');
const plugins = ref<InventoryPlugin[]>([]);
const metricNames = ref<string[]>([]);
const metric = ref('cpu_usage');
const range = ref('1h');
const samples = ref<MetricSample[]>([]);
const latest = ref<MetricSample[]>([]);
const opsTasks = ref<OpsTask[]>([]);
const commandActions = ref<CommandAction[]>([]);
const pluginGroups = ref<PluginGroup[]>([]);
const pluginRowsRaw = ref<PluginDatum[]>([]);
const pluginName = ref('');
const pluginGroup = ref('');
const pluginKeyword = ref('');
const pluginLatest = ref(true);
const ipRows = ref<Array<{ id: number; ip: string; is_primary: boolean; created_at: string;
  created_at_display?: string }>>([]);
const ipInput = ref('');
const ipPrimary = ref(false);
const ipColumns = [
  { colKey: 'ip', title: 'IP', width: 220 },
  { colKey: 'is_primary', title: '主 IP', width: 90 },
  { colKey: 'created_at_display', title: '添加时间', width: 180 },
  { colKey: 'ip_action', title: '操作', width: 90 },
];
const chartWidth = 900;
const chartHeight = 220;

const assetForm = reactive({
  hostname: '', ip: '', asset_id: '', sn: '', os_name: '', os_kernel: '',
  maintainer: '', maintainer_bak: '', business_level1: '', department: '', cluster_id: 0,
});

const packageColumns = [
  { colKey: 'name', title: '包名', width: 220 },
  { colKey: 'version', title: '版本', width: 150 },
  { colKey: 'release', title: 'Release', width: 130 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'source', title: '来源', width: 80 },
];
const patchColumns = [
  { colKey: 'name', title: '模块', width: 220 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'size', title: '大小', width: 100 },
  { colKey: 'load_count', title: '加载次数', width: 90 },
  { colKey: 'dependencies', title: '依赖', ellipsis: true },
  { colKey: 'offset', title: '偏移', width: 120 },
];
const argColumns = [
  { colKey: 'name', title: '参数', width: 220 },
  { colKey: 'value', title: '值', ellipsis: true },
];
const pluginColumns = [
  { colKey: 'name', title: '插件', width: 170 },
  { colKey: 'version', title: '版本', width: 100 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'enabled', title: '启用', width: 80 },
  { colKey: 'cron', title: '调度', width: 150 },
  { colKey: 'last_run', title: '最近运行', width: 160 },
  { colKey: 'last_message', title: '最近结果', ellipsis: true },
  { colKey: 'action', title: '操作', width: 180 },
];
const latestColumns = [
  { colKey: 'metric', title: '指标', width: 200 },
  { colKey: 'value_display', title: '最新值', width: 140 },
  { colKey: 'ts_display', title: '时间', width: 180 },
];
const opsColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'action', title: '动作', width: 140 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'created_at_display', title: '创建时间', width: 170 },
];
const commandColumns = [
  { colKey: 'command_title', title: '命令', width: 180 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'exit_code', title: '退出码', width: 90 },
  { colKey: 'command_line', title: '命令行', ellipsis: true },
  { colKey: 'created_at_display', title: '时间', width: 170 },
];

const clusterName = computed(() =>
  clusters.value.find((item) => item.id === agent.value?.cluster_id)?.name || '-');
const latestRows = computed(() =>
  latest.value.map((row, index) => ({
    row_key: `${row.metric}-${index}`,
    ...row,
    value_display: row.value.toFixed(2),
    ts_display: formatTime(row.ts),
  })),
);
const pluginNameOptions = computed(() => {
  const names = new Set(pluginGroups.value.map((item) => item.plugin));
  return Array.from(names).sort();
});
const pluginGroupOptions = computed(() =>
  pluginGroups.value.filter((item) => item.plugin === pluginName.value).map((item) => item.group_name).sort());
const pluginDataColumns = [
  { colKey: 'group_name', title: '分组', width: 140 },
  { colKey: 'metric_name', title: '指标', width: 220 },
  { colKey: 'value_display', title: '值', ellipsis: true },
  { colKey: 'tags_display', title: '标签', ellipsis: true, width: 320 },
  { colKey: 'ts_display', title: '采集时间', width: 180 },
];
const pluginRows = computed(() =>
  pluginRowsRaw.value.map((row) => ({
    ...row,
    value_display: row.num_value !== undefined && row.num_value !== null
      ? String(row.num_value)
      : (row.str_value || '-'),
    tags_display: formatPluginTags(row.tags),
    ts_display: formatTime(row.ts),
  })),
);
const points = computed(() => {
  if (samples.value.length === 0) return '';
  const values = samples.value.map((item) => item.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return samples.value
    .map((item, index) => {
      const x = (index / Math.max(samples.value.length - 1, 1)) * chartWidth;
      const y = chartHeight - ((item.value - min) / span) * (chartHeight - 20) - 10;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
});

function formatKB(value: number) {
  if (!value) return '-';
  const gb = value / 1024 / 1024;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(value / 1024).toFixed(0)} MB`;
}
function pluginStatusTheme(status: string) {
  if (status === 'running') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'disabled') return 'default';
  return 'primary';
}
function pluginStatusLabel(status: string) {
  switch (status) {
    case 'running': return '运行中';
    case 'idle': return '空闲';
    case 'failed': return '失败';
    case 'disabled': return '已禁用';
    case 'installed': return '仅安装';
    default: return status || '-';
  }
}
function opsStatusTheme(status: string) {
  if (status === 'success' || status === 'online') return 'success';
  if (status === 'failed' || status === 'timeout') return 'danger';
  if (status === 'running') return 'primary';
  return 'default';
}
function back() {
  router.push('/manage/instances');
}

async function loadAgent() {
  const data = await instanceApi.get(agentId);
  agent.value = data.agent;
  Object.assign(assetForm, {
    hostname: data.agent.hostname, ip: data.agent.ip, asset_id: data.agent.asset_id,
    sn: data.agent.sn, os_name: data.agent.os_name, os_kernel: data.agent.os_kernel,
    maintainer: data.agent.maintainer, maintainer_bak: data.agent.maintainer_bak,
    business_level1: data.agent.business_level1, department: data.agent.department,
    cluster_id: data.agent.cluster_id || 0,
  });
  const clusterData = await instanceApi.listClusters(data.agent.project_id);
  clusters.value = clusterData.list || [];
}
async function loadInventory() {
  inventory.value = await instanceApi.inventory(agentId);
  packages.value = inventory.value.packages || [];
  plugins.value = inventory.value.plugins || [];
}
async function loadPackages() {
  const data = await instanceApi.packages(agentId, packageKeyword.value || undefined);
  packages.value = data.list || [];
}
function formatPluginTags(raw: string) {
  if (!raw) return '-';
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return Object.entries(parsed).map(([key, value]) => `${key}=${value}`).join('，') || '-';
  } catch {
    return raw;
  }
}
async function loadPluginGroups() {
  const data = await instanceApi.pluginGroups(agentId);
  pluginGroups.value = data.list || [];
  if (pluginGroups.value.length === 0) {
    pluginRowsRaw.value = [];
    return;
  }
  if (!pluginName.value || !pluginNameOptions.value.includes(pluginName.value)) {
    pluginName.value = pluginNameOptions.value.includes('sysinfo_collector')
      ? 'sysinfo_collector'
      : pluginNameOptions.value[0];
  }
  if (!pluginGroup.value || !pluginGroupOptions.value.includes(pluginGroup.value)) {
    pluginGroup.value = pluginGroupOptions.value[0] || '';
  }
  await loadPluginData();
}
function onPluginChange() {
  pluginGroup.value = pluginGroupOptions.value[0] || '';
  loadPluginData();
}
async function loadPluginData() {
  if (!pluginName.value) return;
  try {
    const data = await instanceApi.pluginData(agentId, {
      plugin: pluginName.value,
      group: pluginGroup.value || undefined,
      keyword: pluginKeyword.value || undefined,
      latest: pluginLatest.value,
      limit: 2000,
    });
    pluginRowsRaw.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载插件数据失败');
  }
}
async function loadIPs() {
  try {
    const data = await instanceApi.listIPs(agentId);
    ipRows.value = (data.list || []).map((row) => ({
      ...row, created_at_display: formatTime(row.created_at),
    }));
  } catch {
    ipRows.value = [];
  }
}
async function addIP() {
  const ip = ipInput.value.trim();
  if (!ip) return;
  try {
    await instanceApi.addIP(agentId, { ip, is_primary: ipPrimary.value });
    ipInput.value = '';
    ipPrimary.value = false;
    await loadIPs();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '添加 IP 失败');
  }
}
async function removeIP(row: { id: number }) {
  try {
    await instanceApi.removeIP(agentId, row.id);
    await loadIPs();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除 IP 失败');
  }
}
async function loadMetrics() {
  if (!agent.value) return;
  const [namesData, latestData] = await Promise.all([
    metricApi.names(agent.value.project_id),
    metricApi.latest(agentId),
  ]);
  metricNames.value = namesData.list || [];
  latest.value = latestData.list || [];
  if (!metricNames.value.includes(metric.value) && metricNames.value.length) {
    metric.value = metricNames.value[0];
  }
  await loadMetricSamples();
}
function rangeSeconds() {
  switch (range.value) {
    case '15m': return 900;
    case '6h': return 21600;
    case '24h': return 86400;
    default: return 3600;
  }
}
async function loadMetricSamples() {
  if (!agent.value || !metric.value) return;
  const to = Math.floor(Date.now() / 1000);
  const data = await metricApi.query(agent.value.project_id, {
    agent_id: agentId,
    metric: metric.value,
    from: to - rangeSeconds(),
    to,
    limit: 2000,
  });
  samples.value = data.list || [];
}
async function loadOps() {
  if (!agent.value) return;
  const data = await opsApi.list(agent.value.project_id, { page: 1, page_size: 20, agent_id: agentId });
  opsTasks.value = (data.list || []).map((row) => ({
    ...row,
    created_at_display: formatTime(row.created_at),
  }));
}
async function loadCommands() {
  if (!agent.value) return;
  const data = await commandApi.listActions(agent.value.project_id, {
    page: 1, page_size: 20, agent_id: agentId,
  });
  commandActions.value = (data.list || []).map((row) => ({
    ...row,
    created_at_display: formatTime(row.created_at),
  }));
}
async function reloadAll() {
  loading.value = true;
  try {
    await loadAgent();
    await Promise.all([loadInventory(), loadMetrics(), loadOps(), loadCommands(), loadPluginGroups(), loadIPs()]);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载实例失败');
  } finally {
    loading.value = false;
  }
}
async function saveAsset() {
  saving.value = true;
  try {
    await instanceApi.updateAsset(agentId, { ...assetForm });
    MessagePlugin.success('已保存');
    await loadAgent();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
async function waitPluginTask(task?: OpsTask): Promise<OpsTask | null> {
  if (!task?.id) return null;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    try {
      const data = await opsApi.get(task.id);
      if (['success', 'failed', 'partial_success', 'canceled'].includes(data.task.status)) {
        return data.task;
      }
    } catch {
      // 继续轮询，最终由超时兜底。
    }
  }
  return null;
}

async function pluginAct(row: InventoryPlugin, action: string) {
  try {
    const data = await instanceApi.pluginAction(agentId, row.name, action);
    MessagePlugin.info(`已下发运维任务 #${data.task?.id || ''}`);
    const done = await waitPluginTask(data.task);
    if (done?.status === 'failed') {
      MessagePlugin.warning(`任务 #${done.id} 执行失败，请查看运维任务详情`);
    } else if (done) {
      MessagePlugin.success(`任务 #${done.id} 已完成`);
    }
    await loadInventory();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下发失败');
  }
}

onMounted(async () => {
  if (!agentId) return;
  await reloadAll();
});
</script>

<style scoped>
.detail-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.detail-host {
  font-weight: 600;
}
.detail-muted {
  color: #8a8a8a;
  font-size: 12px;
}
</style>