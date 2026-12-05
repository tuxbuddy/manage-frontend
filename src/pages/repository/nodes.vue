<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <div class="repository-nodes">
    <header class="page-toolbar">
      <div class="title-row">
        <t-tooltip content="返回仓库列表">
          <t-button shape="square" variant="text" aria-label="返回仓库列表" @click="goBack">
            <chevron-left-icon />
          </t-button>
        </t-tooltip>
        <div>
          <h2>仓库节点</h2>
          <span>{{ pagination.total }} 个节点</span>
        </div>
      </div>
      <t-space>
        <t-tooltip content="刷新">
          <t-button shape="square" variant="outline" aria-label="刷新" @click="loadNodes"><refresh-icon /></t-button>
        </t-tooltip>
        <t-button variant="outline" @click="openCreate"> 手动注册 </t-button>
        <t-button theme="primary" @click="openInstall">
          <template #icon><add-icon /></template>
          安装仓库节点
        </t-button>
      </t-space>
    </header>

    <section class="node-statistics" aria-label="节点集群汇总">
      <div>
        <span>节点总数</span><strong>{{ Number(nodeStatistics.total_nodes || 0) }}</strong>
      </div>
      <div>
        <span>在线节点</span><strong>{{ Number(nodeStatistics.online_nodes || 0) }}</strong>
      </div>
      <div>
        <span>总容量</span><strong>{{ formatBytes(nodeStatistics.total_capacity_bytes) }}</strong>
      </div>
      <div>
        <span>已用容量</span><strong>{{ formatBytes(nodeStatistics.used_capacity_bytes) }}</strong>
      </div>
      <div :class="{ critical: Number(nodeStatistics.critical_nodes || 0) > 0 }">
        <span>严重预警</span><strong>{{ Number(nodeStatistics.critical_nodes || 0) }}</strong>
      </div>
    </section>

    <repository-filter-bar :loading="loading" @submit="search" @reset="resetFilters">
      <t-form layout="inline" :data="filters" :label-width="0" :prevent-submit-default="true" @submit="search">
        <t-form-item name="status">
          <t-input-adornment prepend="状态：">
            <t-select v-model="filters.status" :options="statusOptions" placeholder="请选择状态" clearable />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="keyword">
          <t-input-adornment prepend="关键字：">
            <t-input v-model="filters.keyword" placeholder="节点名称或说明" clearable />
          </t-input-adornment>
        </t-form-item>
        <button type="submit" hidden aria-hidden="true" tabindex="-1" />
      </t-form>
    </repository-filter-bar>

    <t-table
      row-key="id"
      hover
      stripe
      :loading="loading"
      :data="nodes"
      :columns="columns"
      :pagination="null"
      class="node-table"
    >
      <template #name="{ row }">
        <div class="node-identity">
          <t-tooltip :content="row.name">
            <button type="button" class="name-link" @click="openDetail(row)">{{ row.name }}</button>
          </t-tooltip>
          <span :title="row.hostname || row.ip_address || '-'">{{ row.hostname || row.ip_address || '-' }}</span>
        </div>
      </template>
      <template #status="{ row }">
        <t-tag :theme="storageNodeStatusTheme(row.status)" variant="light">
          {{ storageNodeStatusLabel(row.status) }}
        </t-tag>
      </template>
      <template #capacity="{ row }">
        <div class="capacity-cell">
          <div>
            <span>{{ formatBytes(row.disk_used_bytes) }} / {{ formatBytes(row.capacity_bytes) }}</span>
            <t-tag :theme="capacityLevel(row).theme" variant="light">{{ capacityLevel(row).label }}</t-tag>
          </div>
          <t-progress
            :percentage="storageUsagePercent(row.capacity_bytes, row.free_bytes)"
            :label="false"
            size="small"
            :status="capacityLevel(row).progress"
          />
        </div>
      </template>
      <template #repositories="{ row }">
        <div class="repository-usage">
          <strong>{{ Number(row.repository_count || 0) }}</strong>
          <span>{{ formatBytes(row.repository_physical_bytes) }}</span>
        </div>
      </template>
      <template #last_error="{ row }">
        <t-tooltip v-if="row.last_error_code" :content="repositoryNodeErrorText(row)">
          <span class="node-error">{{ row.error_zh_message || row.last_error_code }}</span>
        </t-tooltip>
        <span v-else>-</span>
      </template>
      <template #last_heartbeat_at="{ row }">{{ formatTimestamp(row.last_heartbeat_at) }}</template>
      <template #op="{ row }">
        <t-space size="small">
          <t-tooltip content="查看容量与预检">
            <t-button shape="square" variant="text" aria-label="查看容量与预检" @click="openDetail(row)">
              <browse-icon />
            </t-button>
          </t-tooltip>
          <t-tooltip content="立即探测">
            <t-button
              shape="square"
              variant="text"
              aria-label="立即探测"
              :loading="probingNodeId === row.id"
              @click="probeNode(row)"
            >
              <activity-icon />
            </t-button>
          </t-tooltip>
          <t-tooltip content="编辑">
            <t-button shape="square" variant="text" aria-label="编辑" @click="openEdit(row)"><edit-icon /></t-button>
          </t-tooltip>
          <t-tooltip content="删除">
            <t-button shape="square" variant="text" theme="danger" aria-label="删除" @click="openDelete(row)">
              <delete-icon />
            </t-button>
          </t-tooltip>
        </t-space>
      </template>
    </t-table>

    <div v-if="pagination.total > 0" class="pagination-row">
      <t-pagination
        v-model="pagination.current"
        v-model:page-size="pagination.pageSize"
        :total="pagination.total"
        :page-size-options="[10, 20, 50]"
        show-jumper
        @change="pageChanged"
      />
    </div>

    <repository-node-form
      v-model:visible="formVisible"
      :project-id="projectId"
      :node="editingNode"
      @saved="loadNodes"
    />
    <repository-node-install-manager v-model:visible="installVisible" :project-id="projectId" @installed="loadNodes" />

    <t-drawer
      v-model:visible="detailVisible"
      class="repository-node-detail-drawer"
      header="节点运维"
      size="1100px"
      :footer="false"
    >
      <t-loading :loading="detailLoading" size="small">
        <template v-if="selectedNode">
          <section class="node-summary">
            <div>
              <span>节点</span><strong>{{ selectedNode.name }}</strong>
            </div>
            <div>
              <span>状态</span>
              <t-tag :theme="storageNodeStatusTheme(selectedNode.status)" variant="light">
                {{ storageNodeStatusLabel(selectedNode.status) }}
              </t-tag>
            </div>
            <div>
              <span>系统</span><strong>{{ nodeSystem(selectedNode) }}</strong>
            </div>
            <div>
              <span>架构</span><strong>{{ selectedNode.architecture || '-' }}</strong>
            </div>
            <div>
              <span>存储概览</span>
              <strong
                >{{ formatBytes(selectedNode.disk_used_bytes) }} /
                {{ formatBytes(selectedNode.capacity_bytes) }}</strong
              >
            </div>
            <div>
              <span>仓库实际占用</span><strong>{{ formatBytes(selectedNode.repository_physical_bytes) }}</strong>
            </div>
            <div>
              <span>节点组件版本</span><strong>{{ selectedNode.agent_version || '-' }}</strong>
            </div>
            <div>
              <span>文件系统</span><strong>{{ selectedNode.filesystem_type || '-' }}</strong>
            </div>
            <div class="wide">
              <span>控制地址</span><code>{{ selectedNode.control_base_url }}</code>
            </div>
            <div class="wide">
              <span>发布地址</span><code>{{ selectedNode.publish_base_url }}</code>
            </div>
          </section>
          <div class="drawer-tools">
            <strong>Repository Metadata 签名密钥</strong>
            <span>{{ metadataSigningKeys.length }} 个可见 key_ref</span>
          </div>
          <t-space v-if="metadataSigningKeys.length" break-line>
            <t-tooltip v-for="key in metadataSigningKeys" :key="key.id" :content="key.fingerprint">
              <t-tag :theme="key.status === 'AVAILABLE' ? 'success' : 'warning'" variant="light">
                {{ key.key_ref }} · {{ key.status }}
              </t-tag>
            </t-tooltip>
          </t-space>
          <t-empty v-else title="节点未报告 Metadata 签名密钥" />
          <div class="drawer-tools">
            <strong>Repository / Source</strong>
            <span>{{ nodeRepositories.length }} 个仓库</span>
          </div>
          <t-table
            row-key="repository_id"
            hover
            :data="nodeRepositories"
            :columns="repositoryColumns"
            :pagination="null"
          >
            <template #name="{ row }">
              <button type="button" class="name-link" @click="viewRepository(row.repository_id)">{{ row.name }}</button>
            </template>
            <template #product="{ row }">{{ row.system_product }} / {{ row.product_version }}</template>
            <template #repository_type="{ row }">{{ repositoryTypeLabel(row.repository_type) }}</template>
            <template #architecture="{ row }">{{ architectureLabel(row.architecture) }}</template>
            <template #logical_bytes="{ row }">{{ formatBytes(row.logical_bytes) }}</template>
            <template #physical_bytes="{ row }">{{ formatBytes(row.physical_bytes) }}</template>
            <template #current_revision="{ row }">
              <t-tooltip :content="row.current_revision || '尚未发布'">
                <code>{{ shortDigest(row.current_revision, 8) }}</code>
              </t-tooltip>
            </template>
            <template #last_sync_at="{ row }">{{ formatTimestamp(row.last_sync_at) }}</template>
            <template #last_sync_status="{ row }">
              <t-tooltip :content="repositorySyncErrorText(row)">
                <t-tag :theme="taskStatusTheme(row.last_sync_status)" variant="light">
                  {{ repositorySyncStatus(row) }}
                </t-tag>
              </t-tooltip>
            </template>
            <template #next_sync_at="{ row }">{{ formatTimestamp(row.next_sync_at) }}</template>
            <template #op="{ row }">
              <t-space size="small">
                <t-tooltip :content="repositorySyncDisabledReason(row) || '使用现有同步链路立即同步'">
                  <span>
                    <t-button
                      variant="text"
                      size="small"
                      :disabled="Boolean(repositorySyncDisabledReason(row))"
                      :loading="syncingRepositoryId === row.repository_id"
                      @click="syncNodeRepository(row)"
                    >
                      {{ row.running_task_id ? '同步中' : '同步' }}
                    </t-button>
                  </span>
                </t-tooltip>
                <t-button variant="text" size="small" @click="viewRepository(row.repository_id)">查看</t-button>
              </t-space>
            </template>
          </t-table>
          <t-empty v-if="!nodeRepositories.length" title="该节点尚未承载仓库" />

          <div class="drawer-tools">
            <strong>最近任务</strong>
            <t-button variant="text" @click="viewAllNodeTasks">查看全部任务</t-button>
          </div>
          <t-table row-key="id" hover :data="recentTasks" :columns="recentTaskColumns" :pagination="null">
            <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
            <template #repository_name="{ row }">{{
              row.repository_name || shortDigest(row.repository_id, 8)
            }}</template>
            <template #type="{ row }">{{ taskTypeLabel(row.type) }}</template>
            <template #status="{ row }">
              <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
            </template>
            <template #duration="{ row }">{{ taskDuration(row) }}</template>
            <template #error_code="{ row }">
              <t-tooltip v-if="row.error_code" :content="repositoryTaskErrorText(row)">
                <span class="node-error">{{ row.error_zh_message || row.error_code }}</span>
              </t-tooltip>
              <span v-else>-</span>
            </template>
          </t-table>
          <t-empty v-if="!recentTasks.length" title="该节点暂无任务" />

          <div class="drawer-tools">
            <strong>容量预检记录</strong>
            <t-button variant="outline" :loading="probingNodeId === selectedNode.id" @click="probeNode(selectedNode)">
              <template #icon><activity-icon /></template>
              立即探测
            </t-button>
          </div>
          <t-table row-key="id" hover :data="preflights" :columns="preflightColumns" :pagination="null">
            <template #status="{ row }">
              <t-tag :theme="row.status === 'PASS' ? 'success' : 'danger'" variant="light" :title="row.status">
                {{ row.status === 'PASS' ? '通过' : row.status === 'FAIL' ? '未通过' : row.status }}
              </t-tag>
            </template>
            <template #space="{ row }">
              <div class="space-check">
                <span>{{ formatBytes(row.free_bytes) }} 可用</span>
                <span>需要 {{ formatBytes(row.required_free_bytes) }}</span>
              </div>
            </template>
            <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
          </t-table>
          <t-empty v-if="!preflights.length" title="暂无容量预检记录" />
        </template>
      </t-loading>
    </t-drawer>

    <t-dialog
      v-model:visible="deleteVisible"
      header="删除仓库节点"
      theme="warning"
      :confirm-btn="{ content: '确认删除', theme: 'danger', disabled: deleteConfirmName !== deletingNode?.name }"
      @confirm="confirmDelete"
    >
      <p>仍有关联仓库的节点不能删除。</p>
      <t-input v-model="deleteConfirmName" :placeholder="`输入 ${deletingNode?.name || ''} 确认`" />
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  ActivityIcon,
  AddIcon,
  BrowseIcon,
  ChevronLeftIcon,
  DeleteIcon,
  EditIcon,
  RefreshIcon,
} from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import RepositoryFilterBar from './components/RepositoryFilterBar.vue';
import RepositoryNodeForm from './components/RepositoryNodeForm.vue';
import RepositoryNodeInstallManager from './components/RepositoryNodeInstallManager.vue';
import useRepositoryNodeDetailRefresh from './useRepositoryNodeDetailRefresh';
import type {
  RepositoryMetadataSigningKey,
  RepositoryNodeRepositorySummary,
  RepositoryPreflightRecord,
  RepositoryStorageNode,
  RepositoryStorageNodeStatistics,
  RepositoryTask,
} from './types';
import { RepositoryStorageNodeStatus, RepositoryTaskStatus } from './types';
import {
  architectureLabel,
  formatBytes,
  formatTimestamp,
  repositoryErrorMessage,
  repositoryTaskErrorText,
  repositoryTypeLabel,
  shortDigest,
  storageCapacityLevel,
  storageNodeStatusLabel,
  storageNodeStatusTheme,
  storageUsagePercent,
  taskStatusLabel,
  taskStatusTheme,
  taskTypeLabel,
} from './utils';

