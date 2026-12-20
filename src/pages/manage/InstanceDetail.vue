<template>
  <!-- 主机详情：复刻原版 detail.vue 三 Tab（主机信息[锚点分区]/整机监控/命令助手），
       tab 同步到 query；数据逻辑沿用 REST 版实现。 -->
  <div v-if="agent" class="page-container detail-page">
    <div class="detail-header">
      <div class="detail-header__left">
        <el-button text  @click="back">
          <template #icon><MIcon name="chevron-left"/></template>
        </el-button>
        <span class="detail-ip">{{ agent.ip || '-' }}</span>
        <span class="detail-host">{{ agent.hostname || '' }}</span>
        <StatusText :status="agentStatusOf(agent)" />
        <el-tag v-if="agent.status === 'blocked'" type="danger" light>已封禁</el-tag>
      </div>
      <el-button plain :loading="loading" @click="reloadAll">刷新</el-button>
    </div>

    <el-tabs v-model="tabValue" @change="onTabChange">
      <el-tab-pane name="0"  :label="`${TERMS.INSTANCE}信息`">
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
                <div class="flex-info">
                  <span class="info-label">Agent 版本</span>
                  <span class="info-value">
                    {{ agent.agent_version || '--' }}
                    <!-- 版本漂移角标（issue #13 判据 1/2）：低版本红标、落后推荐黄标 -->
                    <el-tag v-if="agentCommandChannelBad" type="danger" effect="light" size="small">命令通道不可用</el-tag>
                    <el-tag v-else-if="agentVersionLagging" type="warning" effect="light" size="small">落后</el-tag>
                  </span>
                </div>
                <div class="flex-info"><span class="info-label">最近心跳</span><span class="info-value">{{ formatTime(agent.last_seen_at) }}</span></div>
                <div class="flex-info"><span class="info-label">MAC</span><span class="info-value">{{ agent.mac || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">固资</span><span class="info-value">{{ agent.asset_id || '-' }}</span></div>
                <div class="flex-info"><span class="info-label">负责人</span><span class="info-value">{{ agent.maintainer || '-' }}</span></div>
              </div>
            </CardInfo>

            <AssetContextPanel v-if="agent.project_id && agent.id === Number(route.params.id)" id="ownership"
              :key="agent.id" :agent="agent.id" :project="agent.project_id" :resource="agent.agent_uuid"
              :host="agent.hostname || agent.ip" />

            <!-- 能力矩阵（issue #13 判据 2）：下发前先看这台节点能不能领任务，避免误下发等超时 -->
            <CardInfo card-title="Agent 能力" id="capability">
              <p class="detail-capability__tip">
                按版本号的前端判定；推荐版本取自控制面升级清单{{ releaseLatest ? `（${releaseLatest}）` : '（未配置，落后判定暂不可用）' }}。
                服务端能力门禁生效前，命令/运维下发请先核对下表。
              </p>
              <MTable row-key="key" size="small" :data="capabilityRows" :columns="capabilityColumns" :bordered="false">
                <template #state="{ row }">
                  <el-tag :type="CAPABILITY_THEME[row.state]" light>{{ CAPABILITY_LABEL[row.state] }}</el-tag>
                </template>
                <template #note="{ row }">
                  <span class="detail-capability__note">{{ row.note }}</span>
                </template>
              </MTable>
            </CardInfo>

            <CardInfo card-title="资产信息" id="asset">
              <el-form :model="assetForm" label-position="top">
                <div class="detail-form-grid">
                  <el-form-item label="主机名"><el-input v-model="assetForm.hostname"/></el-form-item>
                  <el-form-item label="IP"><el-input v-model="assetForm.ip"/></el-form-item>
                  <el-form-item label="固资"><el-input v-model="assetForm.asset_id"/></el-form-item>
                  <el-form-item label="SN"><el-input v-model="assetForm.sn"/></el-form-item>
                  <el-form-item label="操作系统"><el-input v-model="assetForm.os_name"/></el-form-item>
                  <el-form-item label="内核"><el-input v-model="assetForm.os_kernel"/></el-form-item>
                  <el-form-item label="负责人"><el-input v-model="assetForm.maintainer"/></el-form-item>
                  <el-form-item label="备负责人"><el-input v-model="assetForm.maintainer_bak"/></el-form-item>
                  <el-form-item label="业务线"><el-input v-model="assetForm.business_level1"/></el-form-item>
                  <el-form-item label="部门"><el-input v-model="assetForm.department"/></el-form-item>
                  <el-form-item label="环境">
                    <el-select v-model="assetForm.cluster_id" clearable>
                      <el-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name"/>
                    </el-select>
                  </el-form-item>
                </div>
                <el-button type="primary" :loading="saving" @click="saveAsset">保存资产信息</el-button>
              </el-form>
              <el-divider>多 IP 映射</el-divider>
              <div class="detail-toolbar">
                <el-input v-model="ipInput" placeholder="附加 IP" style="width: 220px" @enter="addIP"/>
                <el-checkbox v-model="ipPrimary">主 IP</el-checkbox>
                <el-button plain @click="addIP">添加</el-button>
              </div>
              <MTable row-key="id" size="small" :data="ipRows" :columns="ipColumns">
                <template #ip_action="{ row }">
                  <el-link underline="never" type="danger" @click="removeIP(row)">删除</el-link>
                </template>
              </MTable>
            </CardInfo>

            <CardInfo card-title="用户" id="users">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.users?.length || 0 }} 个账号（最近登录取自宿主 lastlog；没有登录记录的账号显示「从未登录」）</span>
              </div>
              <el-empty v-if="!inventory?.users?.length" description="暂无用户数据（agent 需为上报资产的新版本）"/>
              <MTable v-else row-key="id" size="small" :data="inventory.users" :columns="userColumns" max-height="400">
                <template #last_login="{ row }">{{ userLastLogin(row) }}</template>
              </MTable>
            </CardInfo>

            <CardInfo card-title="网卡" id="nics">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.nics?.length || 0 }} 块网卡</span>
              </div>
              <el-empty v-if="!inventory?.nics?.length" description="暂无网卡数据（agent 需为上报资产的新版本）"/>
              <MTable v-else row-key="id" size="small" :data="inventory.nics" :columns="nicColumns" max-height="400">
                <template #state="{ row }">
                  <el-tag :type="row.state === 'up' ? 'success' : 'info'" light>{{ nicStateLabel(row.state) }}</el-tag>
                </template>
                <template #mac="{ row }">{{ row.mac || '-' }}</template>
                <template #ips="{ row }">{{ row.ips || '-' }}</template>
              </MTable>
            </CardInfo>

            <CardInfo card-title="PCI" id="pci">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.pci?.length || 0 }} 个设备（无 lspci 时读 /sys/bus/pci，只显示类别与厂商:设备 ID）</span>
              </div>
              <el-empty v-if="!inventory?.pci?.length" description="暂无 PCI 数据（lspci 与 /sys/bus/pci 都取不到，或 agent 未上报）"/>
              <MTable v-else row-key="id" size="small" :data="inventory.pci" :columns="pciColumns" max-height="400">
                <template #type="{ row }">{{ pciDeviceClassLabel(row.type) }}</template>
              </MTable>
            </CardInfo>

            <CardInfo card-title="磁盘" id="disks">
              <div class="detail-toolbar">
                <span class="detail-muted">共 {{ inventory?.disks?.length || 0 }} 个挂载点</span>
              </div>
              <el-empty v-if="!inventory?.disks?.length" description="暂无磁盘数据（agent 需为上报资产的新版本）"/>
              <MTable v-else row-key="id" size="small" :data="inventory.disks" :columns="diskColumns" max-height="400">
                <template #total_bytes="{ row }">{{ formatBytes(row.total_bytes) }}</template>
                <template #used_bytes="{ row }">{{ formatBytes(row.used_bytes) }}</template>
                <template #avail_bytes="{ row }">{{ formatBytes(row.avail_bytes) }}</template>
                <template #usage="{ row }">{{ diskUsage(row) }}</template>
              </MTable>
            </CardInfo>

            <CardInfo card-title="软件包" id="packages">
              <div class="detail-toolbar">
                <el-input v-model="packageKeyword" placeholder="搜索包名 / 版本 / 架构" clearable style="width: 260px"/>
                <span class="detail-muted">
                  共 {{ packageTotal }} 个包<template v-if="filteredPackages.length !== packageTotal">，匹配 {{ filteredPackages.length }} 个</template>
                </span>
              </div>
              <el-empty v-if="!filteredPackages.length" description="没有匹配的软件包（换个关键字试试）"/>
              <MTable v-else row-key="id" size="small" :data="pagedPackages" :columns="packageColumns"/>
              <el-pagination
                v-if="filteredPackages.length > packagePageSize"
                v-model="packagePage"
                v-model:page-size="packagePageSize"
                :total="filteredPackages.length"
                :page-size-options="[50, 100, 200]"
                style="margin-top: 12px; justify-content: flex-end"/>
            </CardInfo>

            <CardInfo card-title="系统信息" id="sysinfo">
              <el-collapse :model="['mods']">
                <el-collapse-item name="mods"  :title="`内核模块（${inventory?.patches?.length || 0}）`">
                  <MTable row-key="id" size="small" :data="inventory?.patches || []" :columns="patchColumns">
                    <template #status="{ row }">{{ moduleStatusLabel(row.status) }}</template>
                  </MTable>
                </el-collapse-item>
                <el-collapse-item name="args"  :title="`内核参数（${inventory?.system_args?.length || 0}）`">
                  <MTable row-key="id" size="small" :data="inventory?.system_args || []" :columns="argColumns"/>
                </el-collapse-item>
                <el-collapse-item name="sysinfo"  title="插件采集数据">
                  <div class="detail-toolbar">
                    <el-select v-model="pluginName" style="width: 190px" @change="onPluginChange">
                      <el-option v-for="name in pluginNameOptions" :key="name" :value="name" :label="name"/>
                    </el-select>
                    <el-select v-model="pluginGroup" style="width: 190px" @change="loadPluginData">
                      <el-option v-for="group in pluginGroupOptions" :key="group" :value="group" :label="group"/>
                    </el-select>
                    <el-input v-model="pluginKeyword" placeholder="指标名 / 值" clearable style="width: 200px" @enter="loadPluginData"/>
                    <el-checkbox v-model="pluginLatest">仅最新</el-checkbox>
                    <el-button plain @click="loadPluginData">查询</el-button>
                  </div>
                  <el-empty v-if="pluginGroups.length === 0" description="暂无插件数据（确认 sysinfo-collector / os-monitor 插件已启用）"/>
                  <MTable v-else row-key="id" size="small" :data="pluginRows" :columns="pluginDataColumns" max-height="360"/>
                </el-collapse-item>
              </el-collapse>
            </CardInfo>

            <CardInfo card-title="插件管理" id="plugins">
              <div class="detail-toolbar">
                <span class="detail-muted">启用/禁用/运行通过运维任务下发，节点 agent 需开启运维与插件管理能力（enable_ops / allow_plugin_management）。</span>
              </div>
              <MTable row-key="id" size="small" :data="plugins" :columns="pluginColumns">
                <template #status="{ row }">
                  <el-tag :type="pluginStatusTheme(row.status)" light>{{ pluginStatusLabel(row.status) }}</el-tag>
                </template>
                <template #enabled="{ row }">{{ row.enabled ? '启用' : '禁用' }}</template>
                <template #last_run="{ row }">{{ formatTime(row.last_run_at) }}</template>
                <template #action="{ row }">
                  <el-space :size="8" separator="|">
                    <el-link underline="never" type="primary" @click="pluginAct(row, 'run')">运行</el-link>
                    <el-link underline="never" v-if="row.running" type="warning" @click="pluginAct(row, 'stop')">停止</el-link>
                    <el-link underline="never" v-if="row.enabled" type="warning" @click="pluginAct(row, 'disable')">禁用</el-link>
                    <el-link underline="never" v-else type="primary" @click="pluginAct(row, 'enable')">启用</el-link>
                  </el-space>
                </template>
              </MTable>
            </CardInfo>
          </div>
          <div class="detail-anchor">
            <!-- EP anchor 不做 preventDefault（click 给的是原生 MouseEvent），hash 路由下
     原生 #x 跳转会砸掉 SPA 路由，必须在回调里手动拦截 -->
