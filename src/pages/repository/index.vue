<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <div class="repository-page">
    <header class="page-toolbar">
      <div class="page-heading">
        <h2>软件仓库</h2>
        <span class="repository-count">{{ pagination.total }} 个仓库</span>
      </div>
      <div class="page-actions">
        <repository-column-settings
          :model-value="selectedColumnKeys"
          :options="columnOptions"
          :defaults="defaultColumns"
          :full-fields="fullFieldColumns"
          @update:model-value="setSelectedColumns"
        />
        <t-button variant="outline" :disabled="selectedRepositoryKeys.length === 0" @click="openBatchConfig">
          <template #icon><file-copy-icon /></template>
          批量 Repo 配置<span v-if="selectedRepositoryKeys.length">（{{ selectedRepositoryKeys.length }}）</span>
        </t-button>
        <t-button variant="outline" @click="viewUpstreamProfiles">
          <template #icon><link-icon /></template>
          上游源
        </t-button>
        <t-button variant="outline" @click="viewStorageNodes">
          <template #icon><server-icon /></template>
          仓库节点
        </t-button>
        <t-tooltip content="导出仓库清单">
          <t-button shape="square" variant="outline" aria-label="导出仓库清单" @click="exportInventory">
            <download-icon />
          </t-button>
        </t-tooltip>
        <t-button variant="outline" @click="openInventoryImport">
          <template #icon><upload-icon /></template>
          导入仓库定义
        </t-button>
        <t-tooltip content="刷新">
          <t-button shape="square" variant="outline" aria-label="刷新" @click="loadRepositories">
            <refresh-icon />
          </t-button>
        </t-tooltip>
        <t-button theme="primary" @click="openCreate">
          <template #icon><add-icon /></template>
          创建仓库
        </t-button>
      </div>
    </header>

    <repository-filter-bar :loading="loading" @submit="search" @reset="resetFilters">
      <t-form layout="inline" :label-width="0" :data="filters" :prevent-submit-default="true" @submit="search">
        <t-form-item name="system_product">
          <t-input-adornment prepend="系统/产品：">
            <t-input v-model="filters.system_product" placeholder="请输入系统/产品" clearable />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="product_version">
          <t-input-adornment prepend="版本：">
            <t-input v-model="filters.product_version" placeholder="请输入版本" clearable />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="type">
          <t-input-adornment prepend="类型：">
            <t-select v-model="filters.type" :options="repositoryTypeOptions" placeholder="请选择类型" clearable />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="architecture">
          <t-input-adornment prepend="架构：">
            <t-select
              v-model="filters.architecture"
              :options="architectureOptions"
              placeholder="请选择架构"
              clearable
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="keyword">
          <t-input-adornment prepend="关键字：">
            <t-input v-model="filters.keyword" placeholder="名称或描述" clearable />
          </t-input-adornment>
        </t-form-item>
        <button type="submit" hidden aria-hidden="true" tabindex="-1" />
      </t-form>
    </repository-filter-bar>

    <div ref="tableHost" class="repository-table-region">
      <t-loading :loading="loading" size="small">
        <t-empty v-if="!loading && repositories.length === 0" title="暂无软件仓库" />
        <t-table
          v-else
          row-key="id"
          hover
          stripe
          :data="repositories"
          :columns="columns"
          :selected-row-keys="selectedRepositoryKeys"
          :pagination="null"
          :header-affixed-top="headerAffixedTop"
          :horizontal-scroll-affixed-bottom="horizontalScrollAffixedBottom"
          class="repository-table"
          @select-change="repositorySelectionChanged"
        >
          <template #name="{ row }">
            <button class="name-link" type="button" :title="row.name" @click="viewRepository(row)">
              {{ row.name }}
            </button>
          </template>
          <template #system_version="{ row }">
            <div class="stacked-cell">
              <span>{{ row.system_product }}</span
              ><span class="secondary-value">{{ row.product_version }}</span>
            </div>
          </template>
          <template #type_architecture="{ row }">
            <div class="stacked-cell">
              <span>{{ repositoryTypeLabel(row.type) }}</span
              ><span class="secondary-value">{{ architectureLabel(row.architecture) }}</span>
            </div>
          </template>
          <template #package_summary="{ row }">
            <div class="stacked-cell numeric-cell">
              <span>{{ Number(row.package_count || 0).toLocaleString() }} 个包</span
              ><span class="secondary-value">内容 {{ formatBytes(row.logical_bytes) }}</span>
            </div>
          </template>
          <template #type="{ row }">
            <t-tag variant="light">{{ repositoryTypeLabel(row.type) }}</t-tag>
          </template>
          <template #architecture="{ row }">{{ architectureLabel(row.architecture) }}</template>
          <template #status="{ row }">
            <t-tag :theme="repositoryStatusTheme(row.status)" variant="light" :title="row.status">
              {{ repositoryStatusLabel(row.status) }}
            </t-tag>
          </template>
          <template #package_count="{ row }">{{ Number(row.package_count || 0).toLocaleString() }}</template>
          <template #logical_bytes="{ row }">{{ formatBytes(row.logical_bytes) }}</template>
          <template #last_sync_at="{ row }">
            <div class="sync-summary">
              <span>{{ formatTimestamp(row.last_sync_at) }}</span>
              <t-tag v-if="row.last_sync_status" :theme="taskStatusTheme(row.last_sync_status)" variant="light">
                {{ taskStatusLabel(row.last_sync_status) }}
              </t-tag>
            </div>
          </template>
          <template #active_revision_id="{ row }">
            <t-tooltip :content="revisionTooltip(row)">
              <span v-if="row.active_revision_id" class="revision-cell">
                <t-tag theme="success" variant="light">已发布</t-tag>
                <span class="mono">{{ shortDigest(row.active_revision_id, 8) }}</span>
              </span>
              <span v-else class="empty-value">尚未发布</span>
            </t-tooltip>
          </template>
          <template #primary_storage_node_id="{ row }">
            <t-tooltip :content="storageNodeTooltip(row.primary_storage_node_id)">
              <span class="storage-node-cell">
                <server-icon />
                <span>{{ storageNodeName(row.primary_storage_node_id) }}</span>
              </span>
            </t-tooltip>
          </template>
          <template #op="{ row }">
            <t-space :size="4">
              <t-tooltip content="查看详情">
                <t-button shape="square" variant="text" aria-label="查看详情" @click="viewRepository(row)">
                  <browse-icon />
                </t-button>
              </t-tooltip>
              <t-tooltip content="编辑">
                <t-button shape="square" variant="text" aria-label="编辑" @click="openEdit(row)">
                  <edit-icon />
                </t-button>
              </t-tooltip>
              <t-tooltip v-if="row.upstream_url" content="同步上游">
                <t-button shape="square" variant="text" aria-label="同步上游" @click="openSync(row)">
                  <play-circle-icon />
                </t-button>
              </t-tooltip>
              <t-tooltip content="删除">
                <t-button shape="square" variant="text" theme="danger" aria-label="删除" @click="openDelete(row)">
                  <delete-icon />
                </t-button>
              </t-tooltip>
            </t-space>
          </template>
        </t-table>
      </t-loading>
    </div>

    <div v-if="pagination.total > 0" class="pagination-row">
      <t-pagination
        v-model="pagination.current"
        v-model:page-size="pagination.pageSize"
        :total="pagination.total"
        :page-size-options="[10, 20, 50]"
        show-jumper
        @change="pageChange"
      />
    </div>

    <repository-form
      v-model:visible="formVisible"
      :project-id="projectId"
      :repository="editingRepository"
      @saved="loadRepositories"
    />

    <t-dialog v-model:visible="inventoryVisible" header="导入仓库定义" width="880px" :footer="false">
      <div class="inventory-import">
        <t-alert theme="info">
          Inventory 只导入 Repository 定义，不恢复
          RPM、仓库版本内容、任务历史、私钥或凭据。导入前必须预览，确认时会再次校验项目版本。
        </t-alert>
        <t-form label-align="top">
          <t-form-item label="Inventory JSON">
            <input type="file" accept="application/json,.json" @change="readInventoryFile" />
            <span class="inventory-file-name">{{ inventoryFileName || '尚未选择文件' }}</span>
          </t-form-item>
          <t-form-item label="目标仓库节点">
            <t-select
              v-model="inventoryDefaultNode"
              :options="storageNodes.map((node) => ({ label: node.name, value: node.id }))"
              placeholder="选择导入后承载 Repository 的节点"
              filterable
            />
          </t-form-item>
          <t-form-item label="冲突处理">
            <t-radio-group v-model="inventoryConflictStrategy" variant="default-filled">
              <t-radio-button :value="1">遇到冲突停止</t-radio-button>
              <t-radio-button :value="2">跳过冲突项</t-radio-button>
              <t-radio-button :value="3">自动重命名</t-radio-button>
            </t-radio-group>
          </t-form-item>
          <t-form-item v-if="inventorySigningKeyRefs.length" label="元数据签名 Key 映射">
            <div class="key-mapping-list">
              <div v-for="sourceRef in inventorySigningKeyRefs" :key="sourceRef" class="key-mapping-row">
                <span class="mono">{{ sourceRef }}</span>
                <span>→</span>
                <t-input
                  v-model="inventorySigningKeyMappings[sourceRef]"
                  placeholder="目标节点 key_ref；留空表示关闭"
                />
              </div>
            </div>
          </t-form-item>
        </t-form>
        <div class="inventory-actions">
          <t-button variant="outline" :loading="inventoryPreviewing" @click="previewInventoryImport">预览导入</t-button>
          <t-button
            theme="primary"
            :loading="inventoryConfirming"
            :disabled="inventoryPreview?.status !== 'READY'"
            @click="confirmInventoryImport"
          >
            确认导入
          </t-button>
        </div>
        <template v-if="inventoryPreview">
          <t-alert v-for="warning in inventoryPreview.warnings || []" :key="warning" theme="warning">{{
            warning
          }}</t-alert>
          <t-table
            row-key="source_repository_id"
            :data="inventoryPreview.items || []"
            :columns="inventoryPreviewColumns"
            :pagination="null"
            size="small"
          >
            <template #target_name="{ row }">{{ row.spec?.name || '-' }}</template>
            <template #action="{ row }">
              <t-tag :theme="row.action === 'ERROR' ? 'danger' : row.action === 'SKIP' ? 'warning' : 'success'">
                {{ row.action }}
              </t-tag>
            </template>
          </t-table>
        </template>
      </div>
    </t-dialog>

    <t-dialog v-model:visible="batchConfigVisible" header="批量生成 Repo 配置" width="760px" :footer="false">
      <div class="batch-config-dialog">
        <div class="batch-config-toolbar">
          <div>
            <strong>已选择 {{ selectedRepositories.length }} 个仓库</strong>
            <span>配置由各仓库现有 GenerateRepositoryConfig API 实时生成</span>
          </div>
          <t-space>
            <t-radio-group v-model="batchConfigImmutable" variant="default-filled">
              <t-radio-button :value="false">current</t-radio-button>
              <t-radio-button :value="true">固定发布版本</t-radio-button>
            </t-radio-group>
            <t-tooltip content="重新生成">
              <t-button shape="square" variant="outline" :loading="batchConfigLoading" @click="generateBatchConfig">
                <refresh-icon />
              </t-button>
            </t-tooltip>
            <t-tooltip content="复制全部配置">
              <t-button shape="square" variant="outline" :disabled="!batchConfigOutput" @click="copyBatchConfig">
                <file-copy-icon />
              </t-button>
            </t-tooltip>
            <t-tooltip content="下载 Repo 配置">
              <t-button shape="square" variant="outline" :disabled="!batchConfigOutput" @click="downloadBatchConfig">
                <download-icon />
              </t-button>
            </t-tooltip>
          </t-space>
        </div>
        <t-alert v-if="batchConfigFailures.length" theme="warning">
          以下仓库未能生成配置：{{ batchConfigFailures.join('；') }}。其余仓库配置仍可复制或下载。
        </t-alert>
        <t-loading :loading="batchConfigLoading" size="small">
          <pre class="batch-config-output">{{ batchConfigOutput || '请选择已发布的仓库生成配置' }}</pre>
        </t-loading>
      </div>
    </t-dialog>

    <t-dialog
      v-model:visible="syncVisible"
      header="同步上游仓库"
      :confirm-btn="{ content: '开始同步', loading: syncSubmitting }"
      @confirm="confirmSync"
    >
      <p>
        仓库：<strong>{{ syncingRepository?.name }}</strong>
      </p>
      <p class="sync-upstream">上游：{{ syncingRepository?.upstream_url }}</p>
      <t-alert v-if="!syncingRepository?.include_packages?.length" theme="warning">
        当前未设置 include
        规则，将同步该上游中符合架构的全部软件包。发行版仓库通常较大，建议先编辑仓库，选择常用包组或填写自定义 include
        规则。
      </t-alert>
      <t-alert v-else theme="info">
        本次仅同步 {{ syncingRepository.include_packages.join('、') }}，并应用现有 exclude 规则。
      </t-alert>
    </t-dialog>

    <t-dialog
      v-model:visible="deleteVisible"
      header="删除软件仓库"
      theme="warning"
      :confirm-btn="{
        content: '确认删除',
        theme: 'danger',
        loading: deleteChecking || deleteSubmitting,
        disabled:
          deleteChecking ||
          deleteCheckFailed ||
          deleteHasBlockingContent ||
          deleteConfirmName !== deletingRepository?.name,
      }"
      @confirm="confirmDelete"
    >
      <t-alert v-if="deleteCheckFailed" theme="error">
        无法确认仓库是否为空，请刷新后重试。为避免误删，本次暂不允许继续。
      </t-alert>
      <t-alert v-else-if="deleteHasBlockingContent" theme="warning">
        当前仓库仍有 {{ deleteContentSummary }}，请先在仓库详情中处理后再删除。
      </t-alert>
      <t-alert v-else-if="!deleteChecking" theme="info">
        当前发布版本已无软件包，GPG 公钥已清空，且没有进行中的任务，可以删除仓库定义。隔离项不阻断删除，
        删除时会清理其元数据；历史仓库版本及任务记录将继续保留用于审计。
      </t-alert>
      <template v-if="!deleteChecking && !deleteCheckFailed && !deleteHasBlockingContent">
        <p>请输入仓库名称确认本次操作。</p>
        <t-input v-model="deleteConfirmName" :placeholder="`输入 ${deletingRepository?.name || ''} 确认`" />
      </template>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import type { PrimaryTableCol } from 'tdesign-vue-next';
