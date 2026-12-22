<template>
  <!-- 主机列表：复刻原版 instance/instance（统计卡 + tool-box + search-box + 主机表 +
       关联主机/导入资产/映射导入弹窗 + 导出）。 -->
  <div class="page-container host-list-page" :class="{ 'ownership-view': ownership }">
    <ownership-summary v-if="ownership" v-model="ownershipFilter" :summary="summary"
      :busy="assetPending || loading" :failed="listFailed" @refresh="refreshOwnership" @back="showHosts"/>
    <!-- 统计卡片行（复刻原版 4 卡 + 状态圆点条） -->
    <div v-else class="host-stats">
      <stat-card title="主机总数" :num="overview?.machine_count ?? 0" :tips="coverageTips" clickable @click="clearFilters()">
        <div class="dot-line">
          <span><i class="dot" style="background: #0052d9" />初始化 {{ overview?.status_count?.init ?? 0 }}</span>
          <span><i class="dot" style="background: #008858" />在线 {{ overview?.status_count?.online ?? 0 }}</span>
          <span><i class="dot" style="background: #f5222d" />离线 {{ overview?.status_count?.offline ?? 0 }}</span>
        </div>
      </stat-card>
      <stat-card title="物理机" :num="overview?.physical_machine_count ?? 0" :tips="physicalTips" clickable @click="filterByType('physical')" />
      <stat-card title="虚拟机" :num="overview?.virtual_machine_count ?? 0" :tips="virtualTips" clickable @click="filterByType('virtual')" />
      <stat-card
        title="Agent 离线主机"
        :num="overview?.offline_count ?? 0"
        :tips="offlineTips"
        :tip-color="tipColor"
        :alert="(overview?.offline_count ?? 0) > 0"
        clickable
        @click="filterByOffline()"
      />
    </div>

    <tool-box v-if="!ownership" tips="将主机 IP 关联到指定环境。本步骤不会自动安装 Agent，仅维护资产归属关系。" @create="openLinkHost">
      <template #left>
        <el-button plain @click="openLinkHost">关联主机</el-button>
        <el-button plain @click="openImport">导入资产</el-button>
        <el-button plain :disabled="selected.length === 0" @click="openMapping">关联到环境（{{ selected.length }}）</el-button>
        <el-button plain :disabled="selected.length === 0" @click="batchSetStatus('allowed')">批量准入（{{ selected.length }}）</el-button>
        <el-button plain :disabled="selected.length === 0" @click="batchSetStatus('blocked')">批量禁用（{{ selected.length }}）</el-button>
      </template>
      <template #right>
        <el-button plain @click="columnVisible = true">
          <template #icon><MIcon name="view-list"/></template>
          列配置
        </el-button>
        <el-button type="success" plain @click="onExport">
          <template #icon><MIcon name="file-export"/></template>
          导出
        </el-button>
        <el-button type="danger" plain :disabled="selected.length === 0" @click="batchRemove">
          批量删除（{{ selected.length }}）
        </el-button>
      </template>
    </tool-box>

    <el-button v-if="mobileOwnership" link type="primary" class="ownership-search-toggle"
      :aria-expanded="mobileSearch" @click="mobileSearch = !mobileSearch">
      {{ mobileSearch ? '收起查询条件' : '筛选主机' }}{{ filterCount ? '（' + filterCount + '）' : '' }}
    </el-button>
    <search-box v-if="!mobileOwnership || mobileSearch" :collapsible="!ownership" show-reset @query="reload" @reset="clearFilters()">
      <el-form-item label="环境">
        <el-select v-model="clusterFilter" clearable filterable :options="clusterOptions" style="width: 180px" @change="reload"/>
      </el-form-item>
      <el-form-item v-if="!ownership || advanced" label="固资">
        <el-input v-model="assetFilter" clearable placeholder="固资编号" @keyup.enter="reload" @clear="reload"/>
      </el-form-item>
      <el-form-item v-if="!ownership || advanced" label="Agent 状态">
        <el-select v-model="statusFilter" clearable :options="statusOptions" style="width: 150px" @change="reload"/>
      </el-form-item>
      <el-form-item v-if="!ownership || advanced" label="设备类型">
        <el-select v-model="typeFilter" clearable :options="typeOptions" style="width: 150px" @change="reload"/>
      </el-form-item>
      <el-form-item label="IP / 关键字">
        <el-input v-model="keyword" clearable placeholder="IP / 主机名 / MAC" @keyup.enter="reload" @clear="reload"/>
      </el-form-item>
      <el-form-item v-if="!ownership || advanced" label="发行版">
        <el-select v-model="osFilter" clearable filterable :options="osOptions" placeholder="请选择发行版" style="width: 180px" @change="reload"/>
      </el-form-item>
      <el-form-item v-if="!ownership || advanced" label="内核版本">
        <el-select v-model="kernelFilter" clearable filterable :options="kernelOptions" placeholder="请选择内核版本" style="width: 180px" @change="reload"/>
      </el-form-item>
      <el-button v-if="ownership" link type="primary" :aria-expanded="advanced" @click="advanced = !advanced">
        {{ advanced ? '收起筛选' : extraFilters ? `更多筛选（${extraFilters}）` : '更多筛选' }}
      </el-button>
    </search-box>

    <ownership-mobile v-if="mobileOwnership" :rows="summary.groups[ownershipFilter]" :assets="assets"
      :busy="loading || assetPending" :empty="ownershipEmpty" @asset="focusAsset = $event" @host="openDetail" />
    <MTable v-else
      row-key="id"
      hover
      stripe
      table-layout="fixed"
      :data="ownership ? summary.groups[ownershipFilter] : tableRows"
      :empty="ownershipEmpty"
      :columns="columns"
      :loading="loading || (ownership && assetPending)"
      :selected-row-keys="ownership ? undefined : selected"
      :ellipsis="true"
      @select-change="(keys: number[]) => (selected = keys)">
      <template #ip="{ row }">
        <el-link underline="never" type="primary" @click="openDetail(row)">{{ row.ip || row.hostname }}</el-link>
      </template>
      <template #applications="{ row }">{{ ownershipInfo(assets[row.id]).applications }}</template>
      <template #hostOwners="{ row }">{{ ownershipInfo(assets[row.id]).owners }}</template>
      <template #appOwners="{ row }">{{ ownershipInfo(assets[row.id]).appOwners }}</template>
      <template #synced="{ row }">{{ ownershipInfo(assets[row.id]).synced }}</template>
      <template #ark="{ row }">
        <el-button v-if="assets[row.id]" link type="primary" class="ark-trigger" @click="focusAsset = row">
          {{ ownership ? stateText[assets[row.id].state] || '台账未启用' : assetLabel(assets[row.id]) }}
        </el-button>
        <span v-else>{{ assetPending ? '查询中…' : '台账暂不可用' }}</span>
      </template>
      <template #status="{ row }">
        <status-text :status="agentStatusOf(row)" />
      </template>
      <template #agent_installed="{ row }">
        <el-tag :type="agentInstalledTag(row.agent_installed).theme" light effect="plain">
          {{ agentInstalledTag(row.agent_installed).label }}
        </el-tag>
      </template>
      <template #server_sub_type="{ row }">{{ deviceTypeLabel(row.server_sub_type) }}</template>
      <template #maintainer="{ row }">{{ row.maintainer || '-' }}</template>
      <template #last_seen="{ row }">{{ formatTime(row.last_seen_at, 'm') }}</template>
      <template #action="{ row }">
        <el-space :size="8" separator="|">
          <el-link underline="never" type="primary" @click="openDetail(row)">查看详情</el-link>
          <el-link underline="never" type="primary" @click="openTerminal(row)">远程终端</el-link>
          <el-link underline="never" type="danger" @click="removeOne(row)">删除主机</el-link>
        </el-space>
      </template>
    </MTable>
    <el-pagination
      :current-page="page"
      :page-size="pageSize"
      :total="total"
      :page-sizes="[20, 50, 100]"
      :layout="mobileOwnership ? 'prev, pager, next, total' : 'total, sizes, prev, pager, next, jumper'"
      :pager-count="5"
      style="margin-top: 12px; justify-content: flex-end"
      @update:current-page="changePage"
      @update:page-size="changePageSize"/>

    <!-- 列配置：复刻原版 tool-box 的列控制器（勾选显示列，本地记忆） -->
    <el-dialog v-model="columnVisible" title="列配置"  width="560px" :close-on-click-modal="false">
      <el-checkbox-group v-model="visibleColumns" :options="columnOptions" @change="saveColumns"/>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px">
        <el-button plain @click="resetColumns">恢复默认</el-button>
        <el-button type="primary" @click="columnVisible = false">完成</el-button>
      </div>
    </el-dialog>

    <!-- 关联主机到环境（复刻原版 addForm：目标环境 + 候选多选表） -->
    <el-dialog
      v-model="linkVisible"
      title="关联主机到环境"
      
      width="860px"
      :close-on-click-modal="false"
      destroy-on-close>
      <el-alert type="info">本操作仅把 主机 IP 关联到指定 环境，不会自动安装 Agent。</el-alert>
      <el-form label-position="top" @submit.prevent="submitLink">
        <el-form-item label="目标环境" help="环境不能为空">
          <el-select v-model="linkCluster" filterable placeholder="选择环境">
            <el-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name"/>
          </el-select>
        </el-form-item>
        <el-form-item label="候选主机">
          <div class="link-filter">
            <el-input v-model="linkKeyword" clearable placeholder="搜索 IP / 固资 / 发行版"/>
            <span class="link-filter__count">已选 {{ linkSelected.length }}/共 {{ linkCandidates.length }}</span>
          </div>
          <MTable
            row-key="id"
            :data="linkCandidates"
            :columns="linkColumns"
            max-height="320"
            :selected-row-keys="linkSelected"
            :ellipsis="true"
            :empty="'默认环境暂无已上报主机'"
            @select-change="(keys: number[]) => (linkSelected = keys)">
            <template #status="{ row }">
              <status-text :status="agentStatusOf(row)" />
            </template>
            <template #clusters="{ row }">
              <el-tag v-for="cid in row.cluster_ids" :key="cid" size="small" effect="plain">
                {{ clusterNameById(cid) }}
              </el-tag>
            </template>
          </MTable>
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="linkVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="linkSaving">确认</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 导入资产 -->
    <el-dialog v-model="importVisible" title="导入资产"  width="680px" :close-on-click-modal="false">
      <p class="import-tip">单条填写，或粘贴 JSON 数组批量导入；未安装 agent 的资产会在 agent 注册后按 MAC 自动认领。</p>
      <el-form :model="importForm" label-position="top" @submit.prevent="submitImport">
        <div class="import-grid">
          <el-form-item label="主机名"><el-input v-model="importForm.hostname"/></el-form-item>
          <el-form-item label="IP"><el-input v-model="importForm.ip"/></el-form-item>
          <el-form-item label="MAC"><el-input v-model="importForm.mac"/></el-form-item>
          <el-form-item label="环境">
            <el-select v-model="importForm.cluster_id" clearable>
              <el-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name"/>
            </el-select>
          </el-form-item>
          <el-form-item label="固资"><el-input v-model="importForm.asset_id"/></el-form-item>
          <el-form-item label="SN"><el-input v-model="importForm.sn"/></el-form-item>
          <el-form-item label="设备类型">
            <el-select v-model="importForm.server_sub_type">
              <el-option value="physical" label="物理机"/>
              <el-option value="virtual" label="虚拟机"/>
            </el-select>
          </el-form-item>
          <el-form-item label="负责人"><el-input v-model="importForm.maintainer"/></el-form-item>
        </div>
        <el-form-item label="批量 JSON">
          <el-input type="textarea" v-model="importJSON" :autosize="{ minRows: 3, maxRows: 8 }" placeholder='[{"hostname":"node-1","ip":"10.0.0.1","mac":"aa:bb:cc:dd:ee:01"}]' />
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="importVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="importing">导入</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 集群映射导入 -->
    <el-dialog v-model="mappingVisible" title="关联主机到环境（批量映射）"  width="680px" :close-on-click-modal="false">
      <el-form label-position="top">
        <el-form-item label="目标环境">
          <el-select v-model="mappingCluster" clearable placeholder="选择环境">
            <el-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name"/>
          </el-select>
        </el-form-item>
        <el-form-item label="主机列表（每行：IP 或 UUID，可选第二列固资）">
          <el-input v-model="mappingText" :autosize="{ minRows: 8, maxRows: 16 }" placeholder="10.0.0.1,ASSET-001&#10;10.0.0.2" type="textarea" />
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="mappingVisible = false">取消</el-button>
            <el-button type="primary" :loading="mappingSaving" @click="submitMapping">导入</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>
    <el-drawer :model-value="!!focusAsset" title="资产台账" size="min(590px, 100vw)"
      destroy-on-close @close="focusAsset = null">
      <asset-context-panel v-if="focusAsset && focusAsset.project_id === projectId" :agent="focusAsset.id"
        :project="focusAsset.project_id" :host="focusAsset.hostname || focusAsset.ip" :resource="focusAsset.agent_uuid" />
      <el-button v-if="focusAsset" plain @click="openDetail(focusAsset)">打开主机详情</el-button>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, reactive, ref, watch, watchEffect } from 'vue';
