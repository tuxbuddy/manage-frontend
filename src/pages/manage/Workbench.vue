<template>
  <!-- 任务与事件工作台（issue #6）：把运维任务 / 仓库任务 / 命令执行记录拉平成
       一张统一任务表（状态/资源/时间检索 + 失败重试 + 在途取消），下方给出
       操作记录流与内核事件区（bpfApi.kernelEvents 实时数据）。现有 CRUD 页面
       保留，本页只做入口层聚合。 -->
  <div class="page-container">
    <tool-box class="workbench-toolbar">
      <template #left>
        <span class="ops-title">任务与事件工作台</span>
        <span v-if="projectName" class="workbench-subtitle">当前部门：{{ projectName }}</span>
      </template>
      <template #right>
        <span class="workbench-refresh-hint">每 15 秒自动刷新</span>
        <el-button plain :loading="loading" @click="reload()">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
      </template>
    </tool-box>

    <div class="department-overview">
      <stat-card title="触发中告警" :num="firing ?? '—'" :alert="!!firing" clickable
        tips="进入告警中心" @click="router.push({ path: '/manage/alerts', query: { project_id: projectId, state: 'firing' } })" />
      <stat-card title="离线主机" :num="offline ?? '—'" :alert="!!offline" clickable
        tips="查看离线主机" @click="router.push({ path: '/manage/instances', query: { project_id: projectId, status: 'offline' } })" />
      <stat-card title="主机总数" :num="machines ?? '—'" clickable tips="查看部门主机" @click="goPage('/manage/instances')" />
    </div>

    <!-- agent 版本漂移提示（issue #13 判据 4）：低版本不领取命令任务，是「失败待处理」的隐性来源 -->
    <el-alert v-if="agentSummary.lagging > 0" type="warning" class="workbench-agent-alert">
      <template #title>
        {{ agentSummary.lagging }} 台节点 agent 版本落后（推荐 {{ agentSummary.recommended || '机群最高' }}）
        <template v-if="agentSummary.lowCommand">
          ，其中 {{ agentSummary.lowCommand }} 台低于命令通道下限（不领取命令任务，下发必超时）
        </template>
        ——失败待处理里的等待超时记录可能源于此。
      </template>
      <template #default>
        <el-link underline="never" type="primary" @click="goPage('/manage/agents')">查看版本漂移</el-link>
      </template>
    </el-alert>

    <el-alert v-if="failedSources.length" type="warning" :closable="false"
      :title="failedSources.join('、') + '加载失败，任务统计暂不可用。'">
      仅展示本次加载成功的任务。
      <span v-if="lastCompleteAt">上次完整刷新于 {{ formatTime(lastCompleteAt) }}。</span>
      <el-link underline="never" type="primary" @click="reload">重新加载</el-link>
    </el-alert>
    <!-- 统计卡：点击即按状态过滤统一任务表 -->
    <div class="workbench-stats">
      <stat-card title="进行中（含等待执行）" :num="complete ? summary.running : '—'" tips="已加载且仍在等待或执行的任务" clickable @click="applyStatus('running')" />
      <stat-card title="失败待处理" :num="complete ? summary.failed : '—'" tips="失败、超时或结果未知的任务" :alert="summary.failed > 0" clickable @click="applyStatus('failed')" />
      <stat-card title="已完成" :num="complete ? summary.success : '—'" tips="当前加载窗口内的终态成功数" clickable @click="applyStatus('success')" />
      <stat-card title="任务总数" :num="complete ? rows.length : '—'" tips="本页聚合的记录条数（命令记录含在内）" />
    </div>

    <search-box show-reset @query="applyFilters" @reset="resetFilters">
      <el-form-item label="状态">
        <el-select v-model="status" style="width: 150px" :options="STATUS_OPTIONS"/>
      </el-form-item>
      <el-form-item label="来源">
        <el-select v-model="source" style="width: 150px">
          <el-option value="all" label="全部来源"/>
          <el-option value="ops" label="运维任务"/>
          <el-option value="repository" label="仓库任务"/>
          <el-option value="command" label="命令执行"/>
        </el-select>
      </el-form-item>
      <el-form-item label="时间">
        <el-select v-model="timeWindow" style="width: 150px">
          <el-option value="all" label="全部时间"/>
          <el-option value="24h" label="近 24 小时"/>
          <el-option value="3d" label="近 3 天"/>
          <el-option value="7d" label="近 7 天"/>
        </el-select>
      </el-form-item>
      <el-form-item label="关键字">
        <el-input v-model="keyword" clearable placeholder="任务 / 资源 / 创建人" @enter="applyFilters"/>
      </el-form-item>
    </search-box>

    <!-- 失败待处理筛选态（issue #12 判据 3）：点统计卡进来后解释这些失败从哪来、怎么消 -->
    <el-alert v-if="status === 'failed' && complete" type="warning" class="workbench-failed-alert">
      <template #title>
        <template v-if="filteredRows.length">
          当前列表有 {{ filteredRows.length }} 条失败待处理记录（{{ failedBreakdownText }}）。
        </template>
        <template v-else>当前筛选下没有失败待处理记录。</template>
        可重试已确认失败的任务，或忽略已删除节点的记录。结果未知的任务需先核实，清理时会保留。
      </template>
      <template #default>
        <el-space :size="16">
          <el-link underline="never" type="danger" @click="cleanupDomain('command')">清理命令执行记录</el-link>
          <el-link underline="never" type="danger" @click="cleanupDomain('ops')">清理运维任务</el-link>
          <el-link underline="never" type="primary" @click="goPage('/manage/commands')">前往命令页</el-link>
        </el-space>
      </template>
    </el-alert>

    <!-- 批量收口工具条（issue #12 判据 1）：多选跨页保留，逐条调各域接口 + 聚合报告 -->
    <div class="workbench-bulk">
      <el-space wrap :size="8">
        <el-button
          size="small"
          type="primary"
          :disabled="selectedRows.length === 0 || retryableCount === 0"
          :loading="bulkRunning === 'retry'"
          @click="bulkRetry">
          批量重试{{ selectedRows.length ? `（${retryableCount}/${selectedRows.length}）` : '' }}
        </el-button>
        <el-button
          size="small"
          plain
          type="danger"
          :disabled="selectedRows.length === 0 || cancellableCount === 0"
          :loading="bulkRunning === 'cancel'"
          @click="bulkCancel">
          批量取消{{ selectedRows.length ? `（${cancellableCount}/${selectedRows.length}）` : '' }}
        </el-button>
        <el-button size="small" plain :disabled="selectedRows.length === 0" @click="bulkIgnore">
          忽略（本地隐藏）
        </el-button>
        <el-link underline="never" v-if="selectedRows.length" @click="selectedKeys = []">清空选择</el-link>
        <el-link underline="never" v-if="ignoredCount" type="warning" @click="restoreIgnored">
          已忽略 {{ ignoredCount }} 条，恢复
        </el-link>
        <el-dropdown trigger="click" @command="onCleanupMenu">
          <el-button size="small" plain type="danger">
            清理历史
            <MIcon name="chevron-down" style="margin-left: 4px" />
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="command">清理命令执行记录（失败类终态）</el-dropdown-item>
              <el-dropdown-item command="ops">清理运维任务（失败类终态）</el-dropdown-item>
              <el-dropdown-item disabled command="repository">仓库任务暂无清理接口（用「忽略」）</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </el-space>
      <span v-if="selectedRows.length" class="workbench-bulk__hint">已选 {{ selectedRows.length }} 条（跨页保留）</span>
    </div>

    <MTable
      row-key="key"
      hover
      stripe
      :data="pagedRows"
      :columns="taskColumns"
      :loading="loading"
      :row-class-name="rowClass"
      reserve-selection
      :selected-row-keys="selectedKeys"
      @select-change="onSelectChange"
      @row-click="onRowClick">
      <template #source="{ row }">
        <el-tag effect="light" :type="sourceTheme(row.source)">{{ sourceLabel(row.source) }}</el-tag>
      </template>
      <template #status="{ row }">
        <el-tag :type="statusTheme(row.status)" light>{{ row.statusText }}</el-tag>
      </template>
      <template #reason="{ row }">
        <!-- 节点已删除的行（issue #12 判据 4）：红标 + 行底色区分，完整原因放 title -->
        <el-tag v-if="row.nodeDeleted" type="danger" effect="light" :title="row.reason">节点已删除</el-tag>
        <span v-else-if="row.reason" :title="row.reason" class="workbench-reason">{{ row.reason }}</span>
        <span v-else>-</span>
      </template>
      <template #created="{ row }">{{ formatTime(row.createdAt) }}</template>
      <template #duration="{ row }">{{ durationText(row) }}</template>
      <template #op="{ row }">
        <el-space :size="8" separator="|">
          <el-link underline="never" v-if="row.canRetry" type="primary" @click.stop="retry(row)">
            {{ row.source === 'command' ? '重跑' : '重试' }}
          </el-link>
          <el-link underline="never" v-if="row.canCancel" type="danger" @click.stop="cancel(row)">取消</el-link>
          <el-link underline="never" type="primary" @click.stop="goSource(row)">前往处理</el-link>
        </el-space>
      </template>
      <template #empty>
        <div class="workbench-empty">
          <template v-if="failedSources.length">任务数据不完整，请重新加载。</template>
          <template v-else-if="hasActiveFilter">
            当前筛选条件下没有任务。
            <el-link underline="never" type="primary" @click="resetFilters">清除筛选</el-link>

          </template>
          <template v-else>暂无任务记录。</template>
        </div>
      </template>
    </MTable>
    <el-pagination
      v-if="filteredRows.length > 20"
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="filteredRows.length"
      layout="total, sizes, prev, pager, next"
      :page-sizes="[20, 50, 100]"
      style="margin-top: 12px; justify-content: flex-end"/>
    <p class="manage-tip workbench-load-tip">
      统一任务表聚合当前部门的运维任务（最近 50 条）、仓库任务（统一任务接口，最近 200 条）与命令执行记录（最近 50 条），
      按「待处理 → 正在执行 → 已完成」组织；完整列表仍在各域页面。
      失败 / 超时的历史记录可在本页多选后批量重试、忽略，或用「清理历史」按域归档（命令页 → 清理历史同款能力）。
    </p>

    <!-- 操作记录 + 内核事件：宽屏并排，窄屏纵向 -->
    <div class="workbench-lower">
      <section v-if="canReadAudit && !auditDenied" class="workbench-panel">
        <div class="workbench-panel__header">
          <span class="workbench-panel__title">最近操作记录</span>
          <el-link underline="never" type="primary" @click="goPage('/manage/audit')">查看全部</el-link>
        </div>
        <MTable row-key="id" size="small" :data="auditRows" :columns="auditColumns" hover>
          <template #created="{ row }">{{ formatTime(row.created_at) }}</template>
          <template #audit_status="{ row }">
            <el-tag :type="row.status >= 400 ? 'danger' : 'success'" effect="light">{{ row.status }}</el-tag>
          </template>
        </MTable>
      </section>

      <section class="workbench-panel">
        <div class="workbench-panel__header">
          <span class="workbench-panel__title">内核事件</span>
          <el-space :size="8" wrap>
            <el-select
              v-model="eventSeverity"
              size="small"
              style="width: 104px"
              :options="EVENT_SEVERITY_OPTIONS"
              @change="loadKernelEvents()"/>
            <el-select
              v-model="eventKind"
              size="small"
              style="width: 168px"
              :options="EVENT_KIND_OPTIONS"
              filterable
              @change="loadKernelEvents()"/>
            <el-select
              v-model="eventWindow"
              size="small"
              style="width: 118px"
              :options="EVENT_WINDOW_OPTIONS"
              @change="loadKernelEvents()"/>
            <el-tooltip content="立即刷新内核事件">
              <el-button size="small" plain :loading="kernelLoading" @click="loadKernelEvents()">
                <template #icon><MIcon name="refresh"/></template>
              </el-button>
            </el-tooltip>
          </el-space>
        </div>
        <el-alert
          v-if="kernelQualityNotice"
          type="warning"
          class="workbench-event-alert"
          :title="kernelQualityNotice"/>
        <!-- 内核事件（issue #6）：bpfApi.kernelEvents 实时数据，observed_at（发生）与
             ingested_at（入库）分列展示；stale / unsupported 质量必须如实标注。 -->
        <MTable
          row-key="id"
          size="small"
          :data="kernelEvents"
          :columns="eventColumns"
          hover
          :loading="kernelLoading"
          :row-class-name="eventRowClass"
          @row-click="onEventClick">
          <template #kind="{ row }">
            <span :title="row.kind">{{ kernelKindLabel(row.kind) }}</span>
          </template>
          <template #severity="{ row }">
            <el-tag :type="severityTagTheme(row.severity)" effect="light">
              {{ KERNEL_SEVERITY_LABEL[row.severity] || row.severity }}
            </el-tag>
          </template>
          <template #observed_at="{ row }">{{ formatTime(row.observed_at) }}</template>
          <template #ingested_at="{ row }">{{ formatTime(row.ingested_at) }}</template>
          <template #quality="{ row }">
            <el-tooltip :content="KERNEL_QUALITY_HINT[row.quality] || ''" :disabled="!KERNEL_QUALITY_HINT[row.quality]">
              <el-tag :type="qualityTagTheme(row.quality)" effect="light">
                {{ KERNEL_QUALITY_LABEL[row.quality] || row.quality }}
              </el-tag>
            </el-tooltip>
          </template>
          <template #empty>
            <div class="workbench-event-empty">
              <template v-if="kernelError">内核事件加载失败，请稍后重试或检查节点 bpf-sensor 状态。</template>
              <template v-else>
                窗口内暂无内核事件上报。无事件不代表无异常——仅表示该时段没有事件进入摄取链路。
              </template>
            </div>
          </template>
        </MTable>
      </section>
    </div>

    <kernel-event-drawer v-model:visible="eventDrawerVisible" :event="currentEvent" :project-id="projectId" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  alertApi,
  instanceApi,
  auditApi,
  bpfApi,
  commandApi,
  manageApi,
  manageSession,
  opsApi,
  repositoryExtraApi,
  taskApi,
  type Agent,
  type AuditLog,
  type BPFKernelEvent,
} from '@/manage/api';
import { formatDuration, formatTime } from '@/manage/format';
import { useHistoryCleanup, type CleanupDomain } from '@/manage/useHistoryCleanup';
import { useProjectScope } from '@/manage/projectScope';
import { usePublishSelection } from '@/manage/pageContext';
import { usePolling } from '@/manage/usePolling';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import StatCard from '@/manage/components/StatCard.vue';
import KernelEventDrawer from '@/pages/manage/components/KernelEventDrawer.vue';
import {
  filterWorkbenchTasks,
  fromCommandAction,
  fromOpsTask,
  sourceLabel,
  summarizeWorkbenchTasks,
  WORKBENCH_STATUS_OPTIONS as STATUS_OPTIONS,
  type WorkbenchStatusFilter,
  type WorkbenchTaskRow,
} from '@/pages/manage/utils/workbench-tasks';
import { fromUnifiedRepositoryTask } from '@/pages/manage/utils/unified-task-rows';
import {
  KERNEL_KIND_CATALOG,
  KERNEL_QUALITY_HINT,
  KERNEL_QUALITY_LABEL,
  KERNEL_SEVERITY_LABEL,
  kernelKindLabel,
  qualityTagTheme,
  severityTagTheme,
} from '@/pages/manage/utils/kernel-events';
import {
  bulkErrorText,
  bulkResultText,
  partitionBulkRows,
  summarizeBulkResults,
  type BulkAction,
  type BulkResultItem,
} from '@/pages/manage/utils/workbench-bulk';
import {
  emptyAgentVersionSummary,
  fetchAllAgents,
  manifestLatestVersion,
  summarizeAgentVersions,
  type AgentVersionSummary,
} from '@/pages/manage/utils/agent-version';