import {
  AddIcon,
  BrowseIcon,
  DeleteIcon,
  DownloadIcon,
  EditIcon,
  FileCopyIcon,
  LinkIcon,
  PlayCircleIcon,
  RefreshIcon,
  ServerIcon,
  UploadIcon,
} from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import RepositoryForm from './components/RepositoryForm.vue';
import RepositoryColumnSettings from './components/RepositoryColumnSettings.vue';
import RepositoryFilterBar from './components/RepositoryFilterBar.vue';
import { useRepositoryColumns } from './table-columns';
import type { RepositoryColumnOption } from './table-columns';
import { useRepositoryTableAffix } from './useRepositoryTableAffix';
import {
  RepositoryInventoryConflictStrategy,
  RepositoryInventoryImportPreview,
  RepositoryStorageNode,
  RepositoryTaskStatus,
  SoftwareRepository,
} from './types';
import {
  architectureLabel,
  architectureOptions,
  downloadRepositoryExport,
  formatBytes,
  formatTimestamp,
  repositoryStatusTheme,
  repositoryStatusLabel,
  repositoryErrorMessage,
  repositoryTypeLabel,
  repositoryTypeOptions,
  shortDigest,
  taskStatusLabel,
  taskStatusTheme,
} from './utils';

const route = useRoute();
const router = useRouter();
const projectId = computed(() => String(route.query.project_id || ''));
const loading = ref(false);
const repositories = ref<SoftwareRepository[]>([]);
const selectedRepositoryKeys = ref<Array<string | number>>([]);
const storageNodes = ref<RepositoryStorageNode[]>([]);
const filters = reactive({
  system_product: '',
  product_version: '',
  type: undefined as number | undefined,
  architecture: undefined as number | undefined,
  keyword: '',
});
const pagination = reactive({ current: 1, pageSize: 20, total: 0 });
const formVisible = ref(false);
const editingRepository = ref<SoftwareRepository | null>(null);
const syncVisible = ref(false);
const syncSubmitting = ref(false);
const syncingRepository = ref<SoftwareRepository | null>(null);
const deleteVisible = ref(false);
const deletingRepository = ref<SoftwareRepository | null>(null);
const deleteConfirmName = ref('');
const deleteChecking = ref(false);
const deleteSubmitting = ref(false);
const deleteCheckFailed = ref(false);
const batchConfigVisible = ref(false);
const batchConfigLoading = ref(false);
const batchConfigImmutable = ref(false);
const batchConfigOutput = ref('');
const batchConfigFailures = ref<string[]>([]);
const inventoryVisible = ref(false);
const inventoryContent = ref('');
const inventoryFileName = ref('');
const inventoryDefaultNode = ref('');
const inventoryConflictStrategy = ref(RepositoryInventoryConflictStrategy.Fail);
const inventoryPreviewing = ref(false);
const inventoryConfirming = ref(false);
const inventoryPreview = ref<RepositoryInventoryImportPreview | null>(null);
const inventorySigningKeyRefs = ref<string[]>([]);
const inventorySigningKeyMappings = reactive<Record<string, string>>({});
const inventoryPreviewColumns = [
  { colKey: 'source_name', title: '源仓库', width: 180, ellipsis: true },
  { colKey: 'target_name', title: '目标仓库', width: 180, ellipsis: true },
  { colKey: 'action', title: '操作', width: 100 },
  { colKey: 'message', title: '说明', ellipsis: true },
];
const deleteContent = reactive({ packages: 0, gpgKeys: 0, activeTasks: 0 });
const deleteHasBlockingContent = computed(
  () => deleteContent.packages > 0 || deleteContent.gpgKeys > 0 || deleteContent.activeTasks > 0,
);
const deleteContentSummary = computed(() => {
  const parts: string[] = [];
  if (deleteContent.packages) parts.push(`${deleteContent.packages} 个当前软件包`);
  if (deleteContent.gpgKeys) parts.push(`${deleteContent.gpgKeys} 个 GPG 公钥`);
  if (deleteContent.activeTasks) parts.push(`${deleteContent.activeTasks} 个进行中的任务`);
  return parts.join('、');
});
const selectedRepositories = computed(() => {
  const selected = new Set(selectedRepositoryKeys.value.map((key) => String(key)));
  return repositories.value.filter((repository) => selected.has(String(repository.id)));
});
const tableHost = ref<HTMLElement | null>(null);
const { headerAffixedTop, horizontalScrollAffixedBottom, pinColumns } = useRepositoryTableAffix(tableHost);
const columnOptions: RepositoryColumnOption[] = [
  { value: 'row-select', label: '选择', required: true },
  { value: 'name', label: '仓库名称', required: true },
  { value: 'system_version', label: '系统/版本', conflicts: ['system_product', 'product_version'] },
  { value: 'system_product', label: '系统/产品', conflicts: ['system_version'] },
  { value: 'product_version', label: '版本', conflicts: ['system_version'] },
  { value: 'type_architecture', label: '类型/架构', conflicts: ['type', 'architecture'] },
  { value: 'type', label: '类型', conflicts: ['type_architecture'] },
  { value: 'architecture', label: '架构', conflicts: ['type_architecture'] },
  { value: 'package_summary', label: '软件包/内容大小', conflicts: ['package_count', 'logical_bytes'] },
  { value: 'package_count', label: '软件包数量', conflicts: ['package_summary'] },
  { value: 'logical_bytes', label: '当前内容大小', conflicts: ['package_summary'] },
  { value: 'status', label: '状态' },
  { value: 'primary_storage_node_id', label: '存储节点' },
  { value: 'last_sync_at', label: '最近同步' },
  { value: 'active_revision_id', label: '当前发布版本' },
  { value: 'op', label: '操作', required: true },
];
const defaultColumns = [
  'row-select',
  'name',
  'system_version',
  'type_architecture',
  'package_summary',
  'status',
  'primary_storage_node_id',
  'last_sync_at',
  'op',
];
const fullFieldColumns = columnOptions
  .filter((option) => !['system_version', 'type_architecture', 'package_summary'].includes(option.value))
  .map((option) => option.value);
