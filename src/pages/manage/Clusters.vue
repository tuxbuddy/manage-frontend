<template>
  <!-- 环境列表：复刻原版 instance/cluster（tool-box 创建环境 + 筛选 + 环境表 +
       删除需输入环境名确认 + 修改名称 + 映射导入 + 内核分布）。 -->
  <div class="page-container">
    <tool-box :create-text="`创建${TERMS.CLUSTER}`" @create="openCreate">
      <template #left>
        <el-button plain @click="reload">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
      </template>
      <template #right />
    </tool-box>

    <search-box show-reset @query="reload" @reset="clearFilters">
      <el-form-item :label="`${TERMS.CLUSTER}名称`">
        <el-input v-model="keyword" clearable placeholder="按名称过滤" @enter="reload"/>
      </el-form-item>
    </search-box>

    <div class="cluster-stats">
      <div class="cluster-stat">
        <div class="cluster-stat__label">{{ TERMS.CLUSTER }}数</div>
        <div class="cluster-stat__num">{{ rows.length }}</div>
      </div>
      <div class="cluster-stat">
        <div class="cluster-stat__label">{{ TERMS.INSTANCE }}总数</div>
        <div class="cluster-stat__num">{{ totalAgents }}</div>
      </div>
      <div class="cluster-stat">
        <div class="cluster-stat__label">未归属{{ TERMS.CLUSTER }}</div>
        <div class="cluster-stat__num">{{ unassigned }}</div>
      </div>
    </div>

    <MTable row-key="id" hover stripe :data="filteredRows" :columns="columns" :loading="loading" :empty="`暂无${TERMS.CLUSTER}`">
      <template #name="{ row }">
        <el-link underline="never" type="primary" @click="openInstances(row)">{{ row.name }}</el-link>
      </template>
      <template #created_at="{ row }">{{ formatTime(row.created_at, 'm') }}</template>
      <template #action="{ row }">
        <el-space :size="8" separator="|">
          <el-link underline="never" type="primary" @click="openInstances(row)">{{ TERMS.INSTANCE }}</el-link>
          <el-link underline="never" type="primary" @click="openRename(row)">修改名称</el-link>
          <el-link underline="never" type="primary" @click="openMapping(row)">映射导入</el-link>
          <el-link underline="never" type="danger" @click="openDelete(row)">删除</el-link>
        </el-space>
      </template>
    </MTable>

    <template v-if="visibleKernels.length">
      <card-info card-title="内核分布">
        <MTable row-key="key" size="small" :data="visibleKernels" :columns="kernelColumns"/>
      </card-info>
    </template>

    <!-- 创建环境 -->
    <el-dialog v-model="createVisible" :title="`创建${TERMS.CLUSTER}`"  width="520px" :close-on-click-modal="false">
      <el-form label-position="top" @submit.prevent="submitCreate">
        <el-form-item :label="`${TERMS.CLUSTER}名称`" help="必填">
          <el-input v-model="createName" placeholder="请输入名称"/>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="createDesc" :autosize="{ minRows: 2 }" type="textarea" />
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="createVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="createSaving">确认</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 修改名称 -->
    <el-dialog v-model="renameVisible" :title="`修改${TERMS.CLUSTER}名称`"  width="420px" :close-on-click-modal="false">
      <el-form label-position="top" @submit.prevent="submitRename">
        <el-form-item :label="`${TERMS.CLUSTER}名称`" help="环境名称不能为空">
          <el-input v-model="renameName" placeholder="请输入名称"/>
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="renameVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="renameSaving">保存</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 删除：输入环境名确认（复刻原版强确认） -->
    <el-dialog v-model="deleteVisible" :title="`删除${TERMS.CLUSTER}`"  width="480px" :close-on-click-modal="false">
      <el-alert type="warning">
        这将永久删除您的环境，包括环境下面的机器，所有关联环境或环境下面的机器的功能将受到影响，确定要继续吗？
      </el-alert>
      <el-form label-position="top" @submit.prevent="submitDelete">
        <el-form-item label="请确认你要删除的环境名">
          <el-input v-model="deleteName" :placeholder="deleteRow?.name"/>
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="deleteVisible = false">取消</el-button>
            <el-button type="danger" native-type="submit" :disabled="deleteName !== (deleteRow?.name || '')" :loading="deleteSaving">
              删除
            </el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 映射导入 -->
    <el-dialog v-model="mappingVisible" :title="`关联主机 · ${mappingCluster?.name || ''}`"  width="680px" :close-on-click-modal="false">
      <el-form label-position="top">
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
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { useRouter } from 'vue-router';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  instanceApi,
  instanceStatsApi,
  type Cluster,
  type KernelStat,
  type ProjectOverview,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { TERMS } from '@/manage/terms';