const route = useRoute();
const router = useRouter();
const projectId = computed(() => String(route.query.project_id || ''));
const loading = ref(false);
const nodes = ref<RepositoryStorageNode[]>([]);
const filters = reactive({ status: undefined as number | undefined, keyword: '' });
const pagination = reactive({ current: 1, pageSize: 20, total: 0 });
const nodeStatistics = reactive<RepositoryStorageNodeStatistics>({
  total_nodes: 0,
  online_nodes: 0,
  total_capacity_bytes: 0,
  used_capacity_bytes: 0,
  critical_nodes: 0,
});
const formVisible = ref(false);
const installVisible = ref(false);
const editingNode = ref<RepositoryStorageNode | null>(null);
const detailVisible = ref(false);
const detailLoading = ref(false);
const selectedNode = ref<RepositoryStorageNode | null>(null);
const nodeRepositories = ref<RepositoryNodeRepositorySummary[]>([]);
const metadataSigningKeys = ref<RepositoryMetadataSigningKey[]>([]);
const recentTasks = ref<RepositoryTask[]>([]);
const preflights = ref<RepositoryPreflightRecord[]>([]);
const probingNodeId = ref('');
const syncingRepositoryId = ref('');
const detailRefreshEnabled = computed(() => detailVisible.value &&
  (nodeRepositories.value.some((repository) => Boolean(repository.running_task_id)) ||
    recentTasks.value.some((task) => [
      RepositoryTaskStatus.Pending, RepositoryTaskStatus.Running, RepositoryTaskStatus.CancelRequested,
    ].includes(task.status))));
const deleteVisible = ref(false);
const deletingNode = ref<RepositoryStorageNode | null>(null);
const deleteConfirmName = ref('');
const statusOptions = [
  { label: '在线', value: RepositoryStorageNodeStatus.Online },
  { label: '离线', value: RepositoryStorageNodeStatus.Offline },
  { label: '未知', value: RepositoryStorageNodeStatus.Unknown },
  { label: '已停用', value: RepositoryStorageNodeStatus.Disabled },
];
const columns = [
  { colKey: 'name', title: '节点名称', width: 140, ellipsis: true },
  { colKey: 'architecture', title: '架构', width: 88 },
  { colKey: 'status', title: '状态', width: 68 },
  { colKey: 'repositories', title: '仓库 / 实际占用', width: 115 },
  { colKey: 'capacity', title: '磁盘已用 / 总量', width: 155 },
  { colKey: 'agent_version', title: '节点组件版本', width: 125, ellipsis: true },
  { colKey: 'last_heartbeat_at', title: '最近心跳', width: 140, ellipsis: true },
  { colKey: 'last_error', title: '最近错误', width: 100, ellipsis: true },
  { colKey: 'op', title: '操作', width: 156, fixed: 'right' },
];
const repositoryColumns = [
  { colKey: 'name', title: '仓库', minWidth: 150, ellipsis: true },
  { colKey: 'product', title: '系统 / 版本', minWidth: 150, ellipsis: true },
  { colKey: 'repository_type', title: '类型', width: 90 },
  { colKey: 'architecture', title: '架构', width: 100 },
  { colKey: 'package_count', title: '包数量', width: 90, align: 'right' },
  { colKey: 'logical_bytes', title: '当前内容大小', width: 130, align: 'right' },
  { colKey: 'physical_bytes', title: '节点实际占用', width: 130, align: 'right' },
  { colKey: 'current_revision', title: '发布版本', width: 110 },
  { colKey: 'last_sync_at', title: '最近同步', width: 170 },
  { colKey: 'last_sync_status', title: '同步状态', width: 110 },
  { colKey: 'next_sync_at', title: '下次同步', width: 170 },
  { colKey: 'op', title: '操作', width: 130, fixed: 'right' },
];
const recentTaskColumns = [
  { colKey: 'created_at', title: '开始时间', width: 170 },
  { colKey: 'repository_name', title: '仓库', minWidth: 150, ellipsis: true },
  { colKey: 'type', title: '类型', width: 110 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'progress_percent', title: '进度', width: 80 },
  { colKey: 'duration', title: '耗时', width: 100 },
  { colKey: 'error_code', title: '失败摘要', minWidth: 150, ellipsis: true },
];
const preflightColumns = [
  { colKey: 'status', title: '结果', width: 90 },
  { colKey: 'space', title: '空间检查', minWidth: 200 },
  { colKey: 'estimated_package_count', title: '估算包数', width: 100 },
  { colKey: 'error_code', title: '错误码', minWidth: 160, ellipsis: true },
  { colKey: 'created_at', title: '检测时间', width: 180 },
];