const { selectedColumnKeys, setSelectedColumns } = useRepositoryColumns('repositories', columnOptions, defaultColumns);
const allColumns: PrimaryTableCol<SoftwareRepository>[] = [
  { colKey: 'row-select', type: 'multiple', width: 48, fixed: 'left' },
  { colKey: 'name', title: '仓库名称', width: 184, fixed: 'left', ellipsis: true },
  { colKey: 'system_version', title: '系统/版本', width: 120 },
  { colKey: 'system_product', title: '系统/产品', width: 140, ellipsis: true },
  { colKey: 'product_version', title: '版本', width: 90 },
  { colKey: 'type_architecture', title: '类型/架构', width: 100 },
  { colKey: 'type', title: '类型', width: 100 },
  { colKey: 'architecture', title: '架构', width: 110 },
  { colKey: 'package_summary', title: '包数 / 大小', width: 115 },
  { colKey: 'package_count', title: '软件包', width: 100, align: 'right' },
  { colKey: 'logical_bytes', title: '当前内容大小', width: 130, align: 'right' },
  { colKey: 'status', title: '状态', width: 88 },
  { colKey: 'primary_storage_node_id', title: '存储节点', width: 132, ellipsis: true },
  { colKey: 'last_sync_at', title: '最近同步', width: 156 },
  { colKey: 'active_revision_id', title: '当前发布版本', width: 190 },
  { colKey: 'op', title: '操作', width: 180, fixed: 'right' },
];
const columns = computed(() =>
  allColumns
    .filter((column) => selectedColumnKeys.value.includes(String(column.colKey)))
    .map((column) => ({ ...column, fixed: pinColumns.value ? column.fixed : undefined })),
);

