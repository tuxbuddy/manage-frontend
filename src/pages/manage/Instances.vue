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

      <t-divider>内核分布</t-divider>
      <div class="manage-toolbar">
        <t-tag v-for="item in kernelStats" :key="item.kernel" variant="outline">
          {{ item.kernel }}：{{ item.count }}
        </t-tag>
        <t-empty v-if="kernelStats.length === 0" title="暂无内核数据" />
      </div>

      <t-divider>业务实例数</t-divider>
      <t-table row-key="row_key" size="small" :data="businessRows" :columns="businessColumns" />

      <t-divider>集群</t-divider>
      <div class="manage-toolbar">
        <t-input v-model="clusterName" placeholder="新集群名称" style="width: 220px" />
        <t-button variant="outline" :disabled="!projectId" @click="createCluster">新建集群</t-button>
        <t-button variant="outline" :disabled="!projectId" @click="openMapping">集群映射导入</t-button>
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
        <t-tag v-if="clusterFilter" closable variant="light" @close="clearClusterFilter">
          集群：{{ clusterFilterName || clusterFilter }}
        </t-tag>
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

    <t-dialog v-model:visible="mappingVisible" header="集群映射导入" :footer="false" width="680px">
      <t-form label-align="top">
        <t-form-item label="目标集群">
          <t-select v-model="mappingCluster" clearable placeholder="选择集群">
            <t-option v-for="c in clusters" :key="c.id" :value="c.id" :label="c.name" />
          </t-select>
        </t-form-item>
        <t-form-item label="实例列表（每行：IP 或 UUID，可选第三列固资）">
          <t-textarea v-model="mappingText" :autosize="{ minRows: 8, maxRows: 16 }"
            placeholder="10.0.0.1,aa:bb:cc:dd:ee:01,ASSET-001&#10;10.0.0.2" />
        </t-form-item>
        <t-button theme="primary" :loading="mappingSaving" @click="submitMapping">导入</t-button>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import {
  instanceApi,
  instanceStatsApi,
  manageApi,
  type Agent,
  type BusinessCount,
  type Cluster,
  type KernelStat,
  type Project,
  type ProjectOverview,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

const route = useRoute();
const clusterFilter = ref(Number(route.query.cluster_id || 0));
const clusterFilterName = computed(() =>
  clusters.value.find((item) => item.id === clusterFilter.value)?.name || '');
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
const kernelStats = ref<KernelStat[]>([]);
const businessCounts = ref<BusinessCount[]>([]);
const businessColumns = [
  { colKey: 'business_level1', title: '业务线 1', width: 160 },
  { colKey: 'business_level2', title: '业务线 2', width: 160 },
  { colKey: 'business_level3', title: '业务线 3', width: 160 },
  { colKey: 'count', title: '实例数', width: 100 },
];
const businessRows = computed(() =>
  businessCounts.value.map((item, index) => ({ ...item, row_key: `biz-${index}` })),
);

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

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  const fromQuery = Number(route.query.project_id || 0);
  if (fromQuery && projects.value.some((item) => item.id === fromQuery)) {
    projectId.value = fromQuery;
  }
  if (!projectId.value && projects.value.length > 0) {
    projectId.value = projects.value[0].id;
  }
}
function clearClusterFilter() {
  clusterFilter.value = 0;
  const query = { ...route.query };
  delete query.cluster_id;
  router.replace({ path: route.path, query });
  reload();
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
      cluster_id: clusterFilter.value || undefined,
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
async function loadStats() {
  if (!projectId.value) return;
  try {
    const [kernelData, businessData] = await Promise.all([
      instanceStatsApi.kernelStats(projectId.value, {}),
      instanceStatsApi.businessCounts(projectId.value, {}),
    ]);
    kernelStats.value = kernelData.list || [];
    businessCounts.value = businessData.list || [];
  } catch {
    kernelStats.value = [];
    businessCounts.value = [];
  }
}
async function reloadAll() {
  await Promise.all([loadClusters(), loadOverview(), loadStats()]);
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
    MessagePlugin.warning('请选择目标集群');
    return;
  }
  const instances = mappingText.value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [first, second, third] = line.split(',').map((item) => item.trim());
    if (first.includes(':') || /^[0-9a-f-]{8,}$/i.test(first)) {
      return { agent_uuid: first, ip: second || '', asset_id: third || '' };
    }
    return { ip: first, asset_id: second || '' };
  });
  if (instances.length === 0) {
    MessagePlugin.warning('请输入实例列表');
    return;
  }
  mappingSaving.value = true;
  try {
    const result = await instanceApi.importClusterMappings(projectId.value, {
      cluster_id: mappingCluster.value, instances,
    });
    MessagePlugin.success(`已归入集群 ${result.assigned} 个实例`);
    if (result.failures?.length) {
      MessagePlugin.warning(`失败 ${result.failures.length} 条：${result.failures[0]}`);
    }
    mappingVisible.value = false;
    await reloadAll();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '导入失败');
  } finally {
    mappingSaving.value = false;
  }
}

const router = useRouter();
function openDetail(row: Agent) {
  router.push(`/manage/instances/${row.id}`);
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