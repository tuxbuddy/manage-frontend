<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <div class="repository-tasks">
    <header class="page-toolbar">
      <div>
        <h2>任务总览</h2>
        <span>{{ pagination.total }} 个任务</span>
      </div>
      <t-space size="small">
        <repository-column-settings
          :model-value="selectedColumnKeys"
          :options="columnOptions"
          :defaults="defaultColumns"
          :full-fields="fullFieldColumns"
          @update:model-value="setSelectedColumns"
        />
        <t-tooltip content="刷新">
          <t-button shape="square" variant="outline" aria-label="刷新" @click="loadTasks"><refresh-icon /></t-button>
        </t-tooltip>
      </t-space>
    </header>

    <section class="task-statistics" aria-label="任务状态统计">
      <button
        v-for="item in statisticCards"
        :key="item.key"
        type="button"
        class="statistic-item"
        :class="{ active: filters.status === item.status }"
        @click="applyStatusFilter(item.status)"
      >
        <span>{{ item.label }}</span>
        <strong>{{ item.value }}</strong>
      </button>
    </section>

    <repository-filter-bar :loading="loading" @submit="search" @reset="resetFilters">
      <t-form layout="inline" :label-width="0" :data="filters" :prevent-submit-default="true" @submit="search">
        <t-form-item name="repository_id">
          <t-input-adornment prepend="仓库：">
            <t-select
              v-model="filters.repository_id"
              :options="repositoryOptions"
              clearable
              filterable
              placeholder="请选择仓库"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="storage_node_id">
          <t-input-adornment prepend="节点：">
            <t-select
              v-model="filters.storage_node_id"
              :options="nodeOptions"
              clearable
              filterable
              placeholder="请选择节点"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="type">
          <t-input-adornment prepend="类型：">
            <t-select v-model="filters.type" :options="taskTypeOptions" clearable placeholder="请选择任务类型" />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="trigger">
          <t-input-adornment prepend="触发方式：">
            <t-select v-model="filters.trigger" :options="taskTriggerOptions" clearable placeholder="请选择触发方式" />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="status">
          <t-input-adornment prepend="状态：">
            <t-select v-model="filters.status" :options="taskStatusOptions" clearable placeholder="请选择任务状态" />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="created_at_range" class="filter-wide">
          <t-input-adornment prepend="创建时间：">
            <t-date-range-picker
              v-model="filters.created_at_range"
              clearable
              allow-input
              enable-time-picker
              :placeholder="['开始时间', '结束时间']"
            />
          </t-input-adornment>
        </t-form-item>
        <button type="submit" hidden aria-hidden="true" tabindex="-1" />
      </t-form>
    </repository-filter-bar>

    <div ref="tableHost" class="task-table-region">
      <t-table
        row-key="id"
        hover
        stripe
        :loading="loading"
        :data="tasks"
        :columns="columns"
        :pagination="null"
        :header-affixed-top="headerAffixedTop"
        :horizontal-scroll-affixed-bottom="horizontalScrollAffixedBottom"
        class="task-table"
      >
        <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
        <template #started_at="{ row }">{{ formatTimestamp(row.started_at) }}</template>
        <template #finished_at="{ row }">{{ formatTimestamp(row.finished_at) }}</template>
        <template #repository_name="{ row }">
          <button
            v-if="row.repository_id"
            type="button"
            class="name-link"
            :title="row.repository_name || row.repository_id"
            @click="openRepository(row)"
          >
            {{ row.repository_name || shortDigest(row.repository_id, 8) }}
          </button>
          <span v-else>项目级任务</span>
        </template>
        <template #status_progress="{ row }">
          <div class="task-status-progress">
            <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
            <t-progress :percentage="Number(row.progress_percent || 0)" :label="true" size="small" />
          </div>
        </template>
        <template #type="{ row }">{{ taskTypeLabel(row.type) }}</template>
        <template #trigger="{ row }">
          <t-tag :theme="taskTriggerTheme(row.trigger)" variant="light">{{ taskTriggerLabel(row.trigger) }}</t-tag>
        </template>
        <template #status="{ row }">
          <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
        </template>
        <template #progress="{ row }">
          <t-progress :percentage="Number(row.progress_percent || 0)" :label="true" size="small" />
        </template>
        <template #storage_node_name="{ row }">
          {{ row.storage_node_name || shortDigest(row.storage_node_id, 8) }}
        </template>
        <template #duration="{ row }">{{ taskDuration(row) }}</template>
        <template #error="{ row }">
          <t-tooltip v-if="row.error_code" :content="repositoryTaskErrorText(row)">
            <span class="error-summary"
              ><span class="error-code">{{ row.error_zh_message || row.error_code }}</span
              ><code v-if="row.error_zh_message">{{ row.error_code }}</code></span
            >
          </t-tooltip>
          <span v-else>-</span>
        </template>
        <template #op="{ row }">
          <t-tooltip content="查看详情">
            <t-button shape="square" variant="text" aria-label="查看详情" @click="openTask(row)"
              ><browse-icon
            /></t-button>
          </t-tooltip>
        </template>
      </t-table>
    </div>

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

    <t-drawer v-model:visible="detailVisible" header="任务详情" size="720px" :footer="false">
      <template v-if="selectedTask">
        <section class="task-detail">
          <div>
            <span>任务 ID</span><code>{{ selectedTask.id }}</code>
          </div>
          <div>
            <span>仓库</span><strong>{{ selectedTask.repository_name || selectedTask.repository_id }}</strong>
          </div>
          <div>
            <span>节点</span
            ><strong>{{ selectedTask.storage_node_name || selectedTask.storage_node_id || '-' }}</strong>
          </div>
          <div>
            <span>类型</span><strong>{{ taskTypeLabel(selectedTask.type) }}</strong>
          </div>
          <div>
            <span>触发方式</span>
            <t-tag :theme="taskTriggerTheme(selectedTask.trigger)" variant="light">
              {{ taskTriggerLabel(selectedTask.trigger) }}
            </t-tag>
          </div>
          <div>
            <span>状态</span>
            <t-tag :theme="taskStatusTheme(selectedTask.status)" variant="light">
              {{ taskStatusLabel(selectedTask.status) }}
            </t-tag>
          </div>
          <div>
            <span>进度</span><strong>{{ selectedTask.progress_percent || 0 }}%</strong>
          </div>
          <div>
            <span>创建时间</span><strong>{{ formatTimestamp(selectedTask.created_at) }}</strong>
          </div>
          <div>
            <span>开始时间</span><strong>{{ formatTimestamp(selectedTask.started_at) }}</strong>
          </div>
          <div>
            <span>结束时间</span><strong>{{ formatTimestamp(selectedTask.finished_at) }}</strong>
          </div>
          <div>
            <span>带宽限制</span><strong>{{ taskBandwidthLabel(selectedTask.bandwidth_limit_bytes) }}</strong>
          </div>
          <div>
            <span>最大并发下载</span><strong>{{ selectedTask.max_parallel_downloads || '未限制' }}</strong>
          </div>
          <div class="wide">
            <span>当前步骤</span
            ><strong :title="selectedTask.current_step">{{
              repositoryTaskStepLabel(selectedTask.current_step)
            }}</strong>
          </div>
          <div class="wide">
            <span>发布版本</span><code>{{ selectedTask.revision_id || '-' }}</code>
          </div>
          <div class="wide">
            <span>错误码</span><code>{{ selectedTask.error_code || '-' }}</code>
          </div>
          <div class="wide">
            <span>失败摘要</span><strong>{{ repositoryTaskErrorText(selectedTask) }}</strong>
          </div>
          <div class="wide task-actions">
            <span>完整日志</span>
            <t-button variant="outline" :loading="logDownloading" @click="downloadTaskLogBundle(selectedTask)">
              <template #icon><download-icon /></template>
              下载脱敏日志包
            </t-button>
          </div>
        </section>
        <section v-if="sortedTaskResultItems.length" class="result-items">
          <h3>逐包处理结果</h3>
          <t-table
            row-key="id"
            size="small"
            :data="sortedTaskResultItems"
            :columns="resultItemColumns"
            :pagination="null"
          >
            <template #package="{ row }">
              <code :title="row.package_nevra || row.item_key">{{ row.package_nevra || row.item_key }}</code>
            </template>
            <template #status="{ row }">
              <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
            </template>
            <template #result="{ row }">
              <t-tooltip :content="resultItemDetail(row)">
                <span :class="{ 'error-code': row.error_code }">{{ resultItemSummary(row) }}</span>
              </t-tooltip>
            </template>
            <template #duration="{ row }">{{ taskDuration(row) }}</template>
          </t-table>
        </section>
        <section v-if="sortedTaskTargets.length" class="target-results">
          <h3>目标执行结果</h3>
          <t-table row-key="id" size="small" :data="sortedTaskTargets" :columns="targetColumns" :pagination="null">
            <template #target="{ row }">
              <div class="target-name">
                <strong>{{ row.target_type || 'TMS_AGENT' }}</strong>
                <code>{{ row.tms_agent_id || row.target_id }}</code>
              </div>
            </template>
            <template #status="{ row }">
              <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
            </template>
            <template #progress="{ row }">{{ Number(row.progress_percent || 0) }}%</template>
            <template #duration="{ row }">{{ targetDuration(row) }}</template>
            <template #result="{ row }">
              <t-tooltip
                :content="repositoryTaskErrorText(row) === '-' ? targetResult(row) : repositoryTaskErrorText(row)"
              >
                <span :class="{ 'error-code': row.error_code }">{{ targetResult(row) }}</span>
              </t-tooltip>
            </template>
          </t-table>
        </section>
      </template>
    </t-drawer>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import type { PrimaryTableCol } from 'tdesign-vue-next';