/** loadRepositories：读取服务端数据并维护当前页面的加载状态。 */
async function loadRepositories() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const [repositoryResult, nodeResult] = await Promise.allSettled([
      repositoryApi.listRepositories({
        project_id: projectId.value,
        page_request: {
          page_number: pagination.current,
          page_size: pagination.pageSize,
          order_by: 'updated_at',
          order: 'desc',
        },
        ...(filters.system_product ? { system_product: filters.system_product } : {}),
        ...(filters.product_version ? { product_version: filters.product_version } : {}),
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.architecture ? { architecture: filters.architecture } : {}),
        ...(filters.keyword ? { keyword: filters.keyword } : {}),
      }),
      repositoryApi.listRepositoryStorageNodes({
        project_id: projectId.value,
        page_request: { page_number: 1, page_size: 200 },
      }),
    ]);
    if (repositoryResult.status === 'rejected') throw repositoryResult.reason;
    const response: any = repositoryResult.value;
    repositories.value = response?.repositories || [];
    selectedRepositoryKeys.value = [];
    pagination.total = Number(response?.page_response?.count || 0);
    storageNodes.value = nodeResult.status === 'fulfilled' ? (nodeResult.value as any)?.storage_nodes || [] : [];
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载软件仓库失败'));
  } finally {
    loading.value = false;
  }
}