<ElAnchor container=".detail-scroll" @click="(e: MouseEvent) => e.preventDefault()">
              <ElAnchorLink href="#basic" title="基础信息"/>
              <ElAnchorLink v-if="agent.project_id" href="#ownership" title="业务归属"/>
              <ElAnchorLink href="#asset" title="资产信息"/>
              <ElAnchorLink href="#users" title="用户"/>
              <ElAnchorLink href="#nics" title="网卡"/>
              <ElAnchorLink href="#pci" title="PCI"/>
              <ElAnchorLink href="#disks" title="磁盘"/>
              <ElAnchorLink href="#packages" title="软件包"/>
              <ElAnchorLink href="#sysinfo" title="系统信息"/>
              <ElAnchorLink href="#plugins" title="插件管理"/>
            </ElAnchor>
          </div>
        </div>
      </el-tab-pane>

      <el-tab-pane name="1"  label="整机监控">
        <!-- 整机监控：状态概览 + 分组趋势图 + 分组明细表（对齐原版 osportrait）。 -->
        <InstanceMonitorPanel :agent-id="agentId" :project-id="agent.project_id" />
      </el-tab-pane>

      <el-tab-pane name="5"  label="命令助手">
        <CardInfo card-title="执行记录">
          <div class="detail-toolbar">
            <el-input v-model="commandKeyword" placeholder="搜索命令 / 命令行" clearable style="width: 240px"/>
            <el-select v-model="commandStatus" :options="commandStatusOptions" placeholder="全部状态" clearable style="width: 170px"/>
            <span class="detail-muted">共 {{ filteredCommandActions.length }} 条记录</span>
          </div>
          <el-empty v-if="!filteredCommandActions.length" description="暂无命令执行记录（下发命令后会出现在这里）"/>
          <MTable v-else row-key="id" size="small" :data="filteredCommandActions" :columns="commandColumns">
            <template #status="{ row }">
              <el-tag :type="opsStatusTheme(row.status)" light>{{ actionStatusLabel(row.status, row.error) }}</el-tag>
            </template>
            <template #exit_code="{ row }">{{ actionExitCodeText(row.exit_code, row.started_at) }}</template>
          </MTable>
        </CardInfo>
        <CardInfo card-title="运维任务">
          <div class="detail-toolbar">
            <span class="detail-muted">共 {{ opsTasks.length }} 条任务</span>
          </div>
          <el-empty v-if="!opsTasks.length" description="暂无运维任务（在「插件管理」里下发运行/启停会生成任务）"/>
          <MTable v-else row-key="id" size="small" :data="opsTasks" :columns="opsColumns">
            <template #status="{ row }">
              <el-tag :type="opsStatusTheme(row.status)" light>{{ statusLabel(row.status) }}</el-tag>
            </template>
          </MTable>
        </CardInfo>
      </el-tab-pane>
    </el-tabs>
  </div>

  <div v-else class="page-container">
    <div v-loading="loading" />
    <el-empty v-if="!loading" description="主机不存在或无权限"/>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { usePublishSelection } from '@/manage/pageContext';
