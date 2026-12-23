<template>
  <!-- 统一任务查询一次返回仓库名称、进度和操作所需的仓库编号。 -->
  <div class="page-container">
    <div class="repo-page-header">
      <div class="repo-page-header__left">
        <span class="repo-page-header__title">任务总览</span>
        <span class="repo-page-header__count">{{ filteredRows.length }} 个任务</span>
      </div>
      <el-space :size="10">
        <el-button plain @click="taskColumnVisible = true">
          <template #icon><MIcon name="view-list"/></template>
          列配置
        </el-button>
        <el-button plain @click="reload">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
      </el-space>
    </div>

    <div class="task-stats">
      <div
        v-for="item in statCards"
        :key="item.key"
        class="task-stat"
        :class="{ active: statusFilter === item.key, [`is-${item.key}`]: true }"
        @click="toggleStatusFilter(item.key)"
      >
        <div class="task-stat__label">{{ item.label }}</div>
        <div class="task-stat__num">{{ item.count }}</div>
      </div>
    </div>

    <search-box show-reset @query="applyFilters" @reset="resetFilters">
      <el-form-item label="仓库">
        <el-select v-model="repositoryFilter" clearable filterable placeholder="全部仓库" style="width: 180px" @change="applyFilters">
          <el-option v-for="[id, name] in repositoryOptions" :key="id" :value="id" :label="name"/>
        </el-select>
      </el-form-item>
      <el-form-item label="类型">
        <el-select v-model="typeFilter" clearable :options="typeOptions" style="width: 180px"/>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="statusSelect" clearable :options="statusOptions" style="width: 160px"/>
      </el-form-item>
      <el-form-item label="关键字">
        <el-input v-model="keyword" clearable placeholder="仓库名或摘要" @keyup.enter="applyFilters"/>
      </el-form-item>
    </search-box>

    <el-dialog v-model="taskColumnVisible" title="列配置"  width="560px" :close-on-click-modal="false">
      <el-checkbox-group v-model="taskVisibleColumns" :options="taskColumnOptions" @change="saveTaskColumns"/>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px">
        <el-button plain @click="resetTaskColumns">恢复默认</el-button>
        <el-button type="primary" @click="taskColumnVisible = false">完成</el-button>
      </div>
    </el-dialog>

    <MTable row-key="key" :data="pagedRows" :columns="columns" :loading="loading" stripe hover>
      <template #repository="{ row }">
        <el-link underline="never" v-if="row.repository_id" type="primary" @click="goDetail(row)">
          {{ row.repository_name || `仓库 #${row.repository_id}` }}
        </el-link>
        <span v-else>-</span>
      </template>
      <template #type="{ row }">{{ typeText(row.type) }}</template>
      <template #status="{ row }">
        <el-tag :type="statusTheme(row.status)" light>{{ statusText(row.status) }}</el-tag>
      </template>
      <template #progress="{ row }">
        <el-progress
          v-if="row.total > 0"
          :percentage="Math.round((row.succeeded / row.total) * 100)"
          :status="row.failed > 0 ? 'exception' : undefined"
          :stroke-width="8"
          style="width: 130px"/>
        <span v-else>-</span>
      </template>
      <template #created="{ row }">{{ formatTime(row.created_at) }}</template>
      <template #action="{ row }">
        <el-link underline="never" type="primary" @click="openDetail(row)">查看详情</el-link>
      </template>
    </MTable>
    <el-pagination
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="filteredRows.length"
      :page-sizes="[20, 50, 100]"
      layout="total, sizes, prev, pager, next, jumper"
      style="margin-top: 12px; justify-content: flex-end"/>

    <!-- 任务详情抽屉 -->
    <el-drawer v-model="drawerVisible" :title="`任务详情 #${current?.id ?? ''}`" size="720px" >
      <template v-if="current">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="任务 ID">{{ current.id }}</el-descriptions-item>
          <el-descriptions-item label="仓库">
            {{ current.repository_name || (current.repository_id ? `仓库 #${current.repository_id}` : '-') }}
          </el-descriptions-item>
          <el-descriptions-item label="类型">{{ typeText(current.type) }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="statusTheme(current.status)" light>{{ statusText(current.status) }}</el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatTime(current.created_at) }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ current.started_at ? formatTime(current.started_at) : '-' }}</el-descriptions-item>
          <el-descriptions-item label="结束时间">{{ formatTime(current.finished_at) }}</el-descriptions-item>
          <el-descriptions-item label="触发方式">{{ TRIGGER_LABEL[current.trigger || ''] || '-' }}</el-descriptions-item>
          <el-descriptions-item label="执行节点">{{ current.storage_node_name || '-' }}</el-descriptions-item>
          <el-descriptions-item label="处理进度" :span="2">
            <template v-if="current.total > 0">{{ current.succeeded }} 成功 / {{ current.failed }} 失败 / 共 {{ current.total }}</template>
            <span v-else>暂无进度</span>
          </el-descriptions-item>
          <el-descriptions-item label="摘要" :span="2">{{ current.summary || '-' }}</el-descriptions-item>
        </el-descriptions>
        <div class="drawer-actions">
          <el-space :size="10">
            <el-button
              v-if="current.repository_id && (current.status === 'pending' || current.status === 'running')"
              plain
              @click="onCancel(current)">
              取消任务
            </el-button>
            <el-button
              v-if="current.repository_id && (current.status === 'failed' || current.status === 'canceled')"
              plain
              @click="onRetry(current)">
              重试
            </el-button>
            <el-button v-if="current.repository_id" plain @click="onDownloadLogs(current)">
              <template #icon><MIcon name="download"/></template>
              下载日志
            </el-button>
          </el-space>
        </div>
        <div v-if="current.repository_id" v-loading="detailLoading">
          <pre v-if="detailLogs" class="task-log-pre">{{ detailLogs }}</pre>
          <div v-else-if="logError" class="task-log-empty">任务日志加载失败，请重试</div>
          <div v-else-if="!detailLoading" class="task-log-empty">任务日志尚未生成或已过期</div>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { usePublishSelection } from '@/manage/pageContext';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  downloadFile,
  repositoryContentApi,
  repositoryExtraApi,
  taskApi,
} from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import { usePolling } from '@/manage/usePolling';
import { formatTime } from '@/manage/format';
import SearchBox from '@/manage/components/SearchBox.vue';
import { toRepositoryTaskRow, type RepositoryTaskRow } from '@/pages/manage/utils/unified-task-rows';

