<template>
  <!-- 任务与事件工作台（issue #6）：把运维任务 / 仓库任务 / 命令执行记录拉平成
       一张统一任务表（状态/资源/时间检索 + 失败重试 + 在途取消），下方给出
       操作记录流与内核事件区（bpfApi.kernelEvents 实时数据）。现有 CRUD 页面
       保留，本页只做入口层聚合。 -->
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
      <StatCard title="失败待处理" :num="summary.failed" tips="失败 / 部分成功 / 超时 / 结果未知（待对账）" alert clickable @click="applyStatus('failed')" />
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
          <t-space size="8px">
            <t-select
              v-model="eventSeverity"
              size="small"
              style="width: 104px"
              :options="EVENT_SEVERITY_OPTIONS"
              @change="loadKernelEvents()"
            />
            <t-select
              v-model="eventKind"
              size="small"
              style="width: 168px"
              :options="EVENT_KIND_OPTIONS"
              filterable
              @change="loadKernelEvents()"
            />
            <t-select
              v-model="eventWindow"
              size="small"
              style="width: 118px"
              :options="EVENT_WINDOW_OPTIONS"
              @change="loadKernelEvents()"
            />
            <t-tooltip content="立即刷新内核事件">
              <t-button size="small" variant="outline" :loading="kernelLoading" @click="loadKernelEvents()">
                <template #icon><t-icon name="refresh" /></template>
              </t-button>
            </t-tooltip>
          </t-space>
        </div>
        <t-alert
          v-if="kernelQualityNotice"
          theme="warning"
          class="workbench-event-alert"
          :message="kernelQualityNotice"
        />
        <!-- 内核事件（issue #6）：bpfApi.kernelEvents 实时数据，observed_at（发生）与
             ingested_at（入库）分列展示；stale / unsupported 质量必须如实标注。 -->
        <t-table
          row-key="id"
          size="small"
          :data="kernelEvents"
          :columns="eventColumns"
          hover
          :loading="kernelLoading"
          :row-class-name="eventRowClass"
          @row-click="onEventClick"
        >
          <template #kind="{ row }">
            <span :title="row.kind">{{ kernelKindLabel(row.kind) }}</span>
          </template>
          <template #severity="{ row }">
            <t-tag :theme="severityTagTheme(row.severity)" variant="light">
              {{ KERNEL_SEVERITY_LABEL[row.severity] || row.severity }}
            </t-tag>
          </template>
          <template #observed_at="{ row }">{{ formatTime(row.observed_at) }}</template>
          <template #ingested_at="{ row }">{{ formatTime(row.ingested_at) }}</template>
          <template #quality="{ row }">
            <t-tooltip :content="KERNEL_QUALITY_HINT[row.quality] || ''" :disabled="!KERNEL_QUALITY_HINT[row.quality]">
              <t-tag :theme="qualityTagTheme(row.quality)" variant="light">
                {{ KERNEL_QUALITY_LABEL[row.quality] || row.quality }}
              </t-tag>
            </t-tooltip>
          </template>
          <template #empty>
            <div class="workbench-event-empty">
              <template v-if="kernelError">内核事件加载失败，请稍后重试或检查节点 bpf-sensor 状态。</template>
              <template v-else>
                窗口内暂无内核事件上报。无事件不代表无异常——仅表示该时段没有事件进入摄取链路。
              </template>
            </div>
          </template>
        </t-table>
      </section>
    </div>

    <KernelEventDrawer v-model:visible="eventDrawerVisible" :event="currentEvent" :project-id="projectId" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  auditApi,
  bpfApi,
  commandApi,
  opsApi,
  repositoryApi,
  repositoryExtraApi,
  type AuditLog,
  type BPFKernelEvent,
} from '@/manage/api';
import { formatDuration, formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import { usePublishSelection } from '@/manage/pageContext';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import StatCard from '@/manage/components/StatCard.vue';
import KernelEventDrawer from '@/pages/manage/components/KernelEventDrawer.vue';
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
  KERNEL_KIND_CATALOG,
  KERNEL_QUALITY_HINT,
  KERNEL_QUALITY_LABEL,
  KERNEL_SEVERITY_LABEL,
  kernelKindLabel,
  qualityTagTheme,
  severityTagTheme,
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
  if (value === 'failed' || value === 'timeout' || value === 'canceled' || value === 'denied') return 'danger';
  if (value === 'partial_success' || value === 'unknown') return 'warning';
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

// ==================== 内核事件（issue #6：bpfApi.kernelEvents 实时数据） ====================

const kernelEvents = ref<BPFKernelEvent[]>([]);
const kernelLoading = ref(false);
// 请求失败标记：空表格据此区分「没有数据」和「加载失败」。
const kernelError = ref(false);
const eventSeverity = ref('all');
const eventKind = ref('all');
const eventWindow = ref<'1h' | '24h' | '3d' | '7d'>('24h');
const eventDrawerVisible = ref(false);
const currentEvent = ref<BPFKernelEvent | null>(null);

const EVENT_SEVERITY_OPTIONS = [
  { value: 'all', label: '全部级别' },
  { value: 'critical', label: '严重' },
  { value: 'warning', label: '警告' },
  { value: 'info', label: '提示' },
];
const EVENT_KIND_OPTIONS = [
  { value: 'all', label: '全部类型' },
  ...KERNEL_KIND_CATALOG.map((item) => ({ value: item.kind, label: item.label })),
];
const EVENT_WINDOW_OPTIONS = [
  { value: '1h', label: '近 1 小时' },
  { value: '24h', label: '近 24 小时' },
  { value: '3d', label: '近 3 天' },
  { value: '7d', label: '近 7 天' },
];
const EVENT_WINDOW_SECONDS: Record<string, number> = {
  '1h': 3600,
  '24h': 86400,
  '3d': 3 * 86400,
  '7d': 7 * 86400,
};

const eventColumns = [
  { colKey: 'kind', title: '类型', width: 130 },
  { colKey: 'severity', title: '级别', width: 70 },
  { colKey: 'agent_id', title: '节点', width: 60 },
  { colKey: 'resource_id', title: '资源', ellipsis: true },
  { colKey: 'observed_at', title: '发生时间', width: 155 },
  { colKey: 'ingested_at', title: '入库时间', width: 155 },
  { colKey: 'quality', title: '质量', width: 90 },
];

// 内核事件行可点击打开详情抽屉。
function eventRowClass(): string {
  return 'workbench-event-row';
}
function onEventClick({ row }: { row: BPFKernelEvent }) {
  currentEvent.value = row;
  eventDrawerVisible.value = true;
}

// 质量降级提示：stale / unsupported / error 不当 0 值，明确告诉用户数据可信度。
const kernelQualityNotice = computed(() => {
  const counts = { stale: 0, unsupported: 0, error: 0 };
  kernelEvents.value.forEach((event) => {
    if (event.quality in counts) counts[event.quality as keyof typeof counts] += 1;
  });
  const parts: string[] = [];
  if (counts.stale) parts.push(`${counts.stale} 条过期补发（节点断链期间的数据，仅供参考）`);
  if (counts.unsupported) parts.push(`${counts.unsupported} 条不支持样本（节点内核未启用该探针）`);
  if (counts.error) parts.push(`${counts.error} 条采集异常`);
  return parts.length ? `本窗口包含${parts.join('、')}，不代表指标为 0。` : '';
});

async function loadKernelEvents(silent = false) {
  if (!projectId.value) return;
  if (!silent) kernelLoading.value = true;
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - (EVENT_WINDOW_SECONDS[eventWindow.value] || 86400);
    const data = await bpfApi.kernelEvents(projectId.value, {
      severity: eventSeverity.value === 'all' ? undefined : eventSeverity.value,
      kind: eventKind.value === 'all' ? undefined : eventKind.value,
      from,
      to,
      limit: 100,
    });
    kernelEvents.value = data.list || [];
    kernelError.value = false;
  } catch (error: any) {
    kernelError.value = true;
    kernelEvents.value = [];
    // 静默轮询失败只标记状态，不重复弹错（由空表格文案提示）。
    if (!silent) notifyError(error, '加载内核事件失败');
  } finally {
    if (!silent) kernelLoading.value = false;
  }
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
  loadKernelEvents();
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

// ==================== 生命周期 ====================

let refreshTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  try {
    await bindScope();
    await Promise.all([load(false), loadAudit(), loadKernelEvents()]);
    // 任务领取/执行由 agent 异步完成，与运维任务页一致的 15s 静默刷新。
    refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        load(true);
        loadAudit();
        // 内核事件与页面同一节奏静默轮询，不打断筛选与抽屉。
        loadKernelEvents(true);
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

.workbench-event-empty {
  padding: 18px 12px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 1.8;
  text-align: center;
}

// 内核事件行可点击打开详情抽屉。
:deep(.workbench-event-row) {
  cursor: pointer;
}

.workbench-row--selected {
  background: var(--td-brand-color-1);
}

:deep(.workbench-row--selected) td {
  background: var(--td-brand-color-1);
}
</style>