import { useProjectScope } from '@/manage/projectScope';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import CardInfo from '@/manage/components/CardInfo.vue';

defineOptions({ name: 'ManageClusters' });

const router = useRouter();
const { projectId, bindScope } = useProjectScope();

const rows = ref<Cluster[]>([]);
const keyword = ref('');
const renameRow = ref<Cluster | null>(null);

usePublishSelection(() => {
  const row = renameRow.value;
  if (row) return { kind: '环境', id: row.id, name: row.name };
  const filter: Record<string, unknown> = { kind: '环境列表', count: rows.value.length };
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});
const overview = ref<ProjectOverview | null>(null);
const kernels = ref<KernelStat[]>([]);
const kernelStats = ref<Array<{ key: string; cluster: string; kernel: string; count: number }>>([]);
const loading = ref(false);

const columns = [
  { colKey: 'name', title: TERMS.CLUSTER, width: 240 },
  { colKey: 'agent_count', title: `${TERMS.INSTANCE}数量`, width: 140 },
  { colKey: 'description', title: '描述', ellipsis: true },
  // 原版环境列表有「创建人」列；老数据未记录时显示 '-'
  { colKey: 'creator_name', title: '创建人', width: 120, ellipsis: true },
  { colKey: 'created_at', title: '创建时间', width: 200 },
  { colKey: 'action', title: '操作', width: 240, fixed: 'right' },
];

const kernelColumns = [
  { colKey: 'cluster', title: TERMS.CLUSTER, width: 200 },
  { colKey: 'kernel', title: '内核版本', ellipsis: true },
  { colKey: 'count', title: `${TERMS.INSTANCE}数`, width: 120 },
];

const filteredRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return rows.value;
  return rows.value.filter((item) => item.name.toLowerCase().includes(kw));
});

// 内核分布跟随上面的名称过滤，避免筛选后还挂着别的环境数据。
const visibleKernels = computed(() => {
  const names = new Set(filteredRows.value.map((item) => item.name));
  return kernelStats.value.filter((item) => names.has(item.cluster));
});
const totalAgents = computed(() => overview.value?.machine_count ?? 0);
const unassigned = computed(() => {
  const assigned = rows.value.reduce((sum, item) => sum + (item.agent_count || 0), 0);
  return Math.max(0, totalAgents.value - assigned);
});

async function reload() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const [clusterData, overviewData] = await Promise.all([
      instanceApi.listClusters(projectId.value),
      instanceApi.overview(projectId.value),
    ]);
    rows.value = clusterData.list || [];
    overview.value = overviewData;
    // 服务端的内核聚合只返回 {kernel, count}，不带环境名，
    // 直接渲染会让「环境」列永远是空的；这里按环境分别查一次再拼装。
    const perCluster = await Promise.all(
      rows.value.map(async (cluster) => {
        const data = await instanceStatsApi.kernelStats(projectId.value, { cluster_id: cluster.id });
        return (data.list || []).map((item) => ({
          key: `${cluster.id}::${item.kernel}`,
          cluster: cluster.name,
          // 后端对未上报内核的主机聚合为 "unknown"，界面统一汉化
          kernel: item.kernel === 'unknown' ? '未知' : item.kernel,
          count: item.count,
        }));
      }),
    );
    kernelStats.value = perCluster.flat();
    kernels.value = kernelStats.value;
  } catch (error: any) {
    notifyError(error, `加载${TERMS.CLUSTER}失败`);
  } finally {
    loading.value = false;
  }
}