const router = useRouter();
const route = useRoute();
const { projectId, bindScope } = useProjectScope();

const rows = ref<RepositoryTaskRow[]>([]);
const drawerVisible = ref(false);
const current = ref<RepositoryTaskRow | null>(null);
const loading = ref(false);
const repositoryFilter = ref<number | undefined>(Number(route.query.repository_id) || undefined);
const repositoryOptions = computed(() => {
  const options = new Map<number, string>();
  rows.value.forEach((row) => {
    if (row.repository_id) options.set(row.repository_id, row.repository_name || `仓库 #${row.repository_id}`);
  });
  return Array.from(options);
});
const typeFilter = ref('');
const statusFilter = ref('');
const statusSelect = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);

const TYPE_MAP: Record<string, string> = {
  sync: '远程同步',
  sync_upstream: '远程同步',
  upload: '内容上传',
  package_delete: '删除软件包',
  rebuild_metadata: '重建元数据',
  repository_delete: '删除仓库',
  publish: '发布仓库',
  validate: '校验仓库',
  migrate: '迁移仓库',
  node_install: '安装仓库节点',
  package_install: '安装软件包',
  inventory_import: '导入仓库清单',
  check: '上游源检查',
  remote_sync: '远程同步',
  remote_publish: '远程发布',
};

const STATUS_MAP: Record<string, { text: string; theme: 'success' | 'danger' | 'warning' | 'primary' | 'info' }> = {
  pending: { text: '等待执行', theme: 'warning' },
  running: { text: '执行中', theme: 'primary' },
  success: { text: '已完成', theme: 'success' },
  partial_success: { text: '部分成功', theme: 'warning' },
  failed: { text: '失败', theme: 'danger' },
  timeout: { text: '超时', theme: 'danger' },
  canceled: { text: '已取消', theme: 'info' },
};