import { BrowseIcon, DownloadIcon, RefreshIcon } from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import RepositoryColumnSettings from './components/RepositoryColumnSettings.vue';
import RepositoryFilterBar from './components/RepositoryFilterBar.vue';
import { useRepositoryColumns } from './table-columns';
import type { RepositoryColumnOption } from './table-columns';
import { useRepositoryTableAffix } from './useRepositoryTableAffix';
import targetResult from './target-result';
import type {
  RepositoryStorageNode,
  RepositoryTask,
  RepositoryTaskResultItem,
  RepositoryTaskStatistics,
  RepositoryTaskTarget,
  SoftwareRepository,
} from './types';
import { RepositoryTaskStatus, RepositoryTaskType } from './types';
import {
  formatBytes,
  formatTimestamp,
  repositoryErrorMessage,
  repositoryTaskErrorText,
  repositoryTaskStepLabel,
  shortDigest,
  taskStatusLabel,
  taskStatusTheme,
  taskTypeLabel,
} from './utils';

const route = useRoute();
const router = useRouter();
const projectId = computed(() => String(route.query.project_id || ''));
const loading = ref(false);
const tasks = ref<RepositoryTask[]>([]);
const repositories = ref<SoftwareRepository[]>([]);
const nodes = ref<RepositoryStorageNode[]>([]);
const filters = reactive({
  repository_id: String(route.query.repository_id || ''),
  storage_node_id: String(route.query.storage_node_id || ''),
  type: undefined as number | undefined,
  status: undefined as number | undefined,
  trigger: String(route.query.trigger || ''),
  created_at_range: [] as string[],
});
const pagination = reactive({ current: 1, pageSize: 20, total: 0 });
const statistics = reactive<RepositoryTaskStatistics>({
  pending_count: 0,
  running_count: 0,
  failed_count: 0,
  success_count: 0,
});
const detailVisible = ref(false);
const selectedTask = ref<RepositoryTask | null>(null);
const logDownloading = ref(false);