defineOptions({ name: 'ManageWorkbench' });

const router = useRouter();
const { projectId, projectName, bindScope } = useProjectScope();

// ==================== 统一任务视图 ====================

const selected = ref<WorkbenchTaskRow | null>(null);
const selectedKeys = ref<Array<string | number>>([]);
const rows = ref<WorkbenchTaskRow[]>([]);
const loading = ref(false);
const failedSources = ref<string[]>([]);
const lastCompleteAt = ref(0);
const complete = computed(() => lastCompleteAt.value > 0 && !failedSources.value.length);
let taskRevision = 0;
const status = ref<WorkbenchStatusFilter>('all');
const source = ref<'all' | WorkbenchTaskRow['source']>('all');
const timeWindow = ref<'all' | '24h' | '3d' | '7d'>('all');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);

// 本地忽略集（issue #12 判据 1）：不调接口、只在本页隐藏；刷新页面后恢复，
// 统计卡与筛选都基于未忽略的行，「忽略」后数字要真的降下来。
const ignoredKeys = ref<Set<string>>(new Set());
const ignoredCount = computed(() => ignoredKeys.value.size);
const visibleRows = computed(() =>
  rows.value.filter((row) => !ignoredKeys.value.has(row.key)),
);

const summary = computed(() => summarizeWorkbenchTasks(visibleRows.value));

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
  const list = filterWorkbenchTasks(visibleRows.value, {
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
  return 'info';
}

function sourceTheme(value: WorkbenchTaskRow['source']) {
  if (value === 'ops') return 'primary';
  if (value === 'repository') return 'warning';
  return 'info';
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

const hasActiveFilter = computed(
  () => status.value !== 'all' || source.value !== 'all' || timeWindow.value !== 'all' || !!keyword.value.trim(),
);

// 失败筛选态的来源构成（issue #12 判据 3）：回答「这几十条从哪来」。
const failedBreakdownText = computed(() => {
  const counts: Record<WorkbenchTaskRow['source'], number> = { ops: 0, repository: 0, command: 0 };
  filteredRows.value.forEach((row) => {
    counts[row.source] += 1;
  });
  const parts: string[] = [];
  if (counts.ops) parts.push(`运维任务 ${counts.ops} 条`);
  if (counts.repository) parts.push(`仓库任务 ${counts.repository} 条`);
  if (counts.command) parts.push(`命令执行 ${counts.command} 条`);
  return parts.join('、');
});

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
function onEventClick(row: BPFKernelEvent) {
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

let kernelRevision = 0;
async function loadKernelEvents(silent = false) {
  const pid = projectId.value;
  if (!pid) return;
  kernelRevision += 1;
  const revision = kernelRevision;
  const current = () => revision === kernelRevision && pid === projectId.value;
  if (!silent) kernelLoading.value = true;
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - (EVENT_WINDOW_SECONDS[eventWindow.value] || 86400);
    const data = await bpfApi.kernelEvents(pid, {
      severity: eventSeverity.value === 'all' ? undefined : eventSeverity.value,
      kind: eventKind.value === 'all' ? undefined : eventKind.value,
      from,
      to,
      limit: 100,
    });
    if (!current()) return;
    kernelEvents.value = data.list || [];
    kernelError.value = false;
  } catch (error: any) {
    if (!current()) return;
    kernelError.value = true;
    kernelEvents.value = [];
    // 静默轮询失败只标记状态，不重复弹错（由空表格文案提示）。
    if (!silent) notifyError(error, '加载内核事件失败');
  } finally {
    if (current()) kernelLoading.value = false;
  }
}

// ==================== agent 版本漂移提示（issue #13 判据 4） ====================

const agentSummary = ref<AgentVersionSummary>(emptyAgentVersionSummary());
let lastDriftLoad = 0;

/**
 * 拉整机群版本分布 + 升级清单推荐版本。60s 节流（15s 轮询只在节流窗口
 * 外真正发请求）；失败静默——提示条是辅助信息，不能打断任务表。
 */
async function loadAgentDrift(force = false) {
  const now = Date.now();
  if (!force && now - lastDriftLoad < 60000) return;
  lastDriftLoad = now;
  try {
    const [{ agents }, release] = await Promise.all([
      fetchAllAgents<Agent>((pageNo, pageSizeNo) =>
        manageApi.listAgents({ page: pageNo, page_size: pageSizeNo }),
      ),
      manageApi.releaseStatus().catch(() => null),
    ]);
    agentSummary.value = summarizeAgentVersions(
      agents,
      release ? manifestLatestVersion(release.manifest) : '',
    );
  } catch {
    // 静默：保持上一次的摘要（或空摘要，提示条不显示）。
  }
}

// ==================== 数据加载（轮询复用同一入口） ====================

// 仓库任务走统一任务接口（issue #21）：GET /api/v1/tasks?project_id=&domain=repository
// 一次请求覆盖全部仓库，替换旧的「列仓库 + 逐仓库 listTasks」N+1（5+R 个请求）。
async function load(silent = false) {
  const pid = projectId.value;
  if (!pid) return;
  taskRevision += 1;
  const revision = taskRevision;
  if (!silent) loading.value = true;
  nowSec.value = Math.floor(Date.now() / 1000);
  try {
    const results = await Promise.allSettled([
      opsApi.list(pid, { page: 1, page_size: 50 }).then((data) => (data.list || []).map(fromOpsTask)),
      taskApi.list({ project_id: pid, domain: 'repository', limit: 200 })
        .then((data) => (data.list || []).map(fromUnifiedRepositoryTask)),
      commandApi.listActions(pid, { page: 1, page_size: 50 }).then((data) => (data.list || []).map(fromCommandAction)),
    ]);
    if (revision !== taskRevision || projectId.value !== pid) return;
    const labels = ['运维任务', '仓库任务', '命令执行记录'];
    failedSources.value = results.flatMap((result, i) => result.status === 'rejected' ? [labels[i]] : []);
    if (!failedSources.value.length) lastCompleteAt.value = Math.floor(Date.now() / 1000);
    // 只允许操作最新结果里的记录。部分加载失败时显示来源，不把缺失的数据算成 0。
    rows.value = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    const available = new Map(visibleRows.value.map((row) => [row.key, row]));
    selectedKeys.value = selectedKeys.value.filter((key) => available.has(String(key)));
    if (selected.value) selected.value = available.get(selected.value.key) ?? null;
    loadAgentDrift(false);
  } finally {
    if (revision === taskRevision) loading.value = false;
  }
}

const firing = ref<number>();
const offline = ref<number>();
const machines = ref<number>();
let summaryRevision = 0;
async function loadDepartment() {
  const pid = projectId.value;
  if (!pid) return;
  summaryRevision += 1;
  const revision = summaryRevision;
  const [alerts, overview] = await Promise.allSettled([
    alertApi.listAlerts(pid, { state: 'firing', page: 1, page_size: 1 }),
    instanceApi.overview(pid),
  ]);
  if (revision !== summaryRevision || projectId.value !== pid) return;
  firing.value = alerts.status === 'fulfilled' ? alerts.value.total : undefined;
  machines.value = overview.status === 'fulfilled' ? overview.value.machine_count : undefined;
  offline.value = overview.status === 'fulfilled' ? overview.value.offline_count ?? overview.value.status_count?.offline ?? 0 : undefined;
}

function reload() {
  loadDepartment();
  page.value = 1;
  load(false);
  loadKernelEvents();
  loadAgentDrift(true);
}

// ==================== 重试 / 取消 / 批量收口（issue #12） / 跳转 ====================

/**
 * 单行动作的真正调用（单行与批量共用）：按来源分发到对应域接口。
 * 命令执行的「重跑」按原记录还原 command_id / agent_id / params 走 commandApi.run
 * （服务端没有命令级 retry 接口，重跑=重新下发一条）。
 */
async function performRowAction(row: WorkbenchTaskRow, action: BulkAction): Promise<void> {
  if (action === 'retry') {
    if (!row.canRetry || row.status === 'unknown') throw new Error('当前记录不可重试，请先核实执行结果');
    if (row.source === 'ops') {
      await opsApi.retry(row.id);
      return;
    }
    if (row.source === 'repository' && row.repositoryId) {
      await repositoryExtraApi.retryTask(row.repositoryId, row.id);
      return;
    }
    if (row.source === 'command') {
      if (!row.commandId || !row.agentId) throw new Error('缺少原命令或目标节点，无法重跑');
      await commandApi.run(projectId.value, row.commandId, {
        agent_ids: [row.agentId],
        params: row.params || {},
      });
      return;
    }
    throw new Error('该来源没有重试接口');
  }
  if (row.source === 'ops') {
    await opsApi.cancel(row.id);
    return;
  }
  if (row.source === 'repository' && row.repositoryId) {
    await repositoryExtraApi.cancelTask(row.repositoryId, row.id);
    return;
  }
  // 命令记录没有取消接口（pending 由 PendingTTL 自动收敛）。
  throw new Error('该来源没有取消接口');
}

async function retryOne(row: WorkbenchTaskRow) {
  try {
    await performRowAction(row, 'retry');
    if (row.source === 'command') MessagePlugin.success('重跑已下发（按原参数）');
    else if (row.source === 'repository') MessagePlugin.success(`重试任务已创建：${row.id}`);
    else MessagePlugin.success('已重试');
    await load(true);
  } catch (error: any) {
    notifyError(error, '重试失败');
  }
}

function retry(row: WorkbenchTaskRow) {
  if (!row.canRetry) return;
  if (row.source !== 'command') return retryOne(row);
  DialogPlugin.confirm({
    header: '确认重跑命令',
    body: `将在「${projectName.value}」的 ${row.target || `节点 #${row.agentId}`} 上按原参数再次执行「${row.title}」。`,
    confirmBtn: '重跑',
    theme: 'danger',
    onConfirm: () => {
      const latest = visibleRows.value.find((item) => item.key === row.key);
      if (latest?.canRetry && latest.agentId === row.agentId && latest.commandId === row.commandId) return retryOne(latest);
      MessagePlugin.warning('任务状态或部门已变化，请重新核实');
    },
  });
}

async function cancel(row: WorkbenchTaskRow) {
  try {
    await performRowAction(row, 'cancel');
    if (row.source === 'repository') MessagePlugin.success('取消请求已提交，等待安全停止');
    else MessagePlugin.success('已取消');
    await load(true);
  } catch (error: any) {
    notifyError(error, '取消失败');
  }
}

// ---------- 多选（勾选跨页保留；行点击仍只切换 Copilot 上下文） ----------

const bulkRunning = ref<BulkAction | ''>('');

const selectedRows = computed(() => {
  const keys = new Set(selectedKeys.value.map(String));
  return visibleRows.value.filter((row) => keys.has(row.key));
});
const retryableCount = computed(() => selectedRows.value.filter((row) => row.canRetry).length);
const cancellableCount = computed(() => selectedRows.value.filter((row) => row.canCancel).length);

function onSelectChange(keys: Array<string | number>) {
  selectedKeys.value = keys;
}

function formatSkipped(skipped: Record<string, number>): string {
  const parts = Object.entries(skipped).map(([reason, count]) => `${reason} ${count} 条`);
  return parts.length ? `；跳过 ${parts.join('、')}` : '';
}

// 逐条调接口 + 聚合报告（服务端没有批量接口，客户端循环是本域既定形态）。
async function runBulk(action: BulkAction, eligible: WorkbenchTaskRow[]) {
  // 确认框停留期间可能已轮询或切换部门，禁止按旧记录重放。
  const latest = partitionBulkRows(visibleRows.value, eligible.map((row) => row.key), action);
  if (latest.eligible.length !== eligible.length) {
    MessagePlugin.warning('任务状态或部门已变化，请重新选择');
    return;
  }
  const label = action === 'retry' ? '批量重试' : '批量取消';
  bulkRunning.value = action;
  try {
    const results = await Promise.all(
      latest.eligible.map(async (row): Promise<BulkResultItem> => {
        try {
          await performRowAction(row, action);
          return { key: row.key, title: row.title, target: row.target, ok: true };
        } catch (error) {
          return { key: row.key, title: row.title, target: row.target, ok: false, error: bulkErrorText(error) };
        }
      }),
    );
    const summary = summarizeBulkResults(results);
    selectedKeys.value = [];
    await load(true);
    if (!summary.failed) {
      MessagePlugin.success(`${label}完成：${summary.succeeded} 条成功`);
    } else {
      DialogPlugin.alert({
        header: `${label}结果（部分失败）`,
        body: bulkResultText(summary, label),
        confirmBtn: '知道了',
        theme: summary.succeeded ? 'warning' : 'danger',
      });
    }
  } finally {
    bulkRunning.value = '';
  }
}

function bulkRetry() {
  const { eligible, skipped } = partitionBulkRows(visibleRows.value, selectedKeys.value, 'retry');
  if (!eligible.length) {
    MessagePlugin.warning('所选记录没有可重试的行（需为失败类终态且目标节点仍在）');
    return;
  }
  const dialog = DialogPlugin.confirm({
    header: '批量重试',
    body:
      `将对 ${eligible.length} 条记录逐条调用各域重试接口${formatSkipped(skipped)}。` +
      '命令执行按原参数重新下发到原目标节点。',
    confirmBtn: '重试',
    onConfirm: async () => {
      dialog.hide();
      await runBulk('retry', eligible);
    },
  });
}

function bulkCancel() {
  const { eligible, skipped } = partitionBulkRows(visibleRows.value, selectedKeys.value, 'cancel');
  if (!eligible.length) {
    MessagePlugin.warning('所选记录没有可取消的行（只有等待执行 / 执行中的任务能取消）');
    return;
  }
  const dialog = DialogPlugin.confirm({
    header: '批量取消',
    body: `将对 ${eligible.length} 条在途记录逐条提交取消${formatSkipped(skipped)}。已开始执行的目标会等待安全停止。`,
    confirmBtn: '取消任务',
    theme: 'danger',
    onConfirm: async () => {
      dialog.hide();
      await runBulk('cancel', eligible);
    },
  });
}

// 忽略 = 本地隐藏（issue #12 判据 1）：不动服务端，统计卡与筛选都按忽略后口径算。
function bulkIgnore() {
  const targets = [...selectedRows.value];
  if (!targets.length) return;
  const next = new Set(ignoredKeys.value);
  targets.forEach((row) => next.add(row.key));
  ignoredKeys.value = next;
  selectedKeys.value = [];
  MessagePlugin.success(`已忽略 ${targets.length} 条（仅本地隐藏，刷新页面后恢复）`);
}

function restoreIgnored() {
  ignoredKeys.value = new Set();
  MessagePlugin.info('已恢复全部忽略记录');
}

// ---------- 按域清理历史（dry-run 看命中 → 确认真删，与命令页/运维页同款流程） ----------

const cleanup = useHistoryCleanup(projectId, projectName, () => load(true));
const cleanupDomain = (domain: CleanupDomain) => cleanup(domain, 'failed');

function onCleanupMenu(value?: string | number) {
  const action = String(value ?? '');
  if (action === 'command' || action === 'ops') cleanupDomain(action);
}

function goPage(path: string) {
  const pid = projectId.value;
  router.push(pid ? { path, query: { project_id: String(pid) } } : path);
}

// 各域页面继续承载完整列表与详情；工作台只负责把人送到正确的地方。
function goSource(row: WorkbenchTaskRow) {
  const pid = projectId.value;
  const query: Record<string, string> = pid ? { project_id: String(pid) } : {};
  if (row.source === 'repository') {
    if (row.repositoryId) query.repository_id = String(row.repositoryId);
    router.push({ path: '/manage/repository-tasks', query });
    return;
  }
  if (row.source === 'command' && row.status === 'unknown') query.status = 'unknown';
  router.push({ path: row.source === 'ops' ? '/manage/operations' : '/manage/commands', query });
}

// ==================== 选中行 → Copilot 上下文（issue #6 上下文联动） ====================

function rowClass({ row }: { row: WorkbenchTaskRow }) {
  const classes: string[] = [];
  if (selected.value?.key === row.key) classes.push('workbench-row--selected');
  // 节点已删除的行整行淡红底（issue #12 判据 4），与红标互相强化。
  if (row.nodeDeleted) classes.push('workbench-row--node-deleted');
  return classes.join(' ');
}
function onRowClick(row: WorkbenchTaskRow, column: { type?: string } | undefined, e?: MouseEvent) {
  // 勾选框点击不切换 Copilot 上下文（那是批量选择，不是“我正在看这条”）。
  const target = e?.target as HTMLElement | null;
  if (column?.type === 'selection' || target?.closest?.('.el-checkbox, .el-link, button')) return;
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
    ...(complete.value
      ? { total: filteredRows.value.length, running: summary.value.running, failed: summary.value.failed }
      : { unavailable: failedSources.value }),
  };
});