function typeText(type: string) {
  return TYPE_MAP[type] || type;
}
function statusText(status: string) {
  return STATUS_MAP[status]?.text || status;
}
function statusTheme(status: string) {
  return STATUS_MAP[status]?.theme || 'info';
}

const typeOptions = Object.entries(TYPE_MAP).map(([value, label]) => ({ value, label }));
const statusOptions = Object.entries(STATUS_MAP).map(([value, item]) => ({ value, label: item.text }));

const statCards = computed(() => {
  const count = (status: string) => rows.value.filter((row) => row.status === status).length;
  return [
    { key: 'pending', label: '等待执行', count: count('pending') },
    { key: 'running', label: '执行中', count: count('running') },
    { key: 'failed', label: '失败', count: count('failed') + count('partial_success') },
    { key: 'success', label: '已完成', count: count('success') },
  ];
});

// 列配置：复刻原版任务总览的「全部字段 / 恢复默认 / 应用」。
const ALL_TASK_COLUMNS = [
  { colKey: 'repository', title: '仓库', width: 180 },
  { colKey: 'type', title: '任务类型', width: 130 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'progress', title: '进度', width: 150 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'created', title: '创建时间', width: 170 },
  { colKey: 'started', title: '开始时间', width: 170 },
  { colKey: 'finished', title: '结束时间', width: 170 },
  { colKey: 'trigger_display', title: '触发方式', width: 100 },
  { colKey: 'storage_node_name', title: '执行节点', width: 130, ellipsis: true },
  { colKey: 'failure_summary', title: '失败摘要', width: 200, ellipsis: true },
  { colKey: 'duration', title: '耗时', width: 100 },
  { colKey: 'action', title: '操作', width: 100, fixed: 'right' },
];
const TASK_FIXED_COLUMNS = ['action'];
// 触发方式中文名（后端存 manual / schedule / node）
const TRIGGER_LABEL: Record<string, string> = {
  manual: '手动',
  schedule: '定时',
  node: '节点',
};
// 默认展示对齐原版任务总览：仓库/类型/状态/进度/执行节点/创建/开始/结束/触发方式/耗时
const DEFAULT_TASK_COLUMNS = [
  'repository', 'type', 'status', 'progress', 'storage_node_name', 'created', 'started', 'finished',
  'trigger_display', 'failure_summary', 'duration',
];
const TASK_COLUMN_STORAGE_KEY = 'repo-task-visible-columns';

function loadTaskColumns(): string[] {
  try {
    const raw = localStorage.getItem(TASK_COLUMN_STORAGE_KEY);
    if (!raw) return [...DEFAULT_TASK_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_TASK_COLUMNS];
    const valid = parsed.filter(
      (key) => typeof key === 'string' && ALL_TASK_COLUMNS.some((column) => column.colKey === key),
    );
    return valid.length ? valid : [...DEFAULT_TASK_COLUMNS];
  } catch {
    return [...DEFAULT_TASK_COLUMNS];
  }
}

const taskVisibleColumns = ref<string[]>(loadTaskColumns());
const taskColumnVisible = ref(false);
const taskColumnOptions = ALL_TASK_COLUMNS.filter(
  (column) => !TASK_FIXED_COLUMNS.includes(column.colKey),
).map((column) => ({ label: column.title, value: column.colKey }));
const columns = computed(() =>
  ALL_TASK_COLUMNS.filter(
    (column) =>
      TASK_FIXED_COLUMNS.includes(column.colKey) || taskVisibleColumns.value.includes(column.colKey),
  ),
);

function saveTaskColumns() {
  localStorage.setItem(TASK_COLUMN_STORAGE_KEY, JSON.stringify(taskVisibleColumns.value));
}

function resetTaskColumns() {
  taskVisibleColumns.value = [...DEFAULT_TASK_COLUMNS];
  saveTaskColumns();
}

function hasActiveTasks(): boolean {
  return rows.value.some((row) => row.status === 'pending' || row.status === 'running');
}