import { readAssets, stateText, ownerNames, type AssetContext } from '@/manage/api/assetContext';
import { manageSession } from '@/manage/auth';
import AssetContextPanel from '@/pages/manage/components/AssetContext.vue';
import OwnershipSummary from './components/OwnershipSummary.vue';
import OwnershipMobile from './components/OwnershipMobile.vue';
import { ownershipInfo, ownershipPage, ownershipFilters, type OwnershipFilter } from './utils/ownership';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  downloadFile,
  instanceApi,
  manageApi,
  type Agent,
  type Cluster,
  type ProjectOverview,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { agentInstalledTag, agentStatusOf, deviceTypeLabel, TERMS } from '@/manage/terms';
import { useProjectScope } from '@/manage/projectScope';
import { buildInstanceQuery } from '@/pages/manage/utils/host-list-query';
import { fetchAllPages } from '@/manage/fetchAll';
import { publishPageSelection } from '@/manage/pageContext';
import StatCard from '@/manage/components/StatCard.vue';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import StatusText from '@/manage/components/StatusText.vue';

const route = useRoute();
const router = useRouter();

const { projectId, bindScope } = useProjectScope();

const clusters = ref<Cluster[]>([]);
const overview = ref<ProjectOverview | null>(null);
const rows = ref<Agent[]>([]);
const assets = ref<Record<string, AssetContext>>({});
const focusAsset = ref<Agent | null>(null);
const assetPending = ref(false);
const total = ref(0);
const page = ref(1);
const pageSize = ref(50);
// 未指定环境时保持 undefined：0 会被 t-select 当成一个不存在的选项渲染成「环境 0」。
const clusterFilter = ref<number | undefined>(route.query.cluster_id ? Number(route.query.cluster_id) : undefined);
const assetFilter = ref('');
const statusFilter = ref(route.query.status === 'offline' ? 'offline' : '');
// 设备类型是独立筛选维度（对应后端 server_sub_type），不能混进 keyword。
const typeFilter = ref('');
const keyword = ref(typeof route.query.keyword === 'string' ? route.query.keyword : '');
const osFilter = ref('');
const kernelFilter = ref('');
const loading = ref(false);
const selected = ref<number[]>([]);

