<template>
  <div>
    <t-card :bordered="false" title="实例与集群">
      <template #actions>
        <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="reloadAll">
          <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
        </t-select>
        <t-button variant="outline" :loading="loading" @click="reloadAll">刷新</t-button>
        <t-button theme="primary" :disabled="!projectId" @click="openImport">导入资产</t-button>
      </template>

      <div v-if="overview" class="manage-stat-grid">
        <div class="manage-stat"><span>实例总数</span><b>{{ overview.machine_count }}</b></div>
        <div class="manage-stat"><span>物理机</span><b>{{ overview.physical_machine_count }}</b></div>
        <div class="manage-stat"><span>虚拟机</span><b>{{ overview.virtual_machine_count }}</b></div>
        <div class="manage-stat"><span>在线 Agent</span><b>{{ overview.online_count }}</b></div>
        <div class="manage-stat"><span>离线</span><b>{{ overview.offline_count }}</b></div>
        <div class="manage-stat"><span>未装 Agent</span><b>{{ overview.agent_missing_count }}</b></div>
        <div class="manage-stat"><span>已封禁</span><b>{{ overview.blocked_count }}</b></div>
        <div class="manage-stat"><span>集群</span><b>{{ overview.cluster_count }}</b></div>
      </div>

      <t-divider>集群</t-divider>
      <div class="manage-toolbar">
        <t-input v-model="clusterName" placeholder="新集群名称" style="width: 220px" />
        <t-button variant="outline" :disabled="!projectId" @click="createCluster">新建集群</t-button>
        <t-tag v-for="c in clusters" :key="c.id" closable @close="removeCluster(c)">
          {{ c.name }}（{{ c.agent_count }}）
        </t-tag>
        <t-empty v-if="clusters.length === 0" title="暂无集群" />
      </div>
    </t-card>

    <t-card :bordered="false" title="实例列表" class="manage-section">
      <div class="manage-toolbar">
        <t-select v-model="status" style="width: 140px" @change="reload">
          <t-option value="" label="全部准入" />
          <t-option value="allowed" label="allowed" />
          <t-option value="blocked" label="blocked" />
        </t-select>
        <t-input v-model="keyword" placeholder="主机名 / IP / MAC / 固资" clearable style="width: 260px" @enter="reload" />
        <t-button variant="outline" @click="reload">查询</t-button>
        <t-button variant="outline" :disabled="selected.length === 0" theme="danger" @click="batchRemove">
          批量删除（{{ selected.length }}）
        </t-button>
      </div>
      <t-loading :loading="loading">
        <t-empty v-if="!loading && rows.length === 0" title="暂无实例" />
        <t-table
          v-else
          row-key="id"
          hover
          stripe
          :data="rows"
          :columns="columns"
          :selected-row-keys="selected"
          @select-change="(keys: number[]) => (selected = keys)"
        >
          <template #online="{ row }">
            <t-tag :theme="row.online === 'online' ? 'success' : 'default'" variant="light">
              {{ row.online === 'online' ? '在线' : '离线' }}
            </t-tag>
          </template>
          <template #agent_installed="{ row }">
            <t-tag :theme="row.agent_installed ? 'success' : 'warning'" variant="light">
              {{ row.agent_installed ? '已安装' : '未安装' }}
            </t-tag>
          </template>
          <template #action="{ row }">
            <t-space size="small">
              <t-button variant="text" size="small" @click="openDetail(row)">详情</t-button>
              <t-button variant="text" size="small" theme="danger" @click="removeOne(row)">删除</t-button>
            </t-space>
          </template>
        </t-table>
      </t-loading>
      <div v-if="total > 0" class="manage-pager">
        <t-pagination v-model="page" v-model:pageSize="pageSize" :total="total" @change="loadInstances" />
      </div>
    </t-card>

    <t-dialog v-model:visible="importVisible" header="导入资产" :footer="false" width="640px">
      <p class="manage-tip">单条填写，或粘贴 JSON 数组批量导入；未安装 agent 的资产会在 agent 注册后按 MAC 自动认领。</p>
      <t-form :data="importForm" label-align="top" @submit="submitImport">
        <div class="manage-form-grid">
          <t-form-item label="主机名"><t-input v-model="importForm.hostname" /></t-form-item>
          <t-form-item label="IP"><t-input v-model="importForm.ip" /></t-form-item>
          <t-form-item label="MAC"><t-input v-model="importForm.mac" /></t-form-item>
          <t-form-item label="集群">
            <t-select v-model="importForm.cluster_id" clearable>
              <t-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name" />
            </t-select>
          </t-form-item>
          <t-form-item label="固资"><t-input v-model="importForm.asset_id" /></t-form-item>
          <t-form-item label="SN"><t-input v-model="importForm.sn" /></t-form-item>
          <t-form-item label="设备类型">
            <t-select v-model="importForm.server_sub_type">
              <t-option value="physical" label="物理机" />
              <t-option value="virtual" label="虚拟机" />
            </t-select>
          </t-form-item>
          <t-form-item label="负责人"><t-input v-model="importForm.maintainer" /></t-form-item>
        </div>
        <t-form-item label="批量 JSON">
          <t-textarea v-model="importJSON" :autosize="{ minRows: 3, maxRows: 8 }" placeholder='[{"hostname":"node-1","ip":"10.0.0.1","mac":"aa:bb:cc:dd:ee:01"}]' />
        </t-form-item>
        <div class="manage-dialog-actions">
          <t-button variant="outline" @click="importVisible = false">取消</t-button>
          <t-button theme="primary" type="submit" :loading="importing">导入</t-button>
        </div>
      </t-form>
    </t-dialog>

    <t-drawer v-model:visible="detailVisible" :header="`实例详情 · ${current?.hostname || ''}`" size="720px" :footer="false">
      <t-loading :loading="detailLoading">
        <t-form v-if="current" :data="assetForm" label-align="top">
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
          </div>
          <t-button theme="primary" :loading="saving" @click="saveAsset">保存资产信息</t-button>
        </t-form>
        <t-divider>软件包（{{ inventory?.packages?.length || 0 }}）</t-divider>
        <t-table v-if="inventory" row-key="id" size="small" :data="inventory.packages" :columns="packageColumns" />
        <t-divider>系统参数</t-divider>
        <t-table v-if="inventory" row-key="id" size="small" :data="inventory.system_args" :columns="argColumns" />
      </t-loading>
    </t-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import {
  instanceApi,
  manageApi,
  type Agent,
  type Cluster,
  type InventoryView,
  type Project,
  type ProjectOverview,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

const projects = ref<Project[]>([]);
const projectId = ref<number>(0);
const clusters = ref<Cluster[]>([]);
const overview = ref<ProjectOverview | null>(null);
const rows = ref<Agent[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const status = ref('');
const keyword = ref('');
const loading = ref(false);
const selected = ref<number[]>([]);

const columns = [
  { colKey: 'row-select', type: 'multiple', width: 48 },
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'hostname', title: '主机名', width: 150 },
  { colKey: 'ip', title: 'IP', width: 130 },
  { colKey: 'asset_id', title: '固资', width: 110 },
  { colKey: 'cluster_name', title: '集群', width: 120 },
  { colKey: 'os_display', title: '操作系统', width: 180 },
  { colKey: 'agent_installed', title: 'Agent', width: 100 },
  { colKey: 'online', title: '在线', width: 90 },
  { colKey: 'maintainer', title: '负责人', width: 120 },
  { colKey: 'last_seen_display', title: '最后心跳', width: 170 },
  { colKey: 'action', title: '操作', width: 120 },
];
const tableRows = computed(() =>
  rows.value.map((item) => ({
    ...item,
    cluster_name: clusters.value.find((c) => c.id === item.cluster_id)?.name || '-',
    os_display: [item.os_name, item.os_kernel].filter(Boolean).join(' / ') || item.os_family || '-',
    last_seen_display: formatTime(item.last_seen_at),
  })),
);
const packageColumns = [
  { colKey: 'name', title: '包名', width: 220 },
  { colKey: 'version', title: '版本', width: 160 },
  { colKey: 'release', title: 'Release', width: 140 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'source', title: '来源', width: 80 },
];
const argColumns = [
  { colKey: 'name', title: '参数', width: 220 },
  { colKey: 'value', title: '值', ellipsis: true },
];

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  if (!projectId.value && projects.value.length > 0) {
    projectId.value = projects.value[0].id;
  }
}
async function loadClusters() {
  if (!projectId.value) return;
  const data = await instanceApi.listClusters(projectId.value);
  clusters.value = data.list || [];
}
async function loadOverview() {
  if (!projectId.value) return;
  overview.value = await instanceApi.overview(projectId.value);
}
async function loadInstances() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await instanceApi.listInstances(projectId.value, {
      page: page.value,
      page_size: pageSize.value,
      status: status.value || undefined,
      keyword: keyword.value || undefined,
    });
    rows.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载实例失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  loadInstances();
}
async function reloadAll() {
  await Promise.all([loadClusters(), loadOverview()]);
  reload();
}