/** storageNodeName：封装本页面复用的数据转换或交互步骤。 */
function storageNodeName(storageNodeId: string) {
  return storageNodes.value.find((node) => node.id === storageNodeId)?.name || shortDigest(storageNodeId, 8);
}

/** storageNodeTooltip：封装本页面复用的数据转换或交互步骤。 */
function storageNodeTooltip(storageNodeId: string) {
  const node = storageNodes.value.find((item) => item.id === storageNodeId);
  return node ? `${node.name}\n节点 ID：${node.id}` : `节点 ID：${storageNodeId || '-'}`;
}

/** revisionTooltip：封装本页面复用的数据转换或交互步骤。 */
function revisionTooltip(repository: SoftwareRepository) {
  if (!repository.active_revision_id) return '尚未生成仓库发布版本';
  return `当前对外提供的不可变仓库发布版本\n${repository.active_revision_id}`;
}

/** exportInventory：封装本页面复用的数据转换或交互步骤。 */
async function exportInventory() {
  if (!projectId.value) return;
  try {
    const response: any = await repositoryApi.exportRepositoryInventory({ project_id: projectId.value });
    downloadRepositoryExport(response, `repository-inventory-project-${projectId.value}.json`);
    MessagePlugin.success(`仓库清单已导出，SHA-256：${shortDigest(response.sha256)}`);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '导出仓库清单失败'));
  }
}