/** targetStatusRank：封装本页面复用的数据转换或交互步骤。 */
function targetStatusRank(status: RepositoryTaskStatus) {
  if (status === RepositoryTaskStatus.Failed || status === RepositoryTaskStatus.PartialSuccess) return 0;
  if (status === RepositoryTaskStatus.Running || status === RepositoryTaskStatus.CancelRequested) return 1;
  if (status === RepositoryTaskStatus.Pending) return 2;
  return 3;
}

const sortedTaskTargets = computed(() =>
  [...(selectedTask.value?.targets || [])].sort(
    (left, right) => targetStatusRank(left.status) - targetStatusRank(right.status),
  ),
);
const sortedTaskResultItems = computed(() =>
  [...(selectedTask.value?.result_items || [])].sort(
    (left, right) => targetStatusRank(left.status) - targetStatusRank(right.status),
  ),
);

const repositoryOptions = computed(() => repositories.value.map((item) => ({ label: item.name, value: item.id })));
const nodeOptions = computed(() => nodes.value.map((item) => ({ label: item.name, value: item.id })));
const taskTypeOptions = [
  RepositoryTaskType.Sync,
  RepositoryTaskType.Upload,
  RepositoryTaskType.DeletePackage,
  RepositoryTaskType.RebuildMetadata,
  RepositoryTaskType.Publish,
  RepositoryTaskType.Validate,
  RepositoryTaskType.Distribute,
  RepositoryTaskType.MigrateRepository,
  RepositoryTaskType.NodeInstall,
  RepositoryTaskType.PackageInstall,
  RepositoryTaskType.InventoryImport,
].map((value) => ({ label: taskTypeLabel(value), value }));
const taskStatusOptions = [
  RepositoryTaskStatus.Pending,
  RepositoryTaskStatus.Running,
  RepositoryTaskStatus.CancelRequested,
  RepositoryTaskStatus.Canceled,
  RepositoryTaskStatus.Success,
  RepositoryTaskStatus.Failed,
  RepositoryTaskStatus.PartialSuccess,
].map((value) => ({ label: taskStatusLabel(value), value }));
const taskTriggerOptions = [
  { label: '手动', value: 'MANUAL' },
  { label: '定时调度', value: 'SCHEDULED' },
  { label: '重试', value: 'RETRY' },
  { label: '系统', value: 'SYSTEM' },
];
const statisticCards = computed(() => [
  {
    key: 'pending',
    label: '等待执行',
    status: RepositoryTaskStatus.Pending,
    value: Number(statistics.pending_count || 0),
  },
  {
    key: 'running',
    label: '执行中',
    status: RepositoryTaskStatus.Running,
    value: Number(statistics.running_count || 0),
  },
  { key: 'failed', label: '失败', status: RepositoryTaskStatus.Failed, value: Number(statistics.failed_count || 0) },
  {
    key: 'success',
    label: '已完成',
    status: RepositoryTaskStatus.Success,
    value: Number(statistics.success_count || 0),
  },
]);