import { ElMessage as MessagePlugin } from 'element-plus';
// ElementPlusResolver 对 el-anchor-link 的按需映射有误（anchor-item），显式引入绕过
import { ElAnchor, ElAnchorLink } from 'element-plus';
import {
  commandApi,
  instanceApi,
  manageApi,
  opsApi,
  type Agent,
  type Cluster,
  type CommandAction,
  type InventoryPackage,
  type InventoryPlugin,
  type InventoryView,
  type OpsTask,
  type PluginDatum,
  type PluginGroup,
} from '@/manage/api';
import { formatBytes, formatTime } from '@/manage/format';
import { TERMS, agentStatusOf, deviceTypeLabel } from '@/manage/terms';
import {
  moduleStatusLabel,
  nicStateLabel,
  pciDeviceClassLabel,
  statusLabel,
} from '@/pages/manage/utils/ops-labels';
import { actionExitCodeText, actionStatusLabel } from '@/pages/manage/utils/command-action';
import {
  COMMAND_CHANNEL_MIN_VERSION,
  compareVersions,
  isVersionBelow,
  manifestLatestVersion,
} from '@/pages/manage/utils/agent-version';
import AssetContextPanel from '@/pages/manage/components/AssetContext.vue';
import StatusText from '@/manage/components/StatusText.vue';
import CardInfo from '@/manage/components/CardInfo.vue';
import InstanceMonitorPanel from '@/pages/manage/components/InstanceMonitorPanel.vue';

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
function normalizeTab(value: unknown): string {
  const raw = String(value ?? '');
  if (['1', '4'].includes(raw)) return '1';
  if (raw === '5') return '5';
  return '0';
}
const tabValue = ref(normalizeTab(route.query.tab));
// 从列表页点进详情、或在详情页之间跳转时，路由 query 变了但组件实例会被复用，
// setup 不会重跑，页签因此不响应（必须刷新才对）。这里补一个 watch。
watch(() => route.query.tab, (value) => {
  const next = normalizeTab(value);
  if (next !== tabValue.value) tabValue.value = next;
});
const loading = ref(false);
const saving = ref(false);

