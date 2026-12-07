<template>
  <t-card :bordered="false" title="集群管理">
    <template #actions>
      <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="reload">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="reload">刷新</t-button>
    </template>

    <div class="manage-toolbar">
      <t-input v-model="clusterName" placeholder="新集群名称" style="width: 220px" />
      <t-input v-model="clusterDesc" placeholder="描述（可选）" style="width: 260px" />
      <t-button theme="primary" :disabled="!projectId || !clusterName.trim()" @click="createCluster">新建集群</t-button>
      <t-input v-model="keyword" placeholder="搜索集群名称" clearable style="width: 220px" @enter="reload" />
    </div>

    <div class="manage-stat-row">
      <div class="manage-stat"><span>集群数</span><b>{{ rows.length }}</b></div>
      <div class="manage-stat"><span>实例总数</span><b>{{ totalAgents }}</b></div>
      <div class="manage-stat"><span>未归属集群</span><b>{{ unassigned }}</b></div>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="暂无集群" />
      <t-table v-else row-key="id" hover stripe size="small" :data="filteredRows" :columns="columns">
        <template #name="{ row }">
          <t-link theme="primary" @click="openInstances(row)">{{ row.name }}</t-link>
        </template>
        <template #created_at="{ row }">{{ formatTime(row.created_at) }}</template>
        <template #action="{ row }">
          <t-space size="small">
            <t-button variant="text" size="small" @click="openInstances(row)">实例</t-button>
            <t-button variant="text" size="small" @click="rename(row)">修改名称</t-button>
            <t-button variant="text" size="small" @click="openMapping(row)">映射导入</t-button>
            <t-button variant="text" size="small" theme="danger" @click="remove(row)">删除</t-button>
          </t-space>
        </template>
      </t-table>
    </t-loading>

    <t-divider>集群内核分布</t-divider>
    <t-table row-key="kernel" size="small" :data="kernels" :columns="kernelColumns" />

    <t-dialog v-model:visible="mappingVisible" :header="`集群映射导入 · ${mappingCluster?.name || ''}`"
      :footer="false" width="680px">
      <t-form label-align="top">
        <t-form-item label="实例列表（每行：IP 或 UUID，可选第三列固资）">
          <t-textarea v-model="mappingText" :autosize="{ minRows: 8, maxRows: 16 }"
            placeholder="10.0.0.1,aa:bb:cc:dd:ee:01,ASSET-001&#10;10.0.0.2" />
        </t-form-item>
        <t-button theme="primary" :loading="mappingSaving" @click="submitMapping">导入</t-button>
      </t-form>
    </t-dialog>

    <t-dialog v-model:visible="renameVisible" header="修改集群名称" :footer="false" width="420px">
      <t-form label-align="top" @submit="submitRename">
        <t-form-item label="集群名称">
          <t-input v-model="renameName" placeholder="请输入集群名称" />
        </t-form-item>
        <div class="manage-dialog-actions">
          <t-button variant="outline" @click="renameVisible = false">取消</t-button>
          <t-button theme="primary" type="submit" :loading="renameSaving">保存</t-button>
        </div>
      </t-form>
    </t-dialog>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import {
  instanceApi, instanceStatsApi, manageApi,
  type Cluster, type KernelStat, type Project, type ProjectOverview,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

const router = useRouter();
const route = useRoute();
const projects = ref<Project[]>([]);
const projectId = ref(0);
const rows = ref<Cluster[]>([]);
const kernels = ref<KernelStat[]>([]);
const overview = ref<ProjectOverview | null>(null);
const loading = ref(false);
const clusterName = ref('');
const clusterDesc = ref('');
const keyword = ref('');
const mappingVisible = ref(false);
const mappingSaving = ref(false);
const mappingCluster = ref<Cluster | null>(null);
const mappingText = ref('');
const renameVisible = ref(false);
const renameSaving = ref(false);
const renameTarget = ref<Cluster | null>(null);
const renameName = ref('');

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'name', title: '集群名称', width: 200 },
  { colKey: 'description', title: '描述', ellipsis: true },
  { colKey: 'agent_count', title: '实例数', width: 100 },
  { colKey: 'created_at', title: '创建时间', width: 180 },
  { colKey: 'action', title: '操作', width: 320 },
];
const kernelColumns = [
  { colKey: 'kernel', title: '内核', width: 240 },
  { colKey: 'count', title: '实例数', width: 100 },
];