const tableHost = ref<HTMLElement | null>(null);
const { headerAffixedTop, horizontalScrollAffixedBottom, pinColumns } = useRepositoryTableAffix(tableHost);
const columnOptions: RepositoryColumnOption[] = [
  { value: 'repository_name', label: '仓库', required: true },
  { value: 'type', label: '任务类型' },
  { value: 'status_progress', label: '状态/进度', conflicts: ['status', 'progress'] },
  { value: 'status', label: '状态', conflicts: ['status_progress'] },
  { value: 'progress', label: '进度', conflicts: ['status_progress'] },
  { value: 'storage_node_name', label: '执行节点' },
  { value: 'created_at', label: '创建时间' },
  { value: 'started_at', label: '开始时间' },
  { value: 'finished_at', label: '结束时间' },
  { value: 'trigger', label: '触发方式' },
  { value: 'duration', label: '耗时' },
  { value: 'error', label: '失败摘要' },
  { value: 'op', label: '操作', required: true },
];
const defaultColumns = [
  'repository_name',
  'type',
  'status_progress',
  'storage_node_name',
  'created_at',
  'duration',
  'error',
  'op',
];
const fullFieldColumns = columnOptions
  .filter((option) => option.value !== 'status_progress')
  .map((option) => option.value);
const { selectedColumnKeys, setSelectedColumns } = useRepositoryColumns('tasks', columnOptions, defaultColumns);
const allColumns: PrimaryTableCol<RepositoryTask>[] = [
  { colKey: 'repository_name', title: '仓库', width: 184, fixed: 'left', ellipsis: true },
  { colKey: 'type', title: '任务类型', width: 120 },
  { colKey: 'status_progress', title: '状态/进度', width: 140 },
  { colKey: 'status', title: '状态', width: 110 },
  { colKey: 'progress', title: '进度', width: 150 },
  { colKey: 'storage_node_name', title: '执行节点', width: 140, ellipsis: true },
  { colKey: 'created_at', title: '创建时间', width: 180 },
  { colKey: 'started_at', title: '开始时间', width: 180 },
  { colKey: 'finished_at', title: '结束时间', width: 180 },
  { colKey: 'trigger', title: '触发方式', width: 100 },
  { colKey: 'duration', title: '耗时', width: 85 },
  { colKey: 'error', title: '失败摘要', minWidth: 160, ellipsis: true },
  { colKey: 'op', title: '操作', width: 72, fixed: 'right' },
];
const columns = computed(() =>
  allColumns
    .filter((column) => selectedColumnKeys.value.includes(String(column.colKey)))
    .map((column) => ({ ...column, fixed: pinColumns.value ? column.fixed : undefined })),
);
const targetColumns = [
  { colKey: 'target', title: '目标执行节点', minWidth: 180 },
  { colKey: 'status', title: '状态', width: 96 },
  { colKey: 'progress', title: '进度', width: 72 },
  { colKey: 'duration', title: '耗时', width: 80 },
  { colKey: 'result', title: '结果摘要', minWidth: 180, ellipsis: true },
];
const resultItemColumns = [
  { colKey: 'package', title: '软件包 NEVRA', minWidth: 220, ellipsis: true },
  { colKey: 'status', title: '状态', width: 96 },
  { colKey: 'result', title: '处理结果', minWidth: 220, ellipsis: true },
  { colKey: 'duration', title: '耗时', width: 88 },
];