/** goBack：封装本页面复用的数据转换或交互步骤。 */
function goBack() {
  router.push({ path: '/repository/list', query: { project_id: projectId.value } });
}

/** loadNodes：读取服务端数据并维护当前页面的加载状态。 */
async function loadNodes() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryStorageNodes({
      project_id: projectId.value,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.keyword ? { keyword: filters.keyword } : {}),
      page_request: { page_number: pagination.current, page_size: pagination.pageSize },
    });
    nodes.value = response?.storage_nodes || [];
    pagination.total = Number(response?.page_response?.count || 0);
    Object.assign(nodeStatistics, {
      total_nodes: response?.total_nodes || 0,
      online_nodes: response?.online_nodes || 0,
      total_capacity_bytes: response?.total_capacity_bytes || 0,
      used_capacity_bytes: response?.used_capacity_bytes || 0,
      critical_nodes: response?.critical_nodes || 0,
    });
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载仓库节点失败'));
  } finally {
    loading.value = false;
  }
}

/** search：封装本页面复用的数据转换或交互步骤。 */
function search() {
  pagination.current = 1;
  loadNodes();
}

/** resetFilters：重置本页面的临时状态。 */
function resetFilters() {
  filters.status = undefined;
  filters.keyword = '';
  search();
}

/** pageChanged：封装本页面复用的数据转换或交互步骤。 */
function pageChanged(value) {
  pagination.current = value.current;
  pagination.pageSize = value.pageSize;
  loadNodes();
}