let rowsRevision = 0;
async function refreshRows() {
  const pid = projectId.value;
  rowsRevision += 1;
  const revision = rowsRevision;
  // 统一任务接口一轮一个请求（issue #21），替换旧的「列仓库 + 逐仓库 listTasks」N+1。
  const data = await taskApi.list({
    project_id: pid,
    domain: 'repository',
    limit: 200,
  });
  if (revision !== rowsRevision || pid !== projectId.value) return;
  rows.value = (data.list || []).map(toRepositoryTaskRow);
  const detail = current.value;
  if (drawerVisible.value && detail) {
    const next = rows.value.find((row) => row.id === detail.id && row.repository_id === detail.repository_id);
    if (next) current.value = next;
  }
}

// 轮询改统一入口（issue #21）：有在途任务 5s、空闲降到 30s；in-flight 守卫、
// 静默刷新（不闪 loading）、document.hidden 暂停与恢复可见立即补拉由 usePolling 负责。
const tasksPoller = usePolling(
  async () => {
    if (!projectId.value) return false;
    await refreshRows();
  },
  {
    interval: () => (hasActiveTasks() ? 5000 : 30000),
    backoffBase: 5000,
    immediate: false,
  },
);

function applyFilters() {
  page.value = 1;
}

function resetFilters() {
  repositoryFilter.value = undefined;
  typeFilter.value = '';
  statusSelect.value = '';
  keyword.value = '';
  statusFilter.value = '';
  applyFilters();
}

function toggleStatusFilter(key: string) {
  statusFilter.value = statusFilter.value === key ? '' : key;
  statusSelect.value = '';
  applyFilters();
}

// 客户端过滤 + 倒序；排序键 created_at 映射时已换算成秒（不再比较器里反复 new Date）。
const filteredRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const statusKey = statusSelect.value || statusFilter.value;
  return rows.value
    .filter((row) => {
      if (repositoryFilter.value && row.repository_id !== repositoryFilter.value) return false;
      if (typeFilter.value && row.type !== typeFilter.value) return false;
      if (statusKey) {
        if (statusKey === 'failed' ? !['failed', 'partial_success'].includes(row.status) : row.status !== statusKey) {
          return false;
        }
      }
      if (kw && !`${row.repository_name} ${row.summary}`.toLowerCase().includes(kw)) return false;
      return true;
    })
    .sort((a, b) => b.created_at - a.created_at);
});

// 原版「耗时」列：优先用 finished_at - created_at；进行中的任务按当前时间算。
function toSeconds(value: unknown): number {
  if (!value) return 0;
  const num = Number(value);
  if (Number.isFinite(num) && num > 0) return num > 1e12 ? num / 1000 : num;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed / 1000 : 0;
}

function formatDuration(row: { created_at?: unknown; finished_at?: unknown; status?: string }): string {
  const start = toSeconds(row.created_at);
  if (!start) return '-';
  const finished = toSeconds(row.finished_at);
  const active = row.status === 'pending' || row.status === 'running';
  const end = finished || (active ? Date.now() / 1000 : 0);
  if (!end) return '-';
  const sec = Math.max(0, Math.round(end - start));
  if (sec < 60) return `${sec}s`;
  const minutes = Math.floor(sec / 60);
  const rest = sec % 60;
  if (minutes < 60) return rest ? `${minutes}m${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h${minutes % 60}m`;
}

const pagedRows = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredRows.value.slice(start, start + pageSize.value).map((row) => ({
    ...row,
    duration: formatDuration(row as { created_at?: unknown; finished_at?: unknown; status?: string }),
    // 原版任务总览的「开始时间 / 结束时间 / 触发方式」；缺失时统一显示 '-'。
    started: row.started_at ? formatTime(row.started_at) : '-',
    finished: row.finished_at ? formatTime(row.finished_at) : '-',
    trigger_display: TRIGGER_LABEL[row.trigger || ''] || '-',
  }));
});

async function reload() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    await refreshRows();
    // 有在途任务保持 5s 静默轮询，空闲降到 30s（start 已运行时为 no-op）。
    if (hasActiveTasks()) tasksPoller.start();
    else tasksPoller.stop();
  } catch (error: any) {
    notifyError(error, '加载任务失败');
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await bindScope();
  await reload();
  tasksPoller.start();
});