/** loadOptions：读取服务端数据并维护当前页面的加载状态。 */
async function loadOptions() {
  if (!projectId.value) return;
  const [repositoryResult, nodeResult] = await Promise.allSettled([
    repositoryApi.listRepositories({ project_id: projectId.value, page_request: { page_number: 1, page_size: 200 } }),
    repositoryApi.listRepositoryStorageNodes({
      project_id: projectId.value,
      page_request: { page_number: 1, page_size: 200 },
    }),
  ]);
  repositories.value =
    repositoryResult.status === 'fulfilled' ? (repositoryResult.value as any)?.repositories || [] : [];
  nodes.value = nodeResult.status === 'fulfilled' ? (nodeResult.value as any)?.storage_nodes || [] : [];
}

/** loadTasks：读取服务端数据并维护当前页面的加载状态。 */
async function loadTasks() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryTasks({
      project_id: projectId.value,
      ...(filters.repository_id ? { repository_id: filters.repository_id } : {}),
      ...(filters.storage_node_id ? { storage_node_id: filters.storage_node_id } : {}),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.trigger ? { trigger: filters.trigger } : {}),
      ...(filters.created_at_range[0] ? { created_at_from: new Date(filters.created_at_range[0]).toISOString() } : {}),
      ...(filters.created_at_range[1] ? { created_at_to: new Date(filters.created_at_range[1]).toISOString() } : {}),
      page_request: { page_number: pagination.current, page_size: pagination.pageSize },
    });
    tasks.value = response?.tasks || [];
    pagination.total = Number(response?.page_response?.count || 0);
    Object.assign(statistics, response?.statistics || {});
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载任务总览失败'));
  } finally {
    loading.value = false;
  }
}

/** search：封装本页面复用的数据转换或交互步骤。 */
function search() {
  pagination.current = 1;
  router.replace({
    path: '/repository/tasks',
    query: {
      project_id: projectId.value,
      ...(filters.repository_id ? { repository_id: filters.repository_id } : {}),
      ...(filters.storage_node_id ? { storage_node_id: filters.storage_node_id } : {}),
      ...(filters.type ? { type: String(filters.type) } : {}),
      ...(filters.status ? { status: String(filters.status) } : {}),
      ...(filters.trigger ? { trigger: filters.trigger } : {}),
      ...(filters.created_at_range[0] ? { created_at_from: new Date(filters.created_at_range[0]).toISOString() } : {}),
      ...(filters.created_at_range[1] ? { created_at_to: new Date(filters.created_at_range[1]).toISOString() } : {}),
    },
  });
  loadTasks();
}