// ---------- Agent 能力矩阵（issue #13 判据 2） ----------
// 推荐版本来自控制面升级清单；拉不到（未配置/无权限）时只做下限判定。
const releaseLatest = ref('');

const CAPABILITY_THEME: Record<string, string> = { ok: 'success', warn: 'warning', bad: 'danger' };
const CAPABILITY_LABEL: Record<string, string> = { ok: '可用', warn: '可能受限', bad: '不可用' };

// 诊断行的三态判定拆成函数：低于下限直接不可用；低于推荐版本只提示可能受限。
function diagnosisCapability(belowFloor: boolean, belowRecommended: boolean, recommended: string) {
  if (belowFloor) return { state: 'bad', note: '低版本 agent 不上报能力块，诊断与内核观测不可用' };
  if (belowRecommended) {
    return { state: 'warn', note: `低于推荐版本 ${recommended}，部分探针/能力可能缺失，建议升级` };
  }
  return { state: 'ok', note: '版本满足推荐值，按节点能力上报执行诊断' };
}

const capabilityRows = computed(() => {
  const version = (agent.value?.agent_version || '').trim();
  const belowFloor = isVersionBelow(version, COMMAND_CHANNEL_MIN_VERSION);
  const recommended = releaseLatest.value;
  const belowRecommended = !!recommended && !!version && compareVersions(version, recommended) < 0;
  return [
    {
      key: 'command',
      name: '命令通道（命令助手 / 工作台下发）',
      state: belowFloor ? 'bad' : 'ok',
      note: belowFloor
        ? `版本低于 ${COMMAND_CHANNEL_MIN_VERSION}：不领取命令任务，下发只会等到超时`
        : `版本 ≥ ${COMMAND_CHANNEL_MIN_VERSION}，可领取 command-tasks`,
    },
    {
      key: 'ops',
      name: '运维任务（重启 / 配置下发等）',
      state: belowFloor ? 'bad' : 'ok',
      note: belowFloor
        ? '与命令通道同批引入（manage-agent 8ce550f），低版本同样不领取 ops-tasks'
        : '可领取 ops-tasks 并在节点执行',
    },
    { key: 'diagnosis', name: 'eBPF 诊断 / 内核观测', ...diagnosisCapability(belowFloor, belowRecommended, recommended) },
  ];
});