const clusterName = ref('');
async function createCluster() {
  if (!clusterName.value.trim()) return;
  try {
    await instanceApi.createCluster(projectId.value, { name: clusterName.value.trim() });
    clusterName.value = '';
    MessagePlugin.success('集群已创建');
    await Promise.all([loadClusters(), loadOverview()]);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建集群失败');
  }
}
function removeCluster(cluster: Cluster) {
  const dialog = DialogPlugin.confirm({
    header: '删除集群',
    body: `确认删除集群「${cluster.name}」？仍有实例归属时会被拒绝。`,
    onConfirm: async () => {
      try {
        await instanceApi.deleteCluster(cluster.id);
        MessagePlugin.success('集群已删除');
        await Promise.all([loadClusters(), reload()]);
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
      dialog.hide();
    },
  });
}

const importVisible = ref(false);
const importing = ref(false);
const importJSON = ref('');
const importForm = reactive({
  hostname: '', ip: '', mac: '', cluster_id: 0, asset_id: '', sn: '',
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
    MessagePlugin.error(error?.message || '导入失败');
  } finally {
    importing.value = false;
  }
}

const detailVisible = ref(false);
const detailLoading = ref(false);
const saving = ref(false);
const current = ref<Agent | null>(null);
const inventory = ref<InventoryView | null>(null);
const assetForm = reactive({
  hostname: '', ip: '', asset_id: '', sn: '', os_name: '', os_kernel: '',
  maintainer: '', maintainer_bak: '', business_level1: '', department: '',
});
async function openDetail(row: Agent) {
  current.value = row;
  Object.assign(assetForm, {
    hostname: row.hostname, ip: row.ip, asset_id: row.asset_id, sn: row.sn,
    os_name: row.os_name, os_kernel: row.os_kernel, maintainer: row.maintainer,
    maintainer_bak: row.maintainer_bak, business_level1: row.business_level1,
    department: row.department,
  });
  detailVisible.value = true;
  detailLoading.value = true;
  try {
    inventory.value = await instanceApi.inventory(row.id);
  } catch (error: any) {
    MessagePlugin.warning(error?.message || '清单加载失败');
  } finally {
    detailLoading.value = false;
  }
}
async function saveAsset() {
  if (!current.value) return;
  saving.value = true;
  try {
    await instanceApi.updateAsset(current.value.id, { ...assetForm });
    MessagePlugin.success('已保存');
    await loadInstances();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}
function removeOne(row: Agent) {
  const dialog = DialogPlugin.confirm({
    header: '删除实例',
    body: `确认删除「${row.hostname || row.ip || row.id}」？`,
    onConfirm: async () => {
      try {
        await instanceApi.remove(row.id);
        MessagePlugin.success('已删除');
        await reloadAll();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
      dialog.hide();
    },
  });
}
async function batchRemove() {
  const dialog = DialogPlugin.confirm({
    header: '批量删除',
    body: `确认删除选中的 ${selected.value.length} 个实例？`,
    onConfirm: async () => {
      try {
        await instanceApi.batchRemove(projectId.value, selected.value);
        MessagePlugin.success('已删除');
        selected.value = [];
        await reloadAll();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
      dialog.hide();
    },
  });
}

onMounted(async () => {
  try {
    await loadProjects();
    await reloadAll();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>

<style scoped>
.manage-stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.manage-stat {
  background: #f7f8fa;
  border-radius: 6px;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.manage-stat b {
  font-size: 22px;
  color: #0052d9;
}
.manage-section {
  margin-top: 16px;
}
.manage-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
</style>