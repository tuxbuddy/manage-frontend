<template>
  <!-- 任务与事件工作台（issue #6）：把运维任务 / 仓库任务 / 命令执行记录拉平成
       一张统一任务表（状态/资源/时间检索 + 失败重试 + 在途取消），下方给出
       操作记录流与内核事件区。现有 CRUD 页面保留，本页只做入口层聚合。 -->
  <div class="page-container">
    <ToolBox>
      <template #left>
        <span class="ops-title">任务与事件工作台</span>
        <span v-if="projectName" class="workbench-subtitle">当前部门：{{ projectName }}</span>
      </template>
      <template #right>
        <span class="workbench-refresh-hint">每 15 秒自动刷新</span>
        <t-button variant="outline" :loading="loading" @click="reload()">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
      </template>
    </ToolBox>

    <!-- 统计卡：点击即按状态过滤统一任务表 -->
    <div class="workbench-stats">
      <StatCard title="进行中（含等待执行）" :num="summary.running" tips="运维 + 仓库任务的在途数量" clickable @click="applyStatus('running')" />
      <StatCard title="失败待处理" :num="summary.failed" tips="失败 / 部分成功 / 超时，可直接重试" alert clickable @click="applyStatus('failed')" />
      <StatCard title="已完成" :num="summary.success" tips="当前加载窗口内的终态成功数" clickable @click="applyStatus('success')" />
      <StatCard title="任务总数" :num="rows.length" tips="本页聚合的记录条数（命令记录含在内）" />
    </div>

    <SearchBox show-reset @query="applyFilters" @reset="resetFilters">
      <t-form-item label="状态">
        <t-select v-model="status" style="width: 150px" :options="STATUS_OPTIONS" />
      </t-form-item>
      <t-form-item label="来源">
        <t-select v-model="source" style="width: 150px">
          <t-option value="all" label="全部来源" />
          <t-option value="ops" label="运维任务" />
          <t-option value="repository" label="仓库任务" />
          <t-option value="command" label="命令执行" />
        </t-select>
      </t-form-item>
      <t-form-item label="时间">
        <t-select v-model="timeWindow" style="width: 150px">
          <t-option value="all" label="全部时间" />
          <t-option value="24h" label="近 24 小时" />
          <t-option value="3d" label="近 3 天" />
          <t-option value="7d" label="近 7 天" />
        </t-select>
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" clearable placeholder="任务 / 资源 / 创建人" @enter="applyFilters" />
      </t-form-item>
    </SearchBox>

    <t-table
      row-key="key"
      hover
      stripe
      :data="pagedRows"
      :columns="taskColumns"
      :loading="loading"
      :row-class-name="rowClass"
      @row-click="onRowClick"
    >
      <template #source="{ row }">
        <t-tag variant="light" :theme="sourceTheme(row.source)">{{ sourceLabel(row.source) }}</t-tag>
      </template>
      <template #status="{ row }">
        <t-tag :theme="statusTheme(row.status)" light>{{ row.statusText }}</t-tag>
      </template>
      <template #reason="{ row }">
        <span v-if="row.reason" :title="row.reason" class="workbench-reason">{{ row.reason }}</span>
        <span v-else>-</span>
      </template>
      <template #created="{ row }">{{ formatTime(row.createdAt) }}</template>
      <template #duration="{ row }">{{ durationText(row) }}</template>
      <template #op="{ row }">
        <t-space size="8px" separator="|">
          <t-link v-if="row.canRetry" theme="primary" @click.stop="retry(row)">重试</t-link>
          <t-link v-if="row.canCancel" theme="danger" @click.stop="cancel(row)">取消</t-link>
          <t-link theme="primary" @click.stop="goSource(row)">前往处理</t-link>
        </t-space>
      </template>
    </t-table>
    <t-pagination
      v-if="filteredRows.length > pageSize"
      v-model="page"
      v-model:page-size="pageSize"
      :total="filteredRows.length"
      :page-size-options="[20, 50, 100]"
      style="margin-top: 12px; justify-content: flex-end"
    />
    <p class="manage-tip workbench-load-tip">
      统一任务表聚合当前部门的运维任务（最近 50 条）、仓库任务（每仓库最近 20 条）与命令执行记录（最近 50 条），
      按「待处理 → 正在执行 → 已完成」组织；完整列表仍在各域页面。
    </p>

    <!-- 操作记录 + 内核事件：宽屏并排，窄屏纵向 -->
    <div class="workbench-lower">
      <section v-if="!auditDenied" class="workbench-panel">
        <div class="workbench-panel__header">
          <span class="workbench-panel__title">最近操作记录</span>
          <t-link theme="primary" @click="goPage('/manage/audit')">查看全部</t-link>
        </div>
        <t-table row-key="id" size="small" :data="auditRows" :columns="auditColumns" hover>
          <template #created="{ row }">{{ formatTime(row.created_at) }}</template>
          <template #audit_status="{ row }">
            <t-tag :theme="row.status >= 400 ? 'danger' : 'success'" variant="light">{{ row.status }}</t-tag>
          </template>
        </t-table>
      </section>

      <section class="workbench-panel">
        <div class="workbench-panel__header">
          <span class="workbench-panel__title">内核事件</span>
          <t-tag theme="warning" variant="light">等待后端</t-tag>
        </div>
        <t-alert
          :theme="kernelEventsOn ? 'info' : 'warning'"
          class="workbench-event-alert"
          :message="
            kernelEventsOn
              ? '功能开关已开启（VITE_KERNEL_EVENTS=1）。内核事件的摄取与查询接口由 manage-service#8 交付中，路径未定，接入前本区不会发起任何请求。'
              : '内核事件（OOM Kill / 进程异常退出 / TCP Reset / 慢 IO）依赖 manage-service#8 的摄取与查询接口，该 issue 尚未约定 REST 路径，因此这里不虚构接口地址，仅展示规划契约。'
          "
        />
        <t-table row-key="field" size="small" :data="EVENT_CONTRACT_ROWS" :columns="contractColumns" hover>
          <template #field="{ row }"><code class="workbench-code">{{ row.field }}</code></template>
        </t-table>
        <div class="workbench-demo">
          <span class="workbench-demo__tag">示例数据（规划契约演示，非真实事件）</span>
          <t-table row-key="event_id" size="small" :data="EVENT_DEMO_ROWS" :columns="eventColumns" hover>
            <template #kind="{ row }">{{ EVENT_KIND_LABEL[row.kind] || row.kind }}</template>
            <template #severity="{ row }">
              <t-tag :theme="row.severity === 'critical' ? 'danger' : 'warning'" variant="light">
                {{ EVENT_SEVERITY_LABEL[row.severity] || row.severity }}
              </t-tag>
            </template>
            <template #observed_at="{ row }">{{ formatTime(row.observed_at) }}</template>
            <template #ingested_at="{ row }">{{ formatTime(row.ingested_at) }}</template>
            <template #quality="{ row }">{{ EVENT_QUALITY_LABEL[row.quality] || row.quality }}</template>
          </t-table>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  auditApi,
  commandApi,
  opsApi,
  repositoryApi,
  repositoryExtraApi,
  type AuditLog,
} from '@/manage/api';
import { formatDuration, formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import { usePublishSelection } from '@/manage/pageContext';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import StatCard from '@/manage/components/StatCard.vue';
import {
  filterWorkbenchTasks,
  fromCommandAction,
  fromOpsTask,
  fromRepositoryTask,
  sourceLabel,
  summarizeWorkbenchTasks,
  WORKBENCH_STATUS_OPTIONS as STATUS_OPTIONS,
  type RepositoryTaskLike,
  type WorkbenchStatusFilter,
  type WorkbenchTaskRow,
} from '@/pages/manage/utils/workbench-tasks';
import {
  KERNEL_EVENT_CONTRACT_ROWS as EVENT_CONTRACT_ROWS,
  KERNEL_EVENT_PLACEHOLDER_ROWS as EVENT_DEMO_ROWS,
  KERNEL_EVENT_KIND_LABEL as EVENT_KIND_LABEL,
  KERNEL_EVENT_QUALITY_LABEL as EVENT_QUALITY_LABEL,
  KERNEL_EVENT_SEVERITY_LABEL as EVENT_SEVERITY_LABEL,
  kernelEventsEnabled,
} from '@/pages/manage/utils/kernel-events';

const router = useRouter();
const { projectId, projectName, bindScope } = useProjectScope();

// ==================== 统一任务视图 ====================

const rows = ref<WorkbenchTaskRow[]>([]);
const loading = ref(false);
const status = ref<WorkbenchStatusFilter>('all');
const source = ref<'all' | WorkbenchTaskRow['source']>('all');
const timeWindow = ref<'all' | '24h' | '3d' | '7d'>('all');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);

const summary = computed(() => summarizeWorkbenchTasks(rows.value));

// 时间窗换算成秒级起点；all/未知值都不限制。
function sinceTs(): number | undefined {
  if (timeWindow.value === 'all') return undefined;
  const now = Math.floor(Date.now() / 1000);
  const windows: Record<string, number> = { '24h': 86400, '3d': 3 * 86400, '7d': 7 * 86400 };
  return now - windows[timeWindow.value];
}

const taskColumns = [
  { colKey: 'source', title: '来源', width: 96 },
  { colKey: 'title', title: '任务', ellipsis: true, width: 190 },
  { colKey: 'status', title: '状态', width: 96 },
  { colKey: 'target', title: '资源 / 目标', width: 150, ellipsis: true },
  { colKey: 'reason', title: '原因', ellipsis: true },
  { colKey: 'creator', title: '创建人', width: 96, ellipsis: true },
  { colKey: 'created', title: '创建时间', width: 160 },
  { colKey: 'duration', title: '耗时', width: 110 },
  { colKey: 'op', title: '操作', width: 190, fixed: 'right' },
];

const filteredRows = computed(() => {
  const list = filterWorkbenchTasks(rows.value, {
    status: status.value,
    keyword: keyword.value,
    since: sinceTs(),
  });
  return source.value === 'all' ? list : list.filter((row) => row.source === source.value);
});

const pagedRows = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filteredRows.value.slice(start, start + pageSize.value);
});

function statusTheme(value: string) {
  if (value === 'success') return 'success';
  if (value === 'failed' || value === 'timeout' || value === 'canceled') return 'danger';
  if (value === 'partial_success') return 'warning';
  if (value === 'running' || value === 'sent' || value === 'pending') return 'primary';
  return 'default';
}

function sourceTheme(value: WorkbenchTaskRow['source']) {
  if (value === 'ops') return 'primary';
  if (value === 'repository') return 'warning';
  return 'default';
}

// 进行中任务的耗时按加载时刻动态估算；终态任务用 created/finished 差值。
const nowSec = ref(Math.floor(Date.now() / 1000));
function durationText(row: WorkbenchTaskRow): string {
  if (row.durationSec !== undefined) return formatDuration(row.durationSec);
  if (['pending', 'running', 'sent'].includes(row.status) && row.createdAt > 0) {
    return `${formatDuration(Math.max(nowSec.value - row.createdAt, 0))}（进行中）`;
  }
  return '-';
}

// 统计卡点击 → 切状态筛选（再点同状态恢复全部）。
function applyStatus(value: WorkbenchStatusFilter) {
  status.value = status.value === value ? 'all' : value;
  page.value = 1;
}

function applyFilters() {
  page.value = 1;
}