/** openInventoryImport：打开操作入口并准备其所需上下文。 */
function openInventoryImport() {
  inventoryContent.value = '';
  inventoryFileName.value = '';
  inventoryPreview.value = null;
  inventoryDefaultNode.value = storageNodes.value.find((node) => node.enabled)?.id || '';
  inventorySigningKeyRefs.value = [];
  Object.keys(inventorySigningKeyMappings).forEach((key) => delete inventorySigningKeyMappings[key]);
  inventoryVisible.value = true;
}

/** readInventoryFile：封装本页面复用的数据转换或交互步骤。 */
async function readInventoryFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    MessagePlugin.error('Inventory 文件不能超过 10 MiB');
    return;
  }
  inventoryFileName.value = file.name;
  inventoryContent.value = await file.text();
  inventoryPreview.value = null;
  try {
    const document = JSON.parse(inventoryContent.value);
    inventorySigningKeyRefs.value = Array.from(
      new Set<string>((document.repositories || []).map((item) => item.metadata_signing_key_ref).filter(Boolean)),
    );
    inventorySigningKeyRefs.value.forEach((key) => {
      inventorySigningKeyMappings[key] = key;
    });
  } catch {
    MessagePlugin.error('Inventory 不是有效的 JSON 文件');
  }
}

/** previewInventoryImport：请求服务端预览，确认前不提交实际变更。 */
async function previewInventoryImport() {
  if (!projectId.value || !inventoryContent.value || !inventoryDefaultNode.value) {
    MessagePlugin.warning('请选择 Inventory 文件和目标仓库节点');
    return;
  }
  inventoryPreviewing.value = true;
  try {
    const response: any = await repositoryApi.previewRepositoryInventoryImport({
      project_id: projectId.value,
      content: inventoryContent.value,
      conflict_strategy: inventoryConflictStrategy.value,
      default_storage_node_id: inventoryDefaultNode.value,
      signing_key_mappings: inventorySigningKeyRefs.value.map((sourceRef) => ({
        source_key_ref: sourceRef,
        target_key_ref: inventorySigningKeyMappings[sourceRef] || '',
      })),
    });
    inventoryPreview.value = response;
    if (response?.status !== 'READY') MessagePlugin.warning('预览发现阻断项，请调整冲突策略或映射');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, 'Inventory 预览失败'));
  } finally {
    inventoryPreviewing.value = false;
  }
}

/** confirmInventoryImport：确认已经准备好的操作，并保留后端错误用于排障。 */
async function confirmInventoryImport() {
  if (!inventoryPreview.value || inventoryPreview.value.status !== 'READY') return;
  inventoryConfirming.value = true;
  try {
    const response: any = await repositoryApi.confirmRepositoryInventoryImport({
      preview_id: inventoryPreview.value.preview_id,
      preview_digest: inventoryPreview.value.preview_digest,
    });
    MessagePlugin.success(`导入完成：${response?.repositories?.length || 0} 个仓库`);
    inventoryVisible.value = false;
    await loadRepositories();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, 'Inventory 导入失败'));
  } finally {
    inventoryConfirming.value = false;
  }
}

/** search：封装本页面复用的数据转换或交互步骤。 */
function search() {
  pagination.current = 1;
  loadRepositories();
}

/** resetFilters：重置本页面的临时状态。 */
function resetFilters() {
  Object.assign(filters, {
    system_product: '',
    product_version: '',
    type: undefined,
    architecture: undefined,
    keyword: '',
  });
  search();
}

/** pageChange：封装本页面复用的数据转换或交互步骤。 */
function pageChange(value) {
  pagination.current = value.current;
  pagination.pageSize = value.pageSize;
  loadRepositories();
}

/** openCreate：打开操作入口并准备其所需上下文。 */
function openCreate() {
  editingRepository.value = null;
  formVisible.value = true;
}

/** repositorySelectionChanged：封装本页面复用的数据转换或交互步骤。 */
function repositorySelectionChanged(keys: Array<string | number>) {
  selectedRepositoryKeys.value = keys;
}