usePublishSelection(() => {
  const t = current.value;
  if (t) {
    return {
      kind: '仓库任务',
      id: t.id,
      repository: t.repository_name,
      type: t.type,
      status: t.status,
      summary: t.summary,
      failure: t.failure_summary,
    };
  }
  const filter: Record<string, unknown> = { kind: '任务列表' };
  const st = statusFilter.value || statusSelect.value;
  if (st) filter.status = st;
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});
const detailLoading = ref(false);
const detailLogs = ref('');
const logError = ref(false);
let logRevision = 0;

async function loadDetailLogs(row: RepositoryTaskRow) {
  logRevision += 1;
  const revision = logRevision;
  logError.value = false;
  detailLoading.value = false;
  if (!row.repository_id) return;
  detailLoading.value = true;
  try {
    const data = await repositoryContentApi.taskLogs(row.repository_id, row.id);
    if (revision !== logRevision) return;
    detailLogs.value = (data.list || [])
      .map((entry) => `[${formatTime(entry.created_at as number)}] [${entry.level}] ${entry.message}`)
      .join('\n');
  } catch {
    if (revision === logRevision) logError.value = true;
  } finally {
    if (revision === logRevision) detailLoading.value = false;
  }
}

function openDetail(row: RepositoryTaskRow) {
  current.value = row;
  detailLogs.value = '';
  drawerVisible.value = true;
  loadDetailLogs(row);
}

async function onDownloadLogs(row: RepositoryTaskRow) {
  if (!row.repository_id) return;
  try {
    await downloadFile(repositoryContentApi.taskLogsUrl(row.repository_id, row.id), `repository-task-${row.id}-logs.tar.gz`);
  } catch (error: any) {
    notifyError(error, '下载失败');
  }
}

async function onCancel(row: RepositoryTaskRow) {
  if (!row.repository_id) return;
  try {
    await repositoryExtraApi.cancelTask(row.repository_id, row.id);
    MessagePlugin.success('取消请求已提交，等待安全停止');
    reload();
  } catch (error: any) {
    notifyError(error, '取消失败');
  }
}

async function onRetry(row: RepositoryTaskRow) {
  if (!row.repository_id) return;
  try {
    const data = await repositoryExtraApi.retryTask(row.repository_id, row.id);
    MessagePlugin.success(`重试任务已创建：${data.task?.id ?? row.id}`);
    reload();
  } catch (error: any) {
    notifyError(error, '重试失败');
  }
}

function goDetail(row: RepositoryTaskRow) {
  if (!row.repository_id) return;
  router.push({ path: `/manage/repositories/${row.repository_id}`, query: { project_id: String(projectId.value) } });
}

watch(() => route.query.repository_id, (value) => {
  repositoryFilter.value = Number(value) || undefined;
  applyFilters();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.repo-page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0 12px;

  &__left {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  &__title {
    font-size: 18px;
    font-weight: 600;
  }

  &__count {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.task-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 12px;
}

.task-stat {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  cursor: pointer;

  &:hover {
    border-color: var(--td-brand-color);
  }

  &.active {
    border-color: var(--td-brand-color);
    box-shadow: 0 1px 6px rgb(0 82 217 / 15%);
  }

  &__label {
    margin-bottom: 4px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__num {
    font-size: 26px;
    font-weight: 600;
  }

  &.is-running .task-stat__num {
    color: var(--td-brand-color);
  }

  &.is-failed .task-stat__num {
    color: #d54941;
  }

  &.is-success .task-stat__num {
    color: #008858;
  }
}

.drawer-actions {
  margin: 14px 0;
}

.task-log-pre {
  max-height: 420px;
  padding: 12px;
  overflow: auto;
  font-size: 12px;
  line-height: 18px;
  background: var(--td-gray-color-14, #1c1f23);
  color: #e6e8ea;
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-all;
}

.task-log-empty {
  padding: 24px 0;
  color: var(--td-text-color-placeholder);
  text-align: center;
}
</style>