// ==================== 操作记录 / 内核事件 ====================

const auditRows = ref<AuditLog[]>([]);
// 普通成员不请求全局审计，避免在每次轮询时产生 403。
const canReadAudit = computed(() => manageSession.user()?.is_super_admin === true);
const auditDenied = ref(false);
const auditColumns = [
  { colKey: 'created', title: '时间', width: 160 },
  { colKey: 'username', title: '用户', width: 100, ellipsis: true },
  { colKey: 'action', title: '动作', width: 150, ellipsis: true },
  { colKey: 'path', title: '资源路径', ellipsis: true },
  { colKey: 'audit_status', title: '结果', width: 80 },
];

async function loadAudit() {
  if (!canReadAudit.value) return;
  try {
    const data = await auditApi.list({ page: 1, page_size: 8 });
    auditRows.value = data.list || [];
    auditDenied.value = false;
  } catch {
    auditDenied.value = true;
  }
}

// ==================== 生命周期 ====================

// 15s 静默刷新统一走 usePolling（issue #21）：in-flight 守卫防请求重叠、
// document.hidden 暂停（隐藏标签页零请求）、恢复可见立即补拉。
const workbenchPoller = usePolling(
  async () => {
    await Promise.all([loadDepartment(), load(true), loadAudit(), loadKernelEvents(true)]);
  },
  { interval: 15000, immediate: false },
);