/** generateBatchConfig：封装本页面复用的数据转换或交互步骤。 */
async function generateBatchConfig() {
  const targets = selectedRepositories.value;
  if (!targets.length) return;
  batchConfigLoading.value = true;
  batchConfigOutput.value = '';
  batchConfigFailures.value = [];
  try {
    const results = await Promise.allSettled(
      targets.map((repository) =>
        repositoryApi.generateRepositoryConfig({
          repository_id: repository.id,
          immutable_revision: batchConfigImmutable.value,
        }),
      ),
    );
    const sections: string[] = [];
    results.forEach((result, index) => {
      const repository = targets[index];
      if (result.status === 'fulfilled' && (result.value as any)?.config?.content) {
        sections.push(`# ${repository.name}\n${(result.value as any).config.content.trim()}`);
        return;
      }
      const reason = result.status === 'rejected' ? result.reason : undefined;
      batchConfigFailures.value.push(`${repository.name}：${repositoryErrorMessage(reason, '仓库尚未发布')}`);
    });
    batchConfigOutput.value = sections.join('\n\n');
    if (!sections.length) MessagePlugin.warning('所选仓库均未生成可用 Repo 配置');
  } finally {
    batchConfigLoading.value = false;
  }
}

/** openBatchConfig：打开操作入口并准备其所需上下文。 */
async function openBatchConfig() {
  if (!selectedRepositories.value.length) return;
  batchConfigVisible.value = true;
  await generateBatchConfig();
}

/** copyBatchConfig：封装本页面复用的数据转换或交互步骤。 */
async function copyBatchConfig() {
  if (!batchConfigOutput.value) return;
  try {
    await navigator.clipboard.writeText(batchConfigOutput.value);
    MessagePlugin.success('批量 Repo 配置已复制');
  } catch {
    MessagePlugin.error('复制失败，请使用下载功能');
  }
}

/** downloadBatchConfig：封装本页面复用的数据转换或交互步骤。 */
function downloadBatchConfig() {
  if (!batchConfigOutput.value) return;
  const blob = new Blob([batchConfigOutput.value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `旧系统-project-${projectId.value}-repositories.repo`;
  link.click();
  URL.revokeObjectURL(url);
}

/** viewStorageNodes：封装本页面复用的数据转换或交互步骤。 */
function viewStorageNodes() {
  router.push({ path: '/repository/nodes', query: { project_id: projectId.value } });
}

/** viewUpstreamProfiles：封装本页面复用的数据转换或交互步骤。 */
function viewUpstreamProfiles() {
  router.push({ path: '/repository/sources', query: { project_id: projectId.value } });
}

/** openEdit：打开操作入口并准备其所需上下文。 */
function openEdit(repository: SoftwareRepository) {
  editingRepository.value = repository;
  formVisible.value = true;
}

/** viewRepository：封装本页面复用的数据转换或交互步骤。 */
function viewRepository(repository: SoftwareRepository) {
  router.push({ path: '/repository/detail', query: { project_id: projectId.value, repository_id: repository.id } });
}

/** openSync：打开操作入口并准备其所需上下文。 */
function openSync(repository: SoftwareRepository) {
  syncingRepository.value = repository;
  syncVisible.value = true;
}

/** confirmSync：确认已经准备好的操作，并保留后端错误用于排障。 */
async function confirmSync() {
  if (!syncingRepository.value) return;
  syncSubmitting.value = true;
  try {
    const repository = syncingRepository.value;
    const response: any = await repositoryApi.syncRepository({ repository_id: repository.id });
    MessagePlugin.success(`同步任务已创建：${response?.task?.id || '-'}`);
    syncVisible.value = false;
    viewRepository(repository);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '创建同步任务失败'));
  } finally {
    syncSubmitting.value = false;
  }
}

/** openDelete：打开操作入口并准备其所需上下文。 */
async function openDelete(repository: SoftwareRepository) {
  deletingRepository.value = repository;
  deleteConfirmName.value = '';
  deleteCheckFailed.value = false;
  Object.assign(deleteContent, { packages: 0, gpgKeys: 0, activeTasks: 0 });
  deleteVisible.value = true;
  deleteChecking.value = true;
  try {
    const [packageResponse, keyResponse, taskResponse]: any[] = await Promise.all([
      repositoryApi.listRepositoryPackages({
        repository_id: repository.id,
        ...(repository.active_revision_id ? { revision_id: repository.active_revision_id } : {}),
        page_request: { page_number: 1, page_size: 1 },
      }),
      repositoryApi.listRepositoryGPGKeys({ repository_id: repository.id }),
      repositoryApi.listRepositoryTasks({
        repository_id: repository.id,
        page_request: { page_number: 1, page_size: 200 },
      }),
    ]);
    deleteContent.packages = Number(packageResponse?.page_response?.count || packageResponse?.packages?.length || 0);
    deleteContent.gpgKeys = Number(keyResponse?.keys?.length || 0);
    deleteContent.activeTasks = (taskResponse?.tasks || []).filter((task) =>
      [RepositoryTaskStatus.Pending, RepositoryTaskStatus.Running, RepositoryTaskStatus.CancelRequested].includes(
        task.status,
      ),
    ).length;
  } catch {
    deleteCheckFailed.value = true;
  } finally {
    deleteChecking.value = false;
  }
}