/** openCreate：打开操作入口并准备其所需上下文。 */
function openCreate() {
  editingNode.value = null;
  formVisible.value = true;
}

/** openInstall：打开操作入口并准备其所需上下文。 */
function openInstall() {
  installVisible.value = true;
}

/** openEdit：打开操作入口并准备其所需上下文。 */
function openEdit(node: RepositoryStorageNode) {
  editingNode.value = node;
  formVisible.value = true;
}

/** openDetail：打开操作入口并准备其所需上下文。 */
async function openDetail(node: RepositoryStorageNode, showLoading = true) {
  selectedNode.value = node;
  detailVisible.value = true;
  if (showLoading) detailLoading.value = true;
  try {
    const [detailResponse, historyResponse, taskResponse]: any[] = await Promise.all([
      repositoryApi.describeRepositoryStorageNode({ storage_node_id: node.id }),
      repositoryApi.listRepositoryPreflightRecords({
        storage_node_id: node.id,
        page_request: { page_number: 1, page_size: 20 },
      }),
      repositoryApi.listRepositoryTasks({
        project_id: projectId.value,
        storage_node_id: node.id,
        page_request: { page_number: 1, page_size: 10 },
      }),
    ]);
    if (!detailVisible.value || selectedNode.value?.id !== node.id) return;
    selectedNode.value = detailResponse?.storage_node || node;
    nodeRepositories.value = detailResponse?.repositories || [];
    metadataSigningKeys.value = detailResponse?.metadata_signing_keys || [];
    preflights.value = historyResponse?.records || [];
    recentTasks.value = taskResponse?.tasks || [];
  } catch (error: any) {
    if (showLoading) MessagePlugin.error(repositoryErrorMessage(error, '加载节点容量信息失败'));
  } finally {
    detailLoading.value = false;
  }
}