function resetFilters() {
  status.value = 'all';
  source.value = 'all';
  timeWindow.value = 'all';
  keyword.value = '';
  page.value = 1;
}

// ==================== 数据加载（轮询复用同一入口） ====================

// 仓库任务没有全局列表接口，按仓库聚合（同任务总览页口径，规模收紧到 100 仓库 × 20 条）。
async function loadRepositoryTasks(): Promise<WorkbenchTaskRow[]> {
  if (!projectId.value) return [];
  const data = await repositoryApi.list(projectId.value, { page: 1, page_size: 100 });
  const repos = data.list || [];
  const results = await Promise.allSettled(
    repos.map(async (repo) => {
      const tasks = await repositoryApi.listTasks(repo.id, { page: 1, page_size: 20 });
      return (tasks.list || []).map((task) =>
        fromRepositoryTask({ ...task, repository_name: repo.name } as RepositoryTaskLike),
      );
    }),
  );
  return results.flatMap((item) => (item.status === 'fulfilled' ? item.value : []));
}

async function load(silent = false) {
  if (!projectId.value) return;
  if (!silent) loading.value = true;
  nowSec.value = Math.floor(Date.now() / 1000);
  try {
    const [opsResult, repoResult, commandResult] = await Promise.allSettled([
      opsApi.list(projectId.value, { page: 1, page_size: 50 }),
      loadRepositoryTasks(),
      commandApi.listActions(projectId.value, { page: 1, page_size: 50 }),
    ]);
    const merged: WorkbenchTaskRow[] = [];
    if (opsResult.status === 'fulfilled') (opsResult.value.list || []).forEach((task) => merged.push(fromOpsTask(task)));
    else if (!silent) notifyError(opsResult.reason, '加载运维任务失败');
    if (repoResult.status === 'fulfilled') merged.push(...repoResult.value);
    if (commandResult.status === 'fulfilled')
      (commandResult.value.list || []).forEach((action) => merged.push(fromCommandAction(action)));
    rows.value = merged;
  } finally {
    if (!silent) loading.value = false;
  }
}

function reload() {
  page.value = 1;
  load(false);
}

// ==================== 重试 / 取消 / 跳转 ====================

async function retry(row: WorkbenchTaskRow) {
  try {
    if (row.source === 'ops') {
      await opsApi.retry(row.id);
      MessagePlugin.success('已重试');
    } else if (row.source === 'repository' && row.repositoryId) {
      const data = await repositoryExtraApi.retryTask(row.repositoryId, row.id);
      MessagePlugin.success(`重试任务已创建：${data.task?.id ?? row.id}`);
    }
    await load(true);
  } catch (error: any) {
    notifyError(error, '重试失败');
  }
}

async function cancel(row: WorkbenchTaskRow) {
  try {
    if (row.source === 'ops') {
      await opsApi.cancel(row.id);
      MessagePlugin.success('已取消');
    } else if (row.source === 'repository' && row.repositoryId) {
      await repositoryExtraApi.cancelTask(row.repositoryId, row.id);
      MessagePlugin.success('取消请求已提交，等待安全停止');
    }
    await load(true);
  } catch (error: any) {
    notifyError(error, '取消失败');
  }
}

function goPage(path: string) {
  const pid = projectId.value;
  router.push(pid ? { path, query: { project_id: String(pid) } } : path);
}

// 各域页面继续承载完整列表与详情；工作台只负责把人送到正确的地方。
function goSource(row: WorkbenchTaskRow) {
  const pid = projectId.value;
  const query: Record<string, string> = pid ? { project_id: String(pid) } : {};
  if (row.source === 'repository' && row.repositoryId) {
    query.repository_id = String(row.repositoryId);
    router.push({ path: '/manage/repository-tasks', query });
    return;
  }
  goPage(row.source === 'ops' ? '/manage/operations' : '/manage/commands');
}

// ==================== 选中行 → Copilot 上下文（issue #6 上下文联动） ====================