// ManageLayout 按部门重建页面。切换或销毁时立即废弃选择及等待确认的操作。
function resetScope() {
  taskRevision += 1;
  kernelRevision += 1;
  summaryRevision += 1;
  rows.value = [];
  selectedKeys.value = [];
  selected.value = null;
  ignoredKeys.value = new Set();
  eventDrawerVisible.value = false;
  currentEvent.value = null;
}
watch(projectId, resetScope, { flush: 'sync' });
onScopeDispose(resetScope);

// 过滤或轮询导致页数减少时，不能停留在一个已经不存在的页码。
watch(() => [filteredRows.value.length, pageSize.value], () => {
  page.value = Math.min(page.value, Math.max(1, Math.ceil(filteredRows.value.length / pageSize.value)));
});

onMounted(async () => {
  try {
    await bindScope();
    await Promise.all([loadDepartment(), load(false), loadAudit(), loadKernelEvents()]);
    // 任务领取/执行由 agent 异步完成，与运维任务页一致的 15s 静默刷新。
    workbenchPoller.start();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
.department-overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}
.workbench-subtitle {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.workbench-refresh-hint {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

@media (max-width: 700px) {
  .workbench-toolbar :deep(.manage-tool-box__left) {
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
  }

  .workbench-refresh-hint {
    display: none;
  }
}

.workbench-stats {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(4, 1fr);
  margin-bottom: 12px;

  @media (max-width: 1200px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 480px) {
    grid-template-columns: 1fr;
  }
}

.workbench-load-tip {
  margin-top: 8px;
}

.workbench-failed-alert {
  margin-bottom: 10px;
}

.workbench-agent-alert {
  margin-bottom: 12px;
}

// 批量收口工具条（issue #12）
.workbench-bulk {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 8px;

  &__hint {
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.workbench-empty {
  padding: 18px 12px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  text-align: center;
  line-height: 1.8;

  &__sub {
    margin-top: 4px;
    font-size: 12px;
    color: var(--td-text-color-placeholder);
  }
}

.workbench-lower {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
  margin-top: 16px;

  @media (min-width: 1200px) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  }
}

.workbench-panel {
  min-width: 0;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  padding: 12px 16px 16px;

  &:only-child {
    grid-column: 1 / -1;
  }
}

.workbench-panel__header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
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

// 节点已删除的行淡红底（放在 selected 之前：两者相遇时选中态优先）。
.workbench-row--node-deleted {
  background: var(--td-error-color-1);
}

:deep(.workbench-row--node-deleted) td {
  background: var(--td-error-color-1);
}

.workbench-row--selected {
  background: var(--td-brand-color-1);
}

:deep(.workbench-row--selected) td {
  background: var(--td-brand-color-1);
}
</style>