/** capacityLevel：封装本页面复用的数据转换或交互步骤。 */
function capacityLevel(node: RepositoryStorageNode) {
  return storageCapacityLevel(storageUsagePercent(node.capacity_bytes, node.free_bytes));
}

/** nodeSystem：封装本页面复用的数据转换或交互步骤。 */
function nodeSystem(node: RepositoryStorageNode) {
  return [node.os_name, node.os_version].filter(Boolean).join(' ') || '-';
}

/** repositoryNodeErrorText：封装本页面复用的数据转换或交互步骤。 */
function repositoryNodeErrorText(node: RepositoryStorageNode) {
  return repositoryTaskErrorText({
    error_code: node.last_error_code,
    error_message: node.last_error_message,
    error_zh_message: node.error_zh_message,
    error_zh_recommended_action: node.error_zh_recommended_action,
  });
}

/** repositorySyncStatus：封装本页面复用的数据转换或交互步骤。 */
function repositorySyncStatus(repository: RepositoryNodeRepositorySummary) {
  if (repository.running_task_id) return '同步中';
  if (repository.last_sync_status === RepositoryTaskStatus.Unspecified) return '尚未同步';
  return taskStatusLabel(repository.last_sync_status);
}

/** repositorySyncErrorText：封装本页面复用的数据转换或交互步骤。 */
function repositorySyncErrorText(repository: RepositoryNodeRepositorySummary) {
  if (!repository.last_sync_error_code) return repositorySyncStatus(repository);
  return repositoryTaskErrorText({
    error_code: repository.last_sync_error_code,
    error_message: repository.last_sync_error_message,
    error_zh_message: repository.last_sync_error_zh_message,
    error_zh_recommended_action: repository.last_sync_error_zh_recommended_action,
  });
}