const reportOwnership = inject<(id: number, enabled: boolean) => void>('reportOwnershipStatus');
const ownership = computed(() => route.query.view === 'ownership');
const listFailed = ref(false);
const ownershipFilter = ref<OwnershipFilter>('all');
const advanced = ref(false);
const narrow = ref(false);
const mobileSearch = ref(false);
const mobileOwnership = computed(() => ownership.value && narrow.value);
const media = window.matchMedia('(max-width: 780px)');
function updateWidth() { narrow.value = media.matches; }
const extraFilters = computed(() => [assetFilter.value, statusFilter.value, typeFilter.value,
  osFilter.value, kernelFilter.value].filter(Boolean).length);
const filterCount = computed(() => extraFilters.value + Number(!!clusterFilter.value) + Number(!!keyword.value));
const tableRows = computed(() =>
  rows.value.map((item) => ({
    ...item,
    cluster_name: clusters.value.find((c) => c.id === item.cluster_id)?.name || '-',
    os_name: [item.os_name, item.os_version_id].filter(Boolean).join(' ') || item.os_family || '-',
  })),
);

const summary = computed(() => ownershipPage(tableRows.value, assets.value));
const ownershipEmpty = computed(() => {
  if (!ownership.value) return undefined;
  if (listFailed.value) return '主机列表加载失败';
  if (loading.value || assetPending.value) return '正在读取归属…';
  if (!rows.value.length) return '未找到符合条件的主机';
  return `本页没有「${ownershipFilters[ownershipFilter.value]}」的主机`;
});
function showHosts() {
  router.replace({ query: { ...route.query, view: undefined } });
}
let requestGeneration = 0;