const capabilityColumns = [
  { colKey: 'name', title: '能力', width: 250 },
  { colKey: 'state', title: '状态', width: 100 },
  { colKey: 'note', title: '说明' },
];

const agentCommandChannelBad = computed(
  () => capabilityRows.value[0]?.state === 'bad',
);
const agentVersionLagging = computed(() => {
  const version = (agent.value?.agent_version || '').trim();
  return !!releaseLatest.value && !!version && compareVersions(version, releaseLatest.value) < 0;
});

async function loadReleaseLatest() {
  try {
    const data = await manageApi.releaseStatus();
    releaseLatest.value = manifestLatestVersion(data.manifest);
  } catch {
    releaseLatest.value = '';
  }
}
const inventory = ref<InventoryView | null>(null);
const packages = ref<InventoryPackage[]>([]);
const packageKeyword = ref('');
const packagePage = ref(1);
const packagePageSize = ref(50);
const packageTotal = computed(() => packages.value.length);
// 一台机器的已装包常有上千个，先在本地过滤再分页，避免一次渲染上千行。
const filteredPackages = computed(() => {
  const keyword = packageKeyword.value.trim().toLowerCase();
  if (!keyword) return packages.value;
  return packages.value.filter((item) =>
    [item.name, item.version, item.release, item.arch].some((field) =>
      String(field || '').toLowerCase().includes(keyword)));
});
const pagedPackages = computed(() => {
  const start = (packagePage.value - 1) * packagePageSize.value;
  return filteredPackages.value.slice(start, start + packagePageSize.value);
});
watch(packageKeyword, () => {
  packagePage.value = 1;
});
const plugins = ref<InventoryPlugin[]>([]);
const opsTasks = ref<OpsTask[]>([]);
const commandActions = ref<CommandAction[]>([]);
const commandKeyword = ref('');
const commandStatus = ref('');
const commandStatusOptions = [
  { label: '等待执行', value: 'pending' },
  { label: '执行中', value: 'running' },
  { label: '已完成', value: 'success' },
  { label: '执行失败', value: 'failed' },
  { label: '执行超时', value: 'timeout' },
];
const filteredCommandActions = computed(() => {
  const keyword = commandKeyword.value.trim().toLowerCase();
  return commandActions.value.filter((row) => {
    if (commandStatus.value && row.status !== commandStatus.value) return false;
    if (!keyword) return true;
    return [row.command_title, row.command_line, row.agent_hostname, row.agent_ip]
      .some((field) => String(field || '').toLowerCase().includes(keyword));
  });
});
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