const selected = ref<WorkbenchTaskRow | null>(null);
function rowClass({ row }: { row: WorkbenchTaskRow }) {
  return selected.value?.key === row.key ? 'workbench-row--selected' : '';
}
function onRowClick({ row }: { row: WorkbenchTaskRow }) {
  selected.value = selected.value?.key === row.key ? null : row;
}

usePublishSelection(() => {
  const row = selected.value;
  if (row) {
    return {
      kind: sourceLabel(row.source),
      id: row.id,
      title: row.title,
      target: row.target,
      status: row.statusText,
    };
  }
  return {
    kind: '任务工作台',
    total: filteredRows.value.length,
    running: summary.value.running,
    failed: summary.value.failed,
  };
});

// ==================== 操作记录 / 内核事件 ====================

const auditRows = ref<AuditLog[]>([]);
// 非超管访问 /api/v1/audit/logs 会 403：静默隐藏卡片，不让工作台报错。
const auditDenied = ref(false);
const auditColumns = [
  { colKey: 'created', title: '时间', width: 160 },
  { colKey: 'username', title: '用户', width: 100, ellipsis: true },
  { colKey: 'action', title: '动作', width: 150, ellipsis: true },
  { colKey: 'path', title: '资源路径', ellipsis: true },
  { colKey: 'audit_status', title: '结果', width: 80 },
];

async function loadAudit() {
  try {
    const data = await auditApi.list({ page: 1, page_size: 8 });
    auditRows.value = data.list || [];
    auditDenied.value = false;
  } catch {
    auditDenied.value = true;
  }
}

const kernelEventsOn = kernelEventsEnabled();
const contractColumns = [
  { colKey: 'field', title: '字段', width: 170 },
  { colKey: 'label', title: '说明（manage-service#8 存储模型）' },
  { colKey: 'sample', title: '示例', width: 170, ellipsis: true },
];
const eventColumns = [
  { colKey: 'kind', title: '类型', width: 120 },
  { colKey: 'severity', title: '级别', width: 80 },
  { colKey: 'agent_id', title: '节点', width: 70 },
  { colKey: 'observed_at', title: '发生时间', width: 160 },
  { colKey: 'ingested_at', title: '入库时间', width: 160 },
  { colKey: 'quality', title: '质量', width: 170, ellipsis: true },
];

// ==================== 生命周期 ====================

let refreshTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  try {
    await bindScope();
    await Promise.all([load(false), loadAudit()]);
    // 任务领取/执行由 agent 异步完成，与运维任务页一致的 15s 静默刷新。
    refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        load(true);
        loadAudit();
      }
    }, 15000);
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});

onBeforeUnmount(() => {
  if (refreshTimer) clearInterval(refreshTimer);
});
</script>

<style lang="less" scoped>
.workbench-subtitle {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.workbench-refresh-hint {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.workbench-stats {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(4, 1fr);
  margin-bottom: 12px;

  @media (max-width: 1200px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.workbench-load-tip {
  margin-top: 8px;
}

.workbench-lower {
  display: grid;
  gap: 16px;
  grid-template-columns: 1fr;
  margin-top: 16px;

  @media (min-width: 1200px) {
    grid-template-columns: 1fr 1.4fr;
  }
}

.workbench-panel {
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  padding: 12px 16px 16px;
}

.workbench-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.workbench-panel__title {
  font-size: 14px;
  font-weight: 600;
}

.workbench-reason {
  color: var(--td-text-color-secondary);
}

.workbench-event-alert {
  margin-bottom: 10px;
}

.workbench-code {
  font-size: 12px;
}

.workbench-demo {
  margin-top: 12px;

  &__tag {
    display: inline-block;
    margin-bottom: 6px;
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }
}

.workbench-row--selected {
  background: var(--td-brand-color-1);
}

:deep(.workbench-row--selected) td {
  background: var(--td-brand-color-1);
}
</style>