function clearFilters() {
  keyword.value = '';
  reload();
}

// 创建
const createVisible = ref(false);
const createSaving = ref(false);
const createName = ref('');
const createDesc = ref('');
function openCreate() {
  createName.value = '';
  createDesc.value = '';
  createVisible.value = true;
}
async function submitCreate() {
  if (!createName.value.trim()) {
    MessagePlugin.warning(`${TERMS.CLUSTER}名称不能为空`);
    return;
  }
  createSaving.value = true;
  try {
    await instanceApi.createCluster(projectId.value, {
      name: createName.value.trim(),
      description: createDesc.value.trim() || undefined,
    });
    MessagePlugin.success('创建成功！');
    createVisible.value = false;
    reload();
  } catch (error: any) {
    notifyError(error, '创建失败');
  } finally {
    createSaving.value = false;
  }
}

// 重命名
const renameVisible = ref(false);
const renameSaving = ref(false);
const renameName = ref('');
function openRename(row: Cluster) {
  renameRow.value = row;
  renameName.value = row.name;
  renameVisible.value = true;
}
async function submitRename() {
  if (!renameRow.value || !renameName.value.trim()) {
    MessagePlugin.warning(`${TERMS.CLUSTER}名称不能为空`);
    return;
  }
  renameSaving.value = true;
  try {
    await instanceApi.updateCluster(renameRow.value.id, { name: renameName.value.trim() });
    MessagePlugin.success('修改成功！');
    renameVisible.value = false;
    reload();
  } catch (error: any) {
    notifyError(error, '修改失败');
  } finally {
    renameSaving.value = false;
  }
}

// 删除（输入名称强确认）
const deleteVisible = ref(false);
const deleteSaving = ref(false);
const deleteRow = ref<Cluster | null>(null);
const deleteName = ref('');
function openDelete(row: Cluster) {
  deleteRow.value = row;
  deleteName.value = '';
  deleteVisible.value = true;
}
async function submitDelete() {
  if (!deleteRow.value || deleteName.value !== deleteRow.value.name) return;
  deleteSaving.value = true;
  try {
    await instanceApi.deleteCluster(deleteRow.value.id);
    MessagePlugin.success('删除成功！');
    deleteVisible.value = false;
    reload();
  } catch (error: any) {
    notifyError(error, '删除失败');
  } finally {
    deleteSaving.value = false;
  }
}

// 映射导入
const mappingVisible = ref(false);
const mappingSaving = ref(false);
const mappingCluster = ref<Cluster | null>(null);
const mappingText = ref('');
function openMapping(row: Cluster) {
  mappingCluster.value = row;
  mappingText.value = '';
  mappingVisible.value = true;
}
async function submitMapping() {
  if (!mappingCluster.value) return;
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
      cluster_id: mappingCluster.value.id, instances,
    });
    MessagePlugin.success(`已归入环境 ${result.assigned} 个主机`);
    if (result.failures?.length) {
      MessagePlugin.warning(`失败 ${result.failures.length} 条：${result.failures[0]}`);
    }
    mappingVisible.value = false;
    reload();
  } catch (error: any) {
    notifyError(error, '导入失败');
  } finally {
    mappingSaving.value = false;
  }
}

function openInstances(row: Cluster) {
  router.push({ path: '/manage/instances', query: { project_id: String(projectId.value || ''), cluster_id: String(row.id) } });
}

onMounted(async () => {
  await bindScope();
  reload();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.cluster-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 12px;
}

.cluster-stat {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__label {
    margin-bottom: 4px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__num {
    font-size: 26px;
    font-weight: 600;
  }
}
</style>