function onTabChange(value: string | number) {
  router.replace({ path: route.path, query: { ...route.query, tab: String(value) } });
}

const assetForm = reactive({
  hostname: '', ip: '', asset_id: '', sn: '', os_name: '', os_kernel: '',
  maintainer: '', maintainer_bak: '', business_level1: '', department: '', cluster_id: undefined as number | undefined,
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
  { colKey: 'release', title: '版本后缀', width: 130 },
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


function formatKB(value: number) {
  if (!value) return '-';
  const gb = value / 1024 / 1024;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(value / 1024).toFixed(0)} MB`;
}
function pluginStatusTheme(status: string) {
  if (status === 'running') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'disabled') return 'info';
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
  return 'info';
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
    cluster_id: data.agent.cluster_id || undefined,
  });
  const clusterData = await instanceApi.listClusters(data.agent.project_id);
  clusters.value = clusterData.list || [];
}
async function loadInventory() {
  inventory.value = await instanceApi.inventory(agentId);
  packages.value = inventory.value.packages || [];
  plugins.value = inventory.value.plugins || [];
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
    await Promise.all([loadInventory(), loadOps(), loadCommands(), loadPluginGroups(), loadIPs()]);
  } catch (error: any) {
    notifyError(error, '加载主机详情失败');
  } finally {
    loading.value = false;
  }
}
async function saveAsset() {
  saving.value = true;
  try {
    await instanceApi.updateAsset(agentId, { ...assetForm, cluster_id: assetForm.cluster_id ?? 0 });
    MessagePlugin.success('已保存');
    await loadAgent();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    saving.value = false;
  }
}
// 卸载取消（issue #25）：离开页面后等待循环最多再跑 40s 并触发一次全量刷新，
// 置位后 wait/收尾立即放弃。
let pluginWaitAborted = false;
onBeforeUnmount(() => {
  pluginWaitAborted = true;
});

async function waitPluginTask(task?: OpsTask): Promise<OpsTask | null> {
  if (!task?.id) return null;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (pluginWaitAborted) return null;
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (pluginWaitAborted) return null;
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
    // 离开页面后不再触发全量刷新
    if (pluginWaitAborted) return;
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


onMounted(async () => {
  if (!agentId) return;
  // 升级清单（推荐版本）与详情并行拉；失败静默回落到「只做下限判定」。
  loadReleaseLatest();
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

// Agent 能力矩阵（issue #13）
.detail-capability__tip {
  margin-bottom: 8px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 1.8;
}

.detail-capability__note {
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 1.7;
}

.detail-form-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0 16px;
  margin-bottom: 8px;
}
</style>