/** confirmDelete：确认已经准备好的操作，并保留后端错误用于排障。 */
async function confirmDelete() {
  if (
    !deletingRepository.value ||
    deleteChecking.value ||
    deleteCheckFailed.value ||
    deleteHasBlockingContent.value ||
    deleteConfirmName.value !== deletingRepository.value.name
  )
    return;
  deleteSubmitting.value = true;
  try {
    await repositoryApi.deleteRepository({ repository_id: deletingRepository.value.id, confirm_delete: true });
    MessagePlugin.success('仓库已删除');
    deleteVisible.value = false;
    await loadRepositories();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '删除仓库失败'));
  } finally {
    deleteSubmitting.value = false;
  }
}

watch(projectId, () => {
  pagination.current = 1;
  loadRepositories();
});
onMounted(loadRepositories);
</script>

<style scoped lang="less">
.repository-page {
  min-width: 0;
  overflow: hidden;
  padding: 24px 32px 32px;
  background: var(--td-bg-color-container);
}

.page-toolbar,
.pagination-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.page-toolbar {
  min-height: 48px;
  margin-bottom: 20px;

  .page-heading {
    display: flex;
    flex: 0 0 auto;
    align-items: baseline;
    min-width: max-content;
  }

  h2 {
    margin: 0 12px 0 0;
    font-size: 20px;
    line-height: 28px;
    white-space: nowrap;
  }
}

.page-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 0;
  gap: 8px;

  > * {
    flex: 0 0 auto;
  }
}

.repository-count {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.repository-table {
  margin-top: 20px;

  // 在共用分隔线样式下，仍保持固定表头与单元格对齐。
  &.t-table.t-table--column-fixed :deep(thead > tr > th.t-table__cell--fixed-left),
  &.t-table.t-table--column-fixed :deep(thead > tr > th.t-table__cell--fixed-right) {
    position: sticky;
  }

  // 让 TDesign 独立吸顶副本沿用现有表头配色。
  :deep(.t-table__affixed-header-elm),
  :deep(.t-table__affixed-header-elm th) {
    background-color: #e7e9ed;
  }

  :deep(.t-table__affixed-header-elm th) {
    color: var(--td-text-color-primary);
    font-weight: 500;
  }

  :deep(.t-table__scrollbar--obvious) {
    height: 12px;
    overflow-y: hidden;
    border-top: 1px solid var(--td-component-stroke);
    background-color: var(--td-bg-color-container);

    &::-webkit-scrollbar {
      height: 12px;
    }

    &::-webkit-scrollbar-thumb {
      background-color: var(--td-scrollbar-color);
    }
  }
}

.repository-table-region {
  min-width: 0;
}

.stacked-cell {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.secondary-value {
  overflow: hidden;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.numeric-cell {
  text-align: right;
}

.inventory-import {
  display: grid;
  gap: 16px;
}

.inventory-file-name {
  margin-left: 12px;
  color: var(--td-text-color-secondary);
}

.inventory-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.key-mapping-list {
  display: grid;
  width: 100%;
  gap: 8px;
}

.key-mapping-row {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) 24px minmax(220px, 1fr);
  align-items: center;
  gap: 8px;
}

.name-link {
  padding: 0;
  border: 0;
  color: var(--td-brand-color);
  background: transparent;
  cursor: pointer;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}

.revision-cell,
.storage-node-cell {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
}

.storage-node-cell {
  max-width: 100%;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.empty-value {
  color: var(--td-text-color-placeholder);
}

.sync-summary {
  display: grid;
  justify-items: start;
  gap: 4px;
}

.sync-upstream {
  overflow-wrap: anywhere;
  color: var(--td-text-color-secondary);
}

.batch-config-dialog {
  display: grid;
  gap: 16px;
}

.batch-config-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  > div:first-child {
    display: grid;
    gap: 4px;
  }

  span {
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.batch-config-output {
  min-height: 320px;
  max-height: 520px;
  margin: 0;
  padding: 16px;
  overflow: auto;
  border: 1px solid var(--td-component-stroke);
  background: var(--td-bg-color-secondarycontainer);
  font:
    13px/1.7 ui-monospace,
    SFMono-Regular,
    Consolas,
    monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.pagination-row {
  justify-content: flex-end;
  padding-top: 20px;
}

@media (max-width: 1280px) {
  .page-toolbar {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }

  .page-actions {
    flex-wrap: wrap;
    justify-content: flex-start;
    width: 100%;
  }
}

@media (max-width: 900px) {
  .repository-page {
    padding: 16px;
  }

  .batch-config-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .repository-table,
  .pagination-row {
    max-width: 100%;
    overflow-x: auto;
  }

  .pagination-row {
    justify-content: flex-start;
  }
}
</style>