/** repositorySyncDisabledReason：封装本页面复用的数据转换或交互步骤。 */
function repositorySyncDisabledReason(repository: RepositoryNodeRepositorySummary) {
  if (syncingRepositoryId.value === repository.repository_id || repository.running_task_id) return '同步任务正在执行';
  if (!repository.upstream_url) return '未配置上游源';
  if (!selectedNode.value?.enabled || selectedNode.value?.status !== RepositoryStorageNodeStatus.Online) {
    return '仓库节点不在线或已停用';
  }
  return '';
}

/** syncNodeRepository：封装本页面复用的数据转换或交互步骤。 */
async function syncNodeRepository(repository: RepositoryNodeRepositorySummary) {
  if (!selectedNode.value || repositorySyncDisabledReason(repository)) return;
  syncingRepositoryId.value = repository.repository_id;
  try {
    const response: any = await repositoryApi.syncRepository({ repository_id: repository.repository_id });
    repository.running_task_id = response?.task?.id || repository.running_task_id;
    MessagePlugin.success('同步任务已创建');
    await openDetail(selectedNode.value);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '创建同步任务失败'));
  } finally {
    syncingRepositoryId.value = '';
  }
}

/** timestampMillis：封装本页面复用的数据转换或交互步骤。 */
function timestampMillis(value) {
  if (!value) return 0;
  if (typeof value === 'string') return new Date(value).getTime();
  return Number(value.seconds || 0) * 1000;
}

/** taskDuration：封装本页面复用的数据转换或交互步骤。 */
function taskDuration(task: RepositoryTask) {
  const start = timestampMillis(task.started_at || task.created_at);
  const end = timestampMillis(task.finished_at || task.updated_at);
  if (!start || !end || end < start) return '-';
  const seconds = Math.floor((end - start) / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

/** viewRepository：封装本页面复用的数据转换或交互步骤。 */
function viewRepository(repositoryId: string) {
  router.push({ path: '/repository/detail', query: { project_id: projectId.value, repository_id: repositoryId } });
}

/** viewAllNodeTasks：封装本页面复用的数据转换或交互步骤。 */
function viewAllNodeTasks() {
  if (!selectedNode.value) return;
  router.push({
    path: '/repository/tasks',
    query: { project_id: projectId.value, storage_node_id: selectedNode.value.id },
  });
}

/** probeNode：封装本页面复用的数据转换或交互步骤。 */
async function probeNode(node: RepositoryStorageNode) {
  probingNodeId.value = node.id;
  try {
    const response: any = await repositoryApi.probeRepositoryStorageNode({ storage_node_id: node.id });
    MessagePlugin.success(response?.preflight?.status === 'PASS' ? '节点预检通过' : '节点预检未通过');
    await loadNodes();
    if (detailVisible.value) await openDetail(response?.storage_node || node);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '节点探测失败'));
  } finally {
    probingNodeId.value = '';
  }
}

/** openDelete：打开操作入口并准备其所需上下文。 */
function openDelete(node: RepositoryStorageNode) {
  deletingNode.value = node;
  deleteConfirmName.value = '';
  deleteVisible.value = true;
}