function assetLabel(item: AssetContext) {
  if (item.state !== 'linked') return stateText[item.state];
  const names = item.applications?.map((app) => app.name).join('、');
  const people = ownerNames(item).join('、');
  if (!people && !names) return '已关联 · 待认领';
  return [names || '待确认应用', people || '待确认负责人'].join(' · ');
}

watch([projectId, () => manageSession.user()?.id], () => {
  requestGeneration += 1;
  assets.value = {};
  rows.value = [];
  clusters.value = [];
  overview.value = null;
  listFailed.value = false;
  ownershipFilter.value = 'all';
  focusAsset.value = null;
  assetPending.value = false;
  loading.value = false;
}, { flush: 'sync' });

async function loadAssets(project: number, current: Agent[], generation: number) {
  if (!current.length) return;
  assetPending.value = true;
  try {
    const data = await readAssets(project, current.map((a) => a.id));
    if (generation !== requestGeneration || projectId.value !== project) return;
    assets.value = data;
    if (Object.keys(data).length) {
      const enabled = current.some(row => data[row.id]?.state !== 'disabled');
      reportOwnership?.(project, enabled);
      if (!enabled && ownership.value) showHosts();
    }
  } catch {
    if (generation === requestGeneration) assets.value = {};
  } finally {
    if (generation === requestGeneration) assetPending.value = false;
  }
}
// 页面上下文：AI 对话据此知道"当前看的是主机列表/哪些筛选/选中了几台"。
watchEffect(() => {
  publishPageSelection(
    {
      kind: 'host-list',
      project_id: projectId.value || undefined,
      cluster_id: clusterFilter.value || undefined,
      status: statusFilter.value || undefined,
      server_sub_type: typeFilter.value || undefined,
      keyword: keyword.value || undefined,
      selected: selected.value.length,
      total: total.value,
    },
    '/manage/instances',
  );
});

// 「Agent 状态」下拉：在线/离线属于在线状态维度（后端 online_state），
// 已封禁属于准入状态维度（后端 status），下拉值在 loadInstances 里分派到对应参数。
const statusOptions = [
  { label: '设备在线', value: 'online' },
  { label: '设备离线', value: 'offline' },
  { label: '已封禁', value: 'blocked' },
];
const typeOptions = [
  { label: '物理机', value: 'physical' },
  { label: '虚拟机', value: 'virtual' },
  { label: '未知', value: 'unknown' },
];
const clusterOptions = computed(() => clusters.value.map((item) => ({ value: item.id, label: item.name })));