const filteredRows = computed(() => {
  const search = keyword.value.trim().toLowerCase();
  if (!search) return rows.value;
  return rows.value.filter((item) => item.name.toLowerCase().includes(search));
});
const totalAgents = computed(() => rows.value.reduce((sum, item) => sum + (item.agent_count || 0), 0));
const unassigned = computed(() =>
  Math.max(0, (overview.value?.machine_count || 0) - totalAgents.value));

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  const fromQuery = Number(route.query.project_id || 0);
  if (fromQuery && projects.value.some((item) => item.id === fromQuery)) {
    projectId.value = fromQuery;
  }
  if (!projectId.value && projects.value.length) projectId.value = projects.value[0].id;
}
async function reload() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const [clusterData, kernelData, overviewData] = await Promise.all([
      instanceApi.listClusters(projectId.value),
      instanceStatsApi.kernelStats(projectId.value, {}),
      instanceApi.overview(projectId.value),
    ]);
    rows.value = clusterData.list || [];
    kernels.value = kernelData.list || [];
    overview.value = overviewData;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载集群失败');
  } finally {
    loading.value = false;
  }
}
async function createCluster() {
  const name = clusterName.value.trim();
  if (!name) return;
  try {
    await instanceApi.createCluster(projectId.value, { name, description: clusterDesc.value.trim() });
    clusterName.value = '';
    clusterDesc.value = '';
    MessagePlugin.success('集群已创建');
    await reload();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建集群失败');
  }
}
function openInstances(row: Cluster) {
  router.push({ path: '/manage/instances', query: { cluster_id: String(row.id), project_id: String(projectId.value) } });
}
function rename(row: Cluster) {
  renameTarget.value = row;
  renameName.value = row.name;
  renameVisible.value = true;
}
async function submitRename() {
  const name = renameName.value.trim();
  if (!renameTarget.value || !name) return;
  renameSaving.value = true;
  try {
    await instanceApi.updateCluster(renameTarget.value.id, { name });
    MessagePlugin.success('已修改');
    renameVisible.value = false;
    await reload();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '修改失败');
  } finally {
    renameSaving.value = false;
  }
}
function remove(row: Cluster) {
  const dialog = DialogPlugin.confirm({
    header: '删除集群',
    body: `确认删除集群「${row.name}」？仍有实例归属时会被拒绝。`,
    theme: 'danger',
    confirmBtn: '删除',
    onConfirm: async () => {
      try {
        await instanceApi.deleteCluster(row.id);
        MessagePlugin.success('集群已删除');
        await reload();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
    },
  });
  dialog.show();
}
function openMapping(row: Cluster) {
  mappingCluster.value = row;
  mappingText.value = '';
  mappingVisible.value = true;
}
async function submitMapping() {
  if (!mappingCluster.value) return;
  const instances = mappingText.value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [first, second, third] = line.split(',').map((item) => item.trim());
    return { ip: first, asset_id: second || '', agent_uuid: third || '' };
  });
  if (!instances.length) {
    MessagePlugin.warning('请输入实例列表');
    return;
  }
  mappingSaving.value = true;
  try {
    const result = await instanceApi.importClusterMappings(projectId.value, {
      cluster_id: mappingCluster.value.id, instances,
    });
    MessagePlugin.success(`已归入集群 ${result.assigned} 个实例`);
    if (result.failures?.length) MessagePlugin.warning(`失败 ${result.failures.length} 条`);
    mappingVisible.value = false;
    await reload();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '导入失败');
  } finally {
    mappingSaving.value = false;
  }
}

onMounted(async () => {
  try {
    await loadProjects();
    await reload();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>