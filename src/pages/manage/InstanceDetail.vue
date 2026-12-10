<template>
  <!-- 主机详情：复刻原版 detail.vue 三 Tab（主机信息[锚点分区]/整机监控/命令助手），
       tab 同步到 query；数据逻辑沿用 REST 版实现。 -->
  <div v-if="agent" class="page-container detail-page">
    <div class="detail-header">
      <div class="detail-header__left">
        <t-button variant="text" shape="square" @click="back">
          <template #icon><t-icon name="chevron-left" /></template>
        </t-button>
        <span class="detail-ip">{{ agent.ip || '-' }}</span>
        <span class="detail-host">{{ agent.hostname || '' }}</span>
        <StatusText :status="agentStatusOf(agent)" />
        <t-tag v-if="agent.status === 'blocked'" theme="danger" light>已封禁</t-tag>
      </div>
      <t-button variant="outline" :loading="loading" @click="reloadAll">刷新</t-button>
    </div>

    <t-tabs v-model="tabValue" @change="onTabChange">
      <t-tab-panel value="0" :label="`${TERMS.INSTANCE}信息`">
        <div class="detail-body">
          <div class="detail-scroll" ref="scrollDivRef">
            <CardInfo card-title="基础信息" id="basic">
              <div class="flex-info-group">
                <div class="flex-info"><span class="info-label">IP</span><span class="info-value">{{ agent.ip || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">所属环境</span><span class="info-value">{{ clusterName }}</span></div>
                <div class="flex-info"><span class="info-label">发行版</span><span class="info-value">{{ agent.os_name || agent.os_family || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">内核</span><span class="info-value">{{ agent.os_kernel || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">UUID</span><span class="info-value">{{ agent.agent_uuid || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">设备类型</span><span class="info-value">{{ deviceTypeText }}</span></div>
                <div class="flex-info"><span class="info-label">架构</span><span class="info-value">{{ agent.arch || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">CPU</span><span class="info-value">{{ agent.cpu_count || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">内存</span><span class="info-value">{{ formatKB(agent.memory_kb) }}</span></div>
                <div class="flex-info"><span class="info-label">磁盘</span><span class="info-value">{{ formatKB(agent.disk_kb) }}</span></div>
                <div class="flex-info"><span class="info-label">Agent 状态</span><span class="info-value"><StatusText :status="agentStatusOf(agent)" /></span></div>
                <div class="flex-info"><span class="info-label">Agent 版本</span><span class="info-value">{{ agent.agent_version || '--' }}</span></div>
                <div class="flex-info"><span class="info-label">最近心跳</span><span class="info-value">{{ formatTime(agent.last_seen_at) }}</span></div>
                <div class="flex-info"><span class="info-label">MAC</span><span class="info-value">{{ agent.mac || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">固资</span><span class="info-value">{{ agent.asset_id || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">负责人</span><span class="info-value">{{ agent.maintainer || '-' }}</span></div>
              </div>
            </CardInfo>

            <CardInfo card-title="资产信息" id="asset">
              <t-form :data="assetForm" label-align="top">
                <div class="detail-form-grid">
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
                  <t-form-item label="环境">
                    <t-select v-model="assetForm.cluster_id" clearable>
                      <t-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name" />
                    </t-select>
                  </t-form-item>
                </div>
                <t-button theme="primary" :loading="saving" @click="saveAsset">保存资产信息</t-button>
              </t-form>
              <t-divider>多 IP 映射</t-divider>
              <div class="detail-toolbar">
                <t-input v-model="ipInput" placeholder="附加 IP" style="width: 220px" @enter="addIP" />
                <t-checkbox v-model="ipPrimary">主 IP</t-checkbox>
                <t-button variant="outline" @click="addIP">添加</t-button>
              </div>
              <t-table row-key="id" size="small" :data="ipRows" :columns="ipColumns">
                <template #ip_action="{ row }">
                  <t-link theme="danger" @click="removeIP(row)">删除</t-link>
                </template>
              </t-table>
            </CardInfo>

            <CardInfo card-title="用户" id="users">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.users?.length || 0 }} 个账号（最近登录取自宿主 lastlog；没有登录记录的账号显示「从未登录」）</span>
              </div>
              <t-empty v-if="!inventory?.users?.length" title="暂无用户数据（agent 需为上报资产的新版本）" />
              <t-table v-else row-key="id" size="small" :data="inventory.users" :columns="userColumns" max-height="400">
                <template #last_login="{ row }">{{ userLastLogin(row) }}</template>
              </t-table>
            </CardInfo>

            <CardInfo card-title="网卡" id="nics">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.nics?.length || 0 }} 块网卡</span>
              </div>
              <t-empty v-if="!inventory?.nics?.length" title="暂无网卡数据（agent 需为上报资产的新版本）" />
              <t-table v-else row-key="id" size="small" :data="inventory.nics" :columns="nicColumns" max-height="400">
                <template #state="{ row }">
                  <t-tag :theme="row.state === 'up' ? 'success' : 'default'" light>{{ row.state === 'up' ? 'up' : 'down' }}</t-tag>
                </template>
                <template #mac="{ row }">{{ row.mac || '-' }}</template>
                <template #ips="{ row }">{{ row.ips || '-' }}</template>
              </t-table>
            </CardInfo>

            <CardInfo card-title="PCI" id="pci">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.pci?.length || 0 }} 个设备（无 lspci 时读 /sys/bus/pci，只显示类别与厂商:设备 ID）</span>
              </div>
              <t-empty v-if="!inventory?.pci?.length" title="暂无 PCI 数据（lspci 与 /sys/bus/pci 都取不到，或 agent 未上报）" />
              <t-table v-else row-key="id" size="small" :data="inventory.pci" :columns="pciColumns" max-height="400" />
            </CardInfo>

            <CardInfo card-title="磁盘" id="disks">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.disks?.length || 0 }} 个挂载点</span>
              </div>
              <t-empty v-if="!inventory?.disks?.length" title="暂无磁盘数据（agent 需为上报资产的新版本）" />
              <t-table v-else row-key="id" size="small" :data="inventory.disks" :columns="diskColumns" max-height="400">
                <template #total_bytes="{ row }">{{ formatBytes(row.total_bytes) }}</template>
                <template #used_bytes="{ row }">{{ formatBytes(row.used_bytes) }}</template>
                <template #avail_bytes="{ row }">{{ formatBytes(row.avail_bytes) }}</template>
                <template #usage="{ row }">{{ diskUsage(row) }}</template>
              </t-table>
            </CardInfo>

            <CardInfo card-title="软件包" id="packages">
              <div class="detail-toolbar">
                <t-input v-model="packageKeyword" placeholder="请输入包名" clearable style="width: 240px" @enter="loadPackages" />
                <t-button variant="outline" @click="loadPackages">查询</t-button>
                <span class="detail-muted">共 {{ packages.length }} 个包</span>
              </div>
              <t-table row-key="id" size="small" :data="packages" :columns="packageColumns" max-height="400" />
            </CardInfo>

            <CardInfo card-title="系统信息" id="sysinfo">
              <t-collapse default-value="mods">
                <t-collapse-panel value="mods" :header="`内核模块（${inventory?.patches?.length || 0}）`">
                  <t-table row-key="id" size="small" :data="inventory?.patches || []" :columns="patchColumns" />
                </t-collapse-panel>
                <t-collapse-panel value="args" :header="`内核参数（${inventory?.system_args?.length || 0}）`">
                  <t-table row-key="id" size="small" :data="inventory?.system_args || []" :columns="argColumns" />
                </t-collapse-panel>
                <t-collapse-panel value="sysinfo" header="插件采集数据">
                  <div class="detail-toolbar">
                    <t-select v-model="pluginName" style="width: 190px" @change="onPluginChange">
                      <t-option v-for="name in pluginNameOptions" :key="name" :value="name" :label="name" />
                    </t-select>
                    <t-select v-model="pluginGroup" style="width: 190px" @change="loadPluginData">
                      <t-option v-for="group in pluginGroupOptions" :key="group" :value="group" :label="group" />
                    </t-select>
                    <t-input v-model="pluginKeyword" placeholder="指标名 / 值" clearable style="width: 200px" @enter="loadPluginData" />
                    <t-checkbox v-model="pluginLatest">仅最新</t-checkbox>
                    <t-button variant="outline" @click="loadPluginData">查询</t-button>
                  </div>
                  <t-empty v-if="pluginGroups.length === 0" title="暂无插件数据（确认 sysinfo-collector / os-monitor 插件已启用）" />
                  <t-table v-else row-key="id" size="small" :data="pluginRows" :columns="pluginDataColumns" max-height="360" />
                </t-collapse-panel>
              </t-collapse>
            </CardInfo>

            <CardInfo card-title="插件管理" id="plugins">
              <div class="detail-toolbar">
                <span class="detail-muted">启用/禁用/运行通过运维任务下发，agent 需开启 enable_ops 与 allow_plugin_management。</span>
              </div>
              <t-table row-key="id" size="small" :data="plugins" :columns="pluginColumns">
                <template #status="{ row }">
                  <t-tag :theme="pluginStatusTheme(row.status)" light>{{ pluginStatusLabel(row.status) }}</t-tag>
                </template>
                <template #enabled="{ row }">{{ row.enabled ? '启用' : '禁用' }}</template>
                <template #last_run="{ row }">{{ formatTime(row.last_run_at) }}</template>
                <template #action="{ row }">
                  <t-space size="8px" separator="|">
                    <t-link theme="primary" @click="pluginAct(row, 'run')">运行</t-link>
                    <t-link v-if="row.running" theme="warning" @click="pluginAct(row, 'stop')">停止</t-link>
                    <t-link v-if="row.enabled" theme="warning" @click="pluginAct(row, 'disable')">禁用</t-link>
                    <t-link v-else theme="primary" @click="pluginAct(row, 'enable')">启用</t-link>
                  </t-space>
                </template>
              </t-table>
            </CardInfo>
          </div>
          <div class="detail-anchor">
            <t-anchor container=".detail-scroll" @click="(e: MouseEvent) => e.preventDefault()">
              <t-anchor-item href="#basic" title="基础信息" />
              <t-anchor-item href="#asset" title="资产信息" />
              <t-anchor-item href="#users" title="用户" />
              <t-anchor-item href="#nics" title="网卡" />
              <t-anchor-item href="#pci" title="PCI" />
              <t-anchor-item href="#disks" title="磁盘" />
              <t-anchor-item href="#packages" title="软件包" />
              <t-anchor-item href="#sysinfo" title="系统信息" />
              <t-anchor-item href="#plugins" title="插件管理" />
            </t-anchor>
          </div>
        </div>
      </t-tab-panel>

      <t-tab-panel value="1" label="整机监控">
        <div class="detail-toolbar">
          <t-select v-model="metric" style="width: 220px" placeholder="选择指标" @change="loadMetricSamples">
            <t-option v-for="name in metricNames" :key="name" :value="name" :label="name" />
          </t-select>
          <t-radio-group v-model="range" variant="default-filled" @change="loadMetricSamples">
            <t-radio-button value="15m">15分钟</t-radio-button>
            <t-radio-button value="1h">1小时</t-radio-button>
            <t-radio-button value="6h">6小时</t-radio-button>
            <t-radio-button value="24h">24小时</t-radio-button>
          </t-radio-group>
          <t-button variant="outline" @click="loadMetrics">刷新</t-button>
        </div>
        <div class="detail-chart">
          <svg :viewBox="`0 0 ${chartWidth} ${chartHeight}`" preserveAspectRatio="none">
            <polyline :points="points" fill="none" stroke="#0052d9" stroke-width="2" />
          </svg>
          <div class="detail-chart-axis">
            <span>{{ samples[0] ? formatTime(samples[0].ts) : '' }}</span>
            <span>{{ samples[samples.length - 1] ? formatTime(samples[samples.length - 1].ts) : '' }}</span>
          </div>
        </div>
        <t-table row-key="row_key" size="small" :data="latestRows" :columns="latestColumns" />
      </t-tab-panel>

      <t-tab-panel value="5" label="命令助手">
        <CardInfo card-title="执行记录">
          <t-table row-key="id" size="small" :data="commandActions" :columns="commandColumns">
            <template #status="{ row }">
              <t-tag :theme="opsStatusTheme(row.status)" light>{{ row.status }}</t-tag>
            </template>
          </t-table>
        </CardInfo>
        <CardInfo card-title="运维任务">
          <t-table row-key="id" size="small" :data="opsTasks" :columns="opsColumns">
            <template #status="{ row }">
              <t-tag :theme="opsStatusTheme(row.status)" light>{{ row.status }}</t-tag>
            </template>
          </t-table>
        </CardInfo>
      </t-tab-panel>
    </t-tabs>
  </div>

  <div v-else class="page-container">
    <t-loading :loading="loading" size="small" />
    <t-empty v-if="!loading" title="主机不存在或无权限" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { usePublishSelection } from '@/manage/pageContext';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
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
import { formatBytes, formatTime } from '@/manage/format';
import { TERMS, agentStatusOf, deviceTypeLabel } from '@/manage/terms';
import StatusText from '@/manage/components/StatusText.vue';
import CardInfo from '@/manage/components/CardInfo.vue';

const route = useRoute();
const router = useRouter();
const agentId = Number(route.params.id || 0);
const agent = ref<Agent | null>(null);

// 页面上下文：AI 要知道"用户正看着哪台机器"，而不只是路由路径。
usePublishSelection(() => {
  const a = agent.value;
  if (!a) return null;
  return {
    kind: '主机详情',
    name: a.hostname,
    ip: a.ip,
    status: a.status,
    os: a.os_name,
    arch: a.arch,
    project_id: a.project_id,
  };
});
const clusters = ref<Cluster[]>([]);
// tab 与原 /ipDetail?tab= 口径一致：0=主机信息 1=整机监控 5=命令助手
const tabValue = ref(['1', '4'].includes(String(route.query.tab)) ? '1' : String(route.query.tab) === '5' ? '5' : '0');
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

function onTabChange(value: string | number) {
  router.replace({ path: route.path, query: { ...route.query, tab: String(value) } });
}

const assetForm = reactive({
  hostname: '', ip: '', asset_id: '', sn: '', os_name: '', os_kernel: '',
  maintainer: '', maintainer_bak: '', business_level1: '', department: '', cluster_id: 0,
});

// 主机资产四类列定义（对齐原版主机详情的用户 / 网卡 / PCI / 磁盘页签）。
const userColumns = [
  { colKey: 'name', title: '用户名', width: 160 },
  { colKey: 'uid', title: 'UID', width: 80 },
  { colKey: 'gid', title: 'GID', width: 80 },
  { colKey: 'group', title: '主组', width: 120, ellipsis: true },
  { colKey: 'home', title: '家目录', width: 200, ellipsis: true },
  { colKey: 'shell', title: 'Shell', width: 160, ellipsis: true },
  { colKey: 'last_login', title: '最近登录', ellipsis: true },
];
const nicColumns = [
  { colKey: 'name', title: '网卡', width: 140 },
  { colKey: 'mac', title: 'MAC', width: 180 },
  { colKey: 'state', title: '状态', width: 90 },
  { colKey: 'mtu', title: 'MTU', width: 90 },
  { colKey: 'ips', title: 'IP 地址', ellipsis: true },
];
const pciColumns = [
  { colKey: 'slot', title: '编号', width: 120 },
  { colKey: 'type', title: '设备类型', width: 220, ellipsis: true },
  { colKey: 'vendor', title: '厂商 / 描述', ellipsis: true },
];
const diskColumns = [
  { colKey: 'mount_point', title: '挂载点', width: 200, ellipsis: true },
  { colKey: 'device', title: '设备', width: 200, ellipsis: true },
  { colKey: 'filesystem', title: '文件系统', width: 110 },
  { colKey: 'total_bytes', title: '总大小', width: 110 },
  { colKey: 'used_bytes', title: '已用', width: 110 },
  { colKey: 'avail_bytes', title: '剩余', width: 110 },
  { colKey: 'usage', title: '使用率', width: 100 },
];

function userLastLogin(row: { last_login?: string }): string {
  // 卡片说明承诺「没有登录记录显示从未登录」，此前这里返回「未知」，两处对不上。
  const raw = String(row.last_login || '').trim();
  return raw === '' || raw === '-' ? '从未登录' : raw;
}

function diskUsage(row: { total_bytes?: number; used_bytes?: number }): string {
  const total = Number(row.total_bytes || 0);
  if (total <= 0) return '-';
  return `${Math.round((Number(row.used_bytes || 0) / total) * 100)}%`;
}

const packageColumns = [
  { colKey: 'name', title: '包名', width: 260 },
  { colKey: 'version', title: '版本', width: 160 },
  { colKey: 'release', title: 'Release', width: 130 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
];
const patchColumns = [
  { colKey: 'name', title: '模块', width: 220 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'size', title: '大小', width: 100 },
  { colKey: 'load_count', title: '使用数', width: 90 },
  { colKey: 'dependencies', title: '下游模块', ellipsis: true },
  { colKey: 'offset', title: '偏移地址', width: 120 },
];
const argColumns = [
  { colKey: 'name', title: '参数名', width: 280 },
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
// 映射统一在 @/manage/terms，避免与主机列表两处文案漂移。
const deviceTypeText = computed(() => deviceTypeLabel(agent.value?.server_sub_type));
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
  if (status === 'success' || status === 'online' || status === 'completed') return 'success';
  if (status === 'failed' || status === 'timeout') return 'danger';
  if (status === 'running') return 'primary';
  return 'default';
}
function back() {
  router.push({ path: '/manage/instances', query: route.query.project_id ? { project_id: route.query.project_id } : {} });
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
    notifyError(error, '加载插件数据失败');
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
    notifyError(error, '添加 IP 失败');
  }
}
async function removeIP(row: { id: number }) {
  try {
    await instanceApi.removeIP(agentId, row.id);
    await loadIPs();
  } catch (error: any) {
    notifyError(error, '删除 IP 失败');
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
    notifyError(error, '加载主机详情失败');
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
    notifyError(error, '保存失败');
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
    notifyError(error, '下发失败');
  }
}

watch(tabValue, (value) => {
  if (String(value) === '1' && samples.value.length === 0) loadMetrics().catch(() => {});
});

onMounted(async () => {
  if (!agentId) return;
  await reloadAll();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0 12px;

  &__left {
    display: flex;
    gap: 10px;
    align-items: center;
  }
}

.detail-ip {
  padding: 2px 12px;
  color: #003cab;
  font-size: 15px;
  font-weight: 600;
  background: #e0ebff;
  border-radius: 3px;
}

.detail-host {
  font-size: 16px;
  font-weight: 600;
}

.detail-body {
  display: flex;
  gap: 16px;
  margin-top: 4px;
}

.detail-scroll {
  flex: 1;
  min-width: 0;
  height: calc(100vh - 280px);
  overflow-y: auto;
}

.detail-anchor {
  flex-shrink: 0;
  width: 130px;

  :deep(.t-anchor__item) {
    font-size: 13px;
  }
}

.detail-toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 10px;
}

.detail-muted {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.detail-form-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0 16px;
  margin-bottom: 8px;
}

.detail-chart {
  margin-bottom: 12px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  svg {
    display: block;
    width: 100%;
    height: 220px;
  }

  &-axis {
    display: flex;
    justify-content: space-between;
    padding: 4px 12px;
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }
}
</style>