// 列定义：默认 7 个数据列合计 1126px（配合固定操作列不遮挡、表头不截断）；
// 设备类型/是否安装 Agent/负责人/最后心跳作为可选列，由「列配置」开启。
const ALL_COLUMNS = [
  { colKey: 'row-select', type: 'multiple', width: 46 },
  { colKey: 'ip', title: 'IP', width: 120, ellipsis: true },
  { colKey: 'cluster_name', title: TERMS.CLUSTER, width: 110, ellipsis: true },
  { colKey: 'ark', title: '业务归属 · Ark', width: 172, ellipsis: true },
  { colKey: 'asset_id', title: '固资', width: 110, ellipsis: true },
  { colKey: 'os_name', title: '发行版', width: 190, ellipsis: true },
  { colKey: 'os_kernel', title: '内核版本', width: 170, ellipsis: true },
  { colKey: 'status', title: 'Agent状态', width: 110 },
  { colKey: 'agent_version', title: 'Agent版本', width: 110, ellipsis: true },
  { colKey: 'server_sub_type', title: '设备类型', width: 100 },
  { colKey: 'agent_installed', title: '是否安装Agent', width: 120 },
  { colKey: 'maintainer', title: '负责人', width: 110 },
  { colKey: 'last_seen', title: '最后心跳', width: 150 },
  { colKey: 'action', title: '操作', width: 230, fixed: 'right' },
];
// 多选列与操作列固定展示，不参与列配置。
const FIXED_COLUMN_KEYS = ['row-select', 'action'];
const DEFAULT_VISIBLE_COLUMNS = ['ip', 'cluster_name', 'ark', 'asset_id', 'os_name', 'os_kernel', 'status', 'agent_version'];
const COLUMN_STORAGE_KEY = 'host-list-visible-columns';

function loadVisibleColumns(): string[] {
  try {
    const raw = localStorage.getItem(COLUMN_STORAGE_KEY);
    if (!raw) return [...DEFAULT_VISIBLE_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_VISIBLE_COLUMNS];
    const valid = parsed.filter(
      (key) => typeof key === 'string' && ALL_COLUMNS.some((column) => column.colKey === key),
    );
    return valid.length ? valid : [...DEFAULT_VISIBLE_COLUMNS];
  } catch {
    return [...DEFAULT_VISIBLE_COLUMNS];
  }
}

const visibleColumns = ref<string[]>(loadVisibleColumns());
const columnVisible = ref(false);
const columnOptions = ALL_COLUMNS.filter((column) => !FIXED_COLUMN_KEYS.includes(column.colKey)).map(
  (column) => ({ label: column.title, value: column.colKey }),
);
const ownershipColumns = [
  { colKey: 'ip', title: '主机', width: 140 },
  { colKey: 'cluster_name', title: TERMS.CLUSTER, width: 120 },
  { colKey: 'ark', title: '关联状态', width: 130 },
  { colKey: 'applications', title: '应用', minWidth: 140 },
  { colKey: 'hostOwners', title: '主机负责人', minWidth: 130 },
  { colKey: 'appOwners', title: '应用负责人', minWidth: 130 },
  { colKey: 'synced', title: '最后成功同步', width: 170 },
];
const columns = computed(() => ownership.value ? ownershipColumns :
  ALL_COLUMNS.filter(
    (column) => (column.colKey !== 'ark' || Object.values(assets.value).some((a) => a.state !== 'disabled')) &&
      (FIXED_COLUMN_KEYS.includes(column.colKey) || visibleColumns.value.includes(column.colKey)),
  ),
);

function saveColumns() {
  localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(visibleColumns.value));
}

function resetColumns() {
  visibleColumns.value = [...DEFAULT_VISIBLE_COLUMNS];
  saveColumns();
}

// 发行版/内核版本筛选项：优先用当前已加载数据去重，避免额外接口。
const osOptions = computed(() =>
  Array.from(new Set(rows.value.map((item) => item.os_name || '').filter(Boolean))).map((v) => ({ value: v, label: v })),
);
const kernelOptions = computed(() =>
  Array.from(new Set(rows.value.map((item) => item.os_kernel || '').filter(Boolean))).map((v) => ({ value: v, label: v })),
);

function clusterNameById(id: number) {
  return clusters.value.find((item) => item.id === id)?.name || String(id);
}