/** confirmDelete：确认已经准备好的操作，并保留后端错误用于排障。 */
async function confirmDelete() {
  if (!deletingNode.value || deleteConfirmName.value !== deletingNode.value.name) return;
  try {
    await repositoryApi.deleteRepositoryStorageNode({ storage_node_id: deletingNode.value.id, confirm_delete: true });
    MessagePlugin.success('仓库节点已删除');
    deleteVisible.value = false;
    await loadNodes();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '删除仓库节点失败'));
  }
}

useRepositoryNodeDetailRefresh(detailRefreshEnabled, async () => {
  if (selectedNode.value) await openDetail(selectedNode.value, false);
});
watch(projectId, () => {
  pagination.current = 1;
  loadNodes();
});
onMounted(loadNodes);
</script>

<style scoped lang="less">
.repository-nodes {
  min-width: 0;
  overflow: hidden;
  padding: 24px 32px 32px;
  background: var(--td-bg-color-container);
}

.page-toolbar,
.title-row,
.pagination-row,
.drawer-tools {
  display: flex;
  align-items: center;
}

.page-toolbar,
.drawer-tools {
  justify-content: space-between;
}

.page-toolbar {
  min-height: 48px;
  margin-bottom: 20px;
}

.title-row {
  gap: 8px;

  h2 {
    display: inline;
    margin: 0 12px 0 0;
    font-size: 20px;
    line-height: 28px;
  }

  span {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.node-statistics {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;

  > div {
    display: flex;
    min-width: 0;
    min-height: 72px;
    flex-direction: column;
    justify-content: center;
    padding: 12px 16px;
    border: 1px solid var(--td-component-stroke);
    border-radius: 4px;
  }

  span {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  strong {
    margin-top: 4px;
    font-size: 20px;
    line-height: 28px;
  }

  .critical {
    border-color: var(--td-error-color-4);
    color: var(--td-error-color);
    background: var(--td-error-color-1);
  }
}

.node-table {
  margin-top: 20px;
}

.name-link {
  max-width: 100%;
  overflow: hidden;
  padding: 0;
  border: 0;
  color: var(--td-brand-color);
  background: transparent;
  cursor: pointer;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-identity,
.repository-usage {
  display: grid;
  min-width: 0;
  justify-items: start;
  gap: 3px;

  span {
    max-width: 100%;
    overflow: hidden;
    color: var(--td-text-color-secondary);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.node-error {
  color: var(--td-error-color);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}

.capacity-cell {
  display: grid;
  gap: 6px;

  > div {
    display: flex;
    justify-content: space-between;
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.pagination-row {
  justify-content: flex-end;
  padding-top: 20px;
}

.node-summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 24px;
  border-top: 1px solid var(--td-component-stroke);

  > div {
    display: grid;
    min-width: 0;
    grid-template-columns: 96px minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    padding: 14px 0;
    border-bottom: 1px solid var(--td-component-stroke);
  }

  > div > span:first-child {
    color: var(--td-text-color-secondary);
  }

  strong,
  code {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  :deep(.t-tag) {
    width: max-content;
    max-width: 100%;
    justify-self: start;
  }

  .wide {
    grid-column: 1 / -1;
  }
}

.drawer-tools {
  margin: 24px 0 12px;

  > span {
    color: var(--td-text-color-secondary);
  }
}

.space-check {
  display: grid;
  gap: 4px;

  span:last-child {
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

@media (max-width: 900px) {
  :global(.repository-node-detail-drawer .t-drawer__content-wrapper) {
    width: 100% !important;
    max-width: 100vw;
  }

  .repository-nodes {
    padding: 16px;
  }

  .page-toolbar {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 12px;
  }

  .node-table,
  :deep(.t-drawer__body),
  .pagination-row {
    max-width: 100%;
    overflow-x: auto;
  }

  .pagination-row {
    justify-content: flex-start;
  }

  .node-summary {
    grid-template-columns: 1fr;
  }

  .node-summary .wide {
    grid-column: auto;
  }
}

@media (max-width: 1200px) {
  .node-statistics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