/** resetFilters：重置本页面的临时状态。 */
function resetFilters() {
  filters.repository_id = '';
  filters.storage_node_id = '';
  filters.type = undefined;
  filters.status = undefined;
  filters.trigger = '';
  filters.created_at_range = [];
  search();
}

/** applyStatusFilter：应用用户选择的配置并刷新相关视图。 */
function applyStatusFilter(status: RepositoryTaskStatus) {
  filters.status = filters.status === status ? undefined : status;
  search();
}

/** pageChanged：封装本页面复用的数据转换或交互步骤。 */
function pageChanged(value) {
  pagination.current = value.current;
  pagination.pageSize = value.pageSize;
  loadTasks();
}

/** openTask：打开操作入口并准备其所需上下文。 */
async function openTask(task: RepositoryTask) {
  selectedTask.value = task;
  detailVisible.value = true;
  try {
    const response: any = await repositoryApi.describeRepositoryTask({ task_id: task.id });
    selectedTask.value = response?.task || task;
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载任务详情失败'));
  }
}

/** openRepository：打开操作入口并准备其所需上下文。 */
function openRepository(task: RepositoryTask) {
  router.push({
    path: '/repository/detail',
    query: { project_id: projectId.value, repository_id: task.repository_id },
  });
}

/** timestampMillis：封装本页面复用的数据转换或交互步骤。 */
function timestampMillis(value) {
  if (!value) return 0;
  if (typeof value === 'string') return new Date(value).getTime();
  return Number(value.seconds || 0) * 1000;
}

/** TaskTiming：任务开始、结束和耗时展示数据。 */
type TaskTiming = {
  started_at?: RepositoryTask['started_at'];
  finished_at?: RepositoryTask['finished_at'];
  created_at?: RepositoryTask['created_at'];
  updated_at?: RepositoryTask['updated_at'];
};

/** taskDuration：封装本页面复用的数据转换或交互步骤。 */
function taskDuration(task: TaskTiming) {
  const start = timestampMillis(task.started_at || task.created_at);
  const end = timestampMillis(task.finished_at || task.updated_at);
  if (!start || !end || end < start) return '-';
  const seconds = Math.floor((end - start) / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

/** targetDuration：封装本页面复用的数据转换或交互步骤。 */
function targetDuration(target: RepositoryTaskTarget) {
  return taskDuration(target);
}

/** resultItemSummary：封装本页面复用的数据转换或交互步骤。 */
function resultItemSummary(item: RepositoryTaskResultItem) {
  if (item.error_code) return `${item.error_code}：${item.message || '处理失败'}`;
  return item.message || '处理成功';
}

/** resultItemDetail：封装本页面复用的数据转换或交互步骤。 */
function resultItemDetail(item: RepositoryTaskResultItem) {
  const summary = resultItemSummary(item);
  if (!item.result_json) return summary;
  try {
    return `${summary}\n${JSON.stringify(JSON.parse(item.result_json), null, 2)}`;
  } catch {
    return `${summary}\n${item.result_json}`;
  }
}

/** taskTriggerLabel：封装本页面复用的数据转换或交互步骤。 */
function taskTriggerLabel(value?: string) {
  return taskTriggerOptions.find((item) => item.value === value)?.label || value || '-';
}

/** taskTriggerTheme：封装本页面复用的数据转换或交互步骤。 */
function taskTriggerTheme(value?: string) {
  if (value === 'SYSTEM') return 'primary';
  if (value === 'SCHEDULED') return 'warning';
  if (value === 'RETRY') return 'danger';
  return 'default';
}

/** taskBandwidthLabel：封装本页面复用的数据转换或交互步骤。 */
function taskBandwidthLabel(value?: string | number) {
  const bytes = Number(value || 0);
  return bytes > 0 ? `${formatBytes(bytes)}/s` : '未限制';
}

/** responseFileName：封装本页面复用的数据转换或交互步骤。 */
function responseFileName(response: any, fallback: string) {
  const disposition =
    response?.headers?.['content-disposition'] || response?.headers?.get?.('content-disposition') || '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  try {
    return encoded ? decodeURIComponent(encoded) : plain || fallback;
  } catch {
    return plain || fallback;
  }
}

/** downloadTaskLogBundle：封装本页面复用的数据转换或交互步骤。 */
async function downloadTaskLogBundle(task: RepositoryTask) {
  logDownloading.value = true;
  try {
    const response: any = await repositoryApi.downloadRepositoryTaskLog({ task_id: task.id });
    const data = response?.data instanceof Blob ? response.data : response;
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = responseFileName(response, `repository-task-${task.id}-logs.tar.gz`);
    link.click();
    URL.revokeObjectURL(url);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '下载任务日志包失败'));
  } finally {
    logDownloading.value = false;
  }
}