// ---------- 统计卡 ----------
const coverageTips = computed(() => {
  const total = overview.value?.machine_count ?? 0;
  const installed = overview.value?.agent_installed_count ?? 0;
  if (!total) return 'Agent 覆盖率 --';
  return `Agent 覆盖率 ${Math.round((installed / total) * 100)}%`;
});
const physicalTips = computed(() => {
  const total = overview.value?.machine_count ?? 0;
  const n = overview.value?.physical_machine_count ?? 0;
  return total ? `占比 ${Math.round((n / total) * 100)}%` : '占比 --';
});
const virtualTips = computed(() => {
  const total = overview.value?.machine_count ?? 0;
  const n = overview.value?.virtual_machine_count ?? 0;
  return total ? `占比 ${Math.round((n / total) * 100)}%` : '占比 --';
});
const offlineTips = computed(() => {
  const offline = overview.value?.offline_count ?? 0;
  const total = overview.value?.machine_count ?? 0;
  if (!total) return '';
  const rate = Math.round((offline / total) * 100);
  return rate > 0 ? `离线率 ${rate}%` : '全部在线';
});
const tipColor = computed(() => ((overview.value?.offline_count ?? 0) > 0 ? '#f5222d' : '#008858'));

// ---------- 数据加载 ----------
async function loadClusters() {
  const project = projectId.value;
  if (!project) return;
  try {
    const data = await instanceApi.listClusters(project);
    if (project === projectId.value) clusters.value = data.list || [];
  } catch (error) {
    if (project === projectId.value) notifyError(error, '加载环境失败');
  }
}
async function loadOverview() {
  const project = projectId.value;
  if (!project) return;
  try {
    const data = await instanceApi.overview(project);
    if (project === projectId.value) overview.value = data;
  } catch (error) {
    if (project === projectId.value) notifyError(error, '加载主机统计失败');
  }
}
async function loadInstances() {
  const project = projectId.value;
  if (!project) return;
  focusAsset.value = null;
  requestGeneration += 1;
  const generation = requestGeneration;
  listFailed.value = false;
  assets.value = {};
  assetPending.value = false;
  loading.value = true;
  try {
    const data = await instanceApi.listInstances(projectId.value, buildInstanceQuery({
      page: page.value,
      page_size: pageSize.value,
      status: statusFilter.value,
      type: typeFilter.value,
      keyword: keyword.value,
      assetId: assetFilter.value,
      clusterId: clusterFilter.value,
      osName: osFilter.value,
      osKernel: kernelFilter.value,
    }));
    if (generation !== requestGeneration || projectId.value !== project) return;
    rows.value = data.list || [];
    loadAssets(project, rows.value, generation);
    total.value = data.total || 0;
  } catch (error: any) {
    if (generation !== requestGeneration || projectId.value !== project) return;
    listFailed.value = true;
    rows.value = [];
    selected.value = [];
    total.value = 0;
    focusAsset.value = null;
    notifyError(error, `加载${TERMS.INSTANCE}失败`);
  } finally {
    if (generation === requestGeneration) loading.value = false;
  }
}
function reload() {
  page.value = 1;
  loadInstances();
}
function changePage(value: number) {
  if (value === page.value || listFailed.value) return;
  page.value = value;
  loadInstances();
}
function changePageSize(value: number) {
  if (value === pageSize.value) return;
  pageSize.value = value;
  reload();
}
async function reloadAll() {
  page.value = 1;
  await Promise.all([loadClusters(), ownership.value ? undefined : loadOverview(), loadInstances()]);
}

watch(ownership, (enabled) => {
  ownershipFilter.value = 'all';
  advanced.value = false;
  mobileSearch.value = false;
  focusAsset.value = null;
  selected.value = [];
  if (!enabled && !overview.value) loadOverview();
});

function refreshOwnership() {
  if (!projectId.value || loading.value || assetPending.value) return;
  if (listFailed.value || !rows.value.length) return loadInstances();
  focusAsset.value = null;
  assets.value = {};
  requestGeneration += 1;
  return loadAssets(projectId.value, rows.value, requestGeneration);
}

// 统计卡点击 = 切换独立筛选维度：设备类型走 server_sub_type，Agent 离线走 online_state。
// 此前两者都被塞进 keyword/status：后端 keyword 只匹配主机名/IP/MAC（必然 0 条），
// 而 status 只接受 allowed/blocked（准入状态），传 offline 会直接 400。
function filterByType(type: string) {
  typeFilter.value = type;
  keyword.value = '';
  assetFilter.value = '';
  statusFilter.value = '';
  reload();
}
function filterByOffline() {
  typeFilter.value = '';
  keyword.value = '';
  assetFilter.value = '';
  statusFilter.value = 'offline';
  reload();
}
function clearFilters(refresh = true) {
  ownershipFilter.value = 'all';
  clusterFilter.value = undefined;
  assetFilter.value = '';
  statusFilter.value = '';
  typeFilter.value = '';
  keyword.value = '';
  osFilter.value = '';
  kernelFilter.value = '';
  if (refresh) reload();
}

// ---------- 导出 ----------
async function onExport() {
  if (!projectId.value) return;
  try {
    await downloadFile(instanceApi.exportUrl(projectId.value), 'instances.csv');
  } catch (error: any) {
    notifyError(error, '导出失败');
  }
}

// ---------- 关联主机 ----------
const linkVisible = ref(false);
const linkSaving = ref(false);
const linkCluster = ref(0);
const linkKeyword = ref('');
const linkSelected = ref<number[]>([]);
const linkSource = ref<Agent[]>([]);

const linkColumns = [
  { colKey: 'row-select', type: 'multiple', width: 46 },
  { colKey: 'ip', title: 'IP', width: 140 },
  { colKey: 'status', title: 'Agent 状态', width: 100 },
  { colKey: 'cluster_tags', title: '已关联环境', width: 160 },
  { colKey: 'os_name', title: '发行版', width: 200, ellipsis: true },
  { colKey: 'asset_id', title: '固资', width: 120 },
];

const linkCandidates = computed(() => {
  const kw = linkKeyword.value.trim().toLowerCase();
  return linkSource.value
    .map((item) => ({
      ...item,
      os_name: [item.os_name, item.os_version_id].filter(Boolean).join(' ') || item.os_family,
      cluster_tags: '',
      cluster_ids: item.cluster_id ? [item.cluster_id] : [],
    }))
    .filter((item) => {
      if (!kw) return true;
      return (
        item.ip.toLowerCase().includes(kw) ||
        (item.asset_id || '').toLowerCase().includes(kw) ||
        item.os_name.toLowerCase().includes(kw)
      );
    });
});

async function openLinkHost() {
  linkCluster.value = clusters.value[0]?.id || 0;
  linkKeyword.value = '';
  linkSelected.value = [];
  try {
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const result = await fetchAllPages((page, pageSize) =>
      instanceApi.listInstances(projectId.value, { page, page_size: pageSize }),
    );
    linkSource.value = result.items;
    if (result.capped) MessagePlugin.warning(`实例超过 ${result.items.length} 台，可关联列表仅显示前 ${result.items.length} 条`);
  } catch {
    linkSource.value = [];
  }
  linkVisible.value = true;
}

async function submitLink() {
  if (!linkCluster.value) {
    MessagePlugin.warning('环境不能为空');
    return;
  }
  if (linkSelected.value.length === 0) {
    MessagePlugin.warning('请至少勾选一台主机');
    return;
  }
  const picked = linkSource.value.filter((item) => linkSelected.value.includes(item.id));
  const ips = Array.from(new Set(picked.map((item) => item.ip).filter(Boolean)));
  linkSaving.value = true;
  try {
    await instanceApi.importClusterMappings(projectId.value, {
      cluster_id: linkCluster.value,
      instances: ips.map((ip) => ({ ip })),
    });
    MessagePlugin.success('关联成功，主机已绑定到所选环境。');
    linkVisible.value = false;
    await reloadAll();
  } catch (error: any) {
    notifyError(error, '关联失败');
  } finally {
    linkSaving.value = false;
  }
}

// ---------- 导入资产 / 映射导入 ----------
const importVisible = ref(false);
const importing = ref(false);
const importJSON = ref('');
const importForm = reactive({
  hostname: '', ip: '', mac: '', cluster_id: undefined as number | undefined, asset_id: '', sn: '',
  server_sub_type: 'physical', maintainer: '',
});
function openImport() {
  importJSON.value = '';
  importVisible.value = true;
}
async function submitImport() {
  importing.value = true;
  try {
    let agents: Array<Record<string, unknown>> = [];
    if (importJSON.value.trim()) {
      agents = JSON.parse(importJSON.value);
      if (!Array.isArray(agents)) throw new Error('批量 JSON 必须是数组');
    } else {
      agents = [{ ...importForm, cluster_id: importForm.cluster_id || 0 }];
    }
    const result = await instanceApi.importAgents(projectId.value, agents);
    MessagePlugin.success(`导入完成：成功 ${result.created} 条`);
    if (result.failures?.length) {
      MessagePlugin.warning(`失败 ${result.failures.length} 条：${result.failures[0]?.error || ''}`);
    }
    importVisible.value = false;
    await reloadAll();
  } catch (error: any) {
    notifyError(error, '导入失败');
  } finally {
    importing.value = false;
  }
}

const mappingVisible = ref(false);
const mappingSaving = ref(false);
const mappingCluster = ref(0);
const mappingText = ref('');
function openMapping() {
  mappingCluster.value = clusters.value[0]?.id || 0;
  mappingText.value = '';
  mappingVisible.value = true;
}
async function submitMapping() {
  if (!mappingCluster.value) {
    MessagePlugin.warning('请选择目标环境');
    return;
  }
  const instances = mappingText.value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [first, second] = line.split(',').map((item) => item.trim());
    if (first.includes(':') || /^[0-9a-f-]{8,}$/i.test(first)) {
      return { agent_uuid: first, ip: second || '', asset_id: '' };
    }
    return { ip: first, asset_id: second || '' };
  });
  if (instances.length === 0) {
    MessagePlugin.warning('请输入主机列表');
    return;
  }
  mappingSaving.value = true;
  try {
    const result = await instanceApi.importClusterMappings(projectId.value, {
      cluster_id: mappingCluster.value, instances,
    });
    MessagePlugin.success(`已归入环境 ${result.assigned} 个主机`);
    if (result.failures?.length) {
      MessagePlugin.warning(`失败 ${result.failures.length} 条：${result.failures[0]}`);
    }
    mappingVisible.value = false;
    await reloadAll();
  } catch (error: any) {
    notifyError(error, '导入失败');
  } finally {
    mappingSaving.value = false;
  }
}