/** restoreFiltersFromRoute：恢复已有元数据，继续复用原会话。 */
function restoreFiltersFromRoute() {
  filters.repository_id = String(route.query.repository_id || '');
  filters.storage_node_id = String(route.query.storage_node_id || '');
  filters.type = route.query.type ? Number(route.query.type) : undefined;
  filters.status = route.query.status ? Number(route.query.status) : undefined;
  filters.trigger = String(route.query.trigger || '');
  const from = route.query.created_at_from
    ? dayjs(String(route.query.created_at_from)).format('YYYY-MM-DD HH:mm:ss')
    : '';
  const to = route.query.created_at_to ? dayjs(String(route.query.created_at_to)).format('YYYY-MM-DD HH:mm:ss') : '';
  filters.created_at_range = from && to ? [from, to] : [];
}

watch(projectId, () => {
  restoreFiltersFromRoute();
  pagination.current = 1;
  loadOptions();
  loadTasks();
});
onMounted(() => {
  restoreFiltersFromRoute();
  loadOptions();
  loadTasks();
});
</script>

<style scoped lang="less">
.repository-tasks {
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

.task-statistics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.statistic-item {
  display: flex;
  min-width: 0;
  min-height: 72px;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border: 1px solid var(--td-component-stroke);
  border-radius: 4px;
  color: var(--td-text-color-primary);
  background: var(--td-bg-color-container);
  cursor: pointer;

  span {
    color: var(--td-text-color-secondary);
  }

  strong {
    font-size: 24px;
    line-height: 32px;
  }

  &.active {
    border-color: var(--td-brand-color);
    background: var(--td-brand-color-light);
  }
}

.task-table {
  &.t-table.t-table--column-fixed :deep(thead > tr > th.t-table__cell--fixed-left),
  &.t-table.t-table--column-fixed :deep(thead > tr > th.t-table__cell--fixed-right) {
    position: sticky;
  }

  margin-top: 20px;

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

.task-table-region {
  min-width: 0;
}

.task-status-progress {
  display: grid;
  gap: 6px;

  :deep(.t-tag) {
    width: fit-content;
  }
}

.error-summary {
  display: grid;
  min-width: 0;
  gap: 4px;

  > span,
  > code {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > code {
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.name-link {
  padding: 0;
  border: 0;
  color: var(--td-brand-color);
  background: transparent;
  cursor: pointer;
}

.error-code {
  color: var(--td-error-color);
}

.pagination-row {
  justify-content: flex-end;
  padding-top: 20px;
}

.task-detail {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 24px;
  border-top: 1px solid var(--td-component-stroke);

  > div {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
    align-items: center;
    padding: 14px 0;
    border-bottom: 1px solid var(--td-component-stroke);
  }

  > div > span:first-child {
    color: var(--td-text-color-secondary);
  }

  :deep(.t-tag) {
    justify-self: start;
    width: max-content;
    max-width: 100%;
  }

  code,
  strong {
    overflow-wrap: anywhere;
  }

  .wide {
    grid-column: 1 / -1;
  }

  .task-actions {
    align-items: center;
  }
}

.result-items,
.target-results {
  margin-top: 24px;

  h3 {
    margin: 0 0 12px;
    font-size: 16px;
  }
}

@media (max-width: 1200px) {
  .task-statistics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.target-name {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

@media (max-width: 900px) {
  .repository-tasks {
    padding: 16px;
  }

  .task-table,
  .pagination-row {
    max-width: 100%;
    overflow-x: auto;
  }

  .pagination-row {
    justify-content: flex-start;
  }

  .task-detail {
    grid-template-columns: 1fr;
  }

  .task-detail .wide {
    grid-column: auto;
  }
}
</style>