// ---------- 行操作 ----------
function openDetail(row: Agent) {
  // 带上主机所属项目，避免详情页把项目作用域回落到默认项目（顶部项目/数据与来源页不一致）。
  const projectId = row.project_id || Number(route.query.project_id || 0);
  router.push({
    path: `/manage/instances/${row.id}`,
    query: projectId ? { project_id: String(projectId) } : {},
  });
}
function removeOne(row: Agent) {
  const dialog = DialogPlugin.confirm({
    header: `删除${TERMS.INSTANCE}`,
    body: '你确定要删除该主机？',
    confirmBtn: '确定',
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await instanceApi.remove(row.id);
        MessagePlugin.success('删除成功！');
        await reloadAll();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
      dialog.hide();
    },
  });
}
function openTerminal(row: Agent) {
  // 远程终端页读取 query.agent_id 预选主机（同项目上下文）。
  router.push({
    path: '/manage/terminal',
    query: { project_id: projectId.value || undefined, agent_id: row.id },
  });
}

async function batchSetStatus(status: 'allowed' | 'blocked') {
  const ids = [...selected.value];
  if (ids.length === 0) return;
  const label = status === 'allowed' ? '准入' : '禁用';
  const dialog = DialogPlugin.confirm({
    header: `批量${label}`,
    body: `确认将选中的 ${ids.length} 台主机批量${label}？${status === 'blocked' ? '禁用后节点将拒绝注册与心跳。' : ''}`,
    confirmBtn: { content: `确认${label}`, theme: status === 'blocked' ? 'danger' : 'primary' },
    cancelBtn: '取消',
    onConfirm: async () => {
      dialog.hide();
      let okCount = 0;
      const failures: string[] = [];
      // 保持逐台提交的顺序，单台失败仍继续处理剩余主机。
      await ids.reduce(async (previous, id) => {
        await previous;
        try {
          await manageApi.updateAgentStatus(id, status);
          okCount += 1;
        } catch (error: any) {
          failures.push(`#${id}: ${error?.message || '失败'}`);
        }
      }, Promise.resolve());
      if (failures.length === 0) {
        MessagePlugin.success(`已批量${label} ${okCount} 台主机`);
      } else {
        MessagePlugin.warning(`成功 ${okCount} 台，失败 ${failures.length} 台：${failures.slice(0, 3).join('；')}`);
      }
      selected.value = [];
      await reloadAll();
    },
  });
}

async function batchRemove() {
  const dialog = DialogPlugin.confirm({
    header: '批量删除',
    body: `确认删除选中的 ${selected.value.length} 个主机？`,
    onConfirm: async () => {
      try {
        await instanceApi.batchRemove(projectId.value, selected.value);
        MessagePlugin.success('删除成功！');
        selected.value = [];
        await reloadAll();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
      dialog.hide();
    },
  });
}

onMounted(async () => {
  updateWidth();
  media.addEventListener('change', updateWidth);
  await bindScope();
  await reloadAll();
});
onBeforeUnmount(() => {
  media.removeEventListener('change', updateWidth);
  requestGeneration += 1;
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.host-list-page {
  padding: 20px 32px;
}

.ownership-view {
  .ownership-search-toggle { margin: 0 0 8px; }
  :deep(.manage-search-box) { padding: 12px 16px 6px; }
  :deep(.manage-search-box__items) { align-items: baseline; }
  :deep(.manage-search-box__items > .el-button) { align-self: flex-start; min-height: 32px; }
  @media (max-width: 780px) {
    padding: 14px;
    :deep(.manage-search-box) { flex-direction: column; gap: 4px; padding: 12px; }
    :deep(.manage-search-box__items) { width: 100%; }
    :deep(.manage-search-box .el-form-item) { width: 100%; min-width: 0; }
    :deep(.manage-search-box .el-form-item__label) { min-width: 88px; justify-content: flex-start; }
    :deep(.manage-search-box .el-select) { max-width: 100%; }
    :deep(.el-pagination) { flex-wrap: wrap; }
  }
}

.host-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 4px;
}

.link-filter {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 8px;

  &__count {
    flex-shrink: 0;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.import-tip {
  margin: 0 0 12px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.import-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0 16px;
}

// 状态圆点图例：项级 flex 换行——窄卡下整项挪到下一行，而不是逐字竖排折行
.dot-line {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 8px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--td-text-color-secondary, rgba(0, 0, 0, 0.6));
    white-space: nowrap;
  }
}

.dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
</style>
