<template>
  <!-- 系统健康总览（原整机监控，复刻版 osportrait；epic #17 §十 四层观测导航层 1）：
       吸顶筛选 + KPI 概览条 + 分组图卡 + 右侧锚点导航 + 指标选择弹层 + 30s 自动刷新
       + 指标元数据维护），issue #5 扩展内核观测区（延迟直方图 + 内核事件时间线 +
       按需诊断入口），epic #17 增系统瓶颈分布分区；与全局时间选择器联动。
       同页另有 /manage/monitoring/bottleneck、/manage/monitoring/kernel-timeline
       两个分区直达路由（meta.section 落地滚动）。 -->
  <div class="page-container portrait-page">
    <!-- 吸顶筛选区 -->
    <div class="portrait-filter">
      <div class="portrait-filter__row">
        <t-select v-model="agentId" style="width: 240px" clearable placeholder="全部节点（项目聚合）" @change="onAgentChange">
          <t-option v-for="agent in agents" :key="agent.id" :value="agent.id"
            :label="`${agent.hostname || agent.ip}（${agent.ip}）`" />
        </t-select>
        <t-radio-group v-model="range" variant="default-filled" @change="query">
          <t-radio-button v-for="item in rangeOptions" :key="item.value" :value="item.value">{{ item.label }}</t-radio-button>
        </t-radio-group>
        <!-- 指标多选弹层（复刻 metric-select） -->
        <t-popup v-model:visible="metricPopupVisible" trigger="click" placement="bottom-left" :overlay-style="{ width: '960px' }">
          <template #content>
            <div class="metric-select">
              <div class="metric-select__head">
                <t-checkbox :checked="allChecked" :indeterminate="someChecked" @change="toggleAll">全选</t-checkbox>
                <span class="metric-select__count">选中 {{ metrics.length }} 个</span>
                <t-button v-if="metrics.length" variant="text" theme="primary" @click="metrics = []">取消全选</t-button>
                <t-input v-model="metricKeyword" clearable placeholder="搜索指标（中英文）" style="width: 220px">
                  <template #suffix><t-icon name="search" /></template>
                </t-input>
              </div>
              <div class="metric-select__groups">
                <div v-for="group in metricGroups" :key="group.name" class="metric-select__group">
                  <div class="metric-select__group-name" @click="toggleGroup(group)">
                    {{ group.name }}（{{ group.items.length }}）
                  </div>
                  <div class="metric-select__items">
                    <label v-for="item in group.items" :key="item.name" class="metric-select__item">
                      <input v-model="metrics" type="checkbox" :value="item.name" />
                      <span :title="`${item.name} · ${item.description || ''}`">{{ item.label }}</span>
                    </label>
                  </div>
                </div>
              </div>
              <div class="metric-select__foot">
                <t-space size="10px">
                  <t-button variant="outline" @click="selectWholeMachine">整机指标</t-button>
                  <t-button variant="outline" @click="saveFavorite">保存为收藏</t-button>
                  <t-button v-if="isSuperAdmin" variant="outline" @click="openMeta">指标元数据</t-button>
                  <t-button theme="primary" @click="query">查询</t-button>
                </t-space>
              </div>
            </div>
          </template>
          <t-button variant="outline" style="width: 220px">
            {{ metrics.length ? `已选 ${metrics.length} 项指标` : '选择指标' }}
            <template #suffix><t-icon name="chevron-down" /></template>
          </t-button>
        </t-popup>
        <t-button theme="primary" @click="query">
          <template #icon><t-icon name="search" /></template>
          查询
        </t-button>
        <div class="portrait-filter__right">
          <span>自动刷新</span>
          <t-switch v-model="autoRefresh" @change="onAutoRefreshChange" />
          <span class="portrait-filter__hint">30s</span>
          <t-button variant="outline" size="small" @click="restoreFavorite()">恢复收藏</t-button>
        </div>
      </div>
      <div class="portrait-filter__summary">
        <span v-if="currentAgentLabel" class="portrait-ip">{{ currentAgentLabel }}</span>
        <span>查询范围：最近 {{ rangeLabel }} · {{ metrics.length }} 项指标</span>
        <span v-if="coverage">实际覆盖 {{ formatTime(coverage.from, 'm') }} ~ {{ formatTime(coverage.to, 'm') }}</span>
        <span v-if="coverageShort" class="portrait-filter__warn">
          服务端采样点上限，实际只覆盖最近 {{ coverageShortText }}
        </span>
        <span v-else-if="coverageGap" class="portrait-filter__warn">
          服务端采样点上限，区间内部分时段数据缺失
        </span>
        <span v-if="lastRefreshAt">最近刷新 {{ lastRefreshAt }}</span>
      </div>
    </div>

    <div class="portrait-body">
      <div class="portrait-main">
        <!-- KPI 概览条 -->
        <div v-if="kpiCards.length" class="kpi-grid">
          <div v-for="item in kpiCards" :key="item.metric" class="kpi-card" @click="scrollToMetric(item.metric)">
            <div class="kpi-card__bar" :style="{ background: item.color }" />
            <div class="kpi-card__body">
              <div class="kpi-card__head">
                <span class="kpi-card__label">{{ item.label }}</span>
                <t-tag :theme="item.badgeTheme" size="small" light>{{ item.badge }}</t-tag>
              </div>
              <div class="kpi-card__num">
              {{ item.latest_display }}<span v-if="item.unit" class="kpi-card__unit">{{ item.unit }}</span>
            </div>
            <div v-if="item.hot" class="kpi-card__hot">
              最高 {{ item.hot.display }} · {{ item.hot.host }}
            </div>
              <svg class="kpi-card__spark" viewBox="0 0 88 36" preserveAspectRatio="none">
                <polyline :points="item.spark" fill="none" :stroke="item.color" stroke-width="1.5" />
              </svg>
            </div>
          </div>
        </div>

        <t-loading :loading="loading">
          <t-empty v-if="!loading && series.length === 0" title="该指标在当前周期暂无上报数据（节点需开启 control_plane.enable_metrics）" />
          <template v-else>
            <!-- 分组图卡 -->
            <div v-for="group in groupedSeries" :key="group.name" class="chart-group" :id="`group-${group.id}`">
              <div class="chart-group__title">{{ group.name }}<span>（{{ group.items.length }}）</span></div>
              <div class="chart-grid">
                <MetricChart
                  v-for="item in group.items"
                  :key="item.metric"
                  :id="`metric-${item.metric}`"
                  :title="item.label"
                  :metric="item.metric"
                  :unit="item.unit"
                  :series="item.chartSeries"
                  :format="item.format"
                  :stats="item.stats"
                  :percent-axis="item.percentAxis"
                >
                  <template v-if="item.insufficient" #extra>
                    <span class="chart-card__warn">采样点不足，速率需至少 2 个采样点</span>
                  </template>
                </MetricChart>
              </div>
            </div>

            <CardInfo card-title="最新值" class="latest-block">
              <template #title-extra>
                <span class="portrait-filter__hint">{{ agentId ? '当前节点快照' : '项目聚合（各指标序列末点）' }}</span>
              </template>
              <t-table row-key="row_key" size="small" :data="latestRows" :columns="latestColumns" />
            </CardInfo>
          </template>
        </t-loading>

        <!-- 系统瓶颈分布（epic #17 §十 层 2）：按主机窗口最高占用分档 + 偏高主机排行。
             与 KPI「最热主机」同一次拉取（loadHotHosts），阈值与 KPI 徽标一致；
             节点筛选与页面全局筛选联动：单机模式只统计当前主机，未选节点时统计全项目。
             无数据/未选项目时如实显示空态，不把「无采样」渲染成「无瓶颈」。 -->
        <div class="chart-group" id="group-bottleneck">
          <div class="chart-group__title">
            系统瓶颈分布<span>（最近 1 小时 · {{ agentId ? '当前主机' : '全项目主机' }}按最高占用分档）</span>
          </div>
          <t-loading :loading="bottleneckLoading" size="small">
            <div v-if="bottleneckRows.length" class="bottleneck-list">
              <div v-for="row in bottleneckRows" :key="row.metric" class="bottleneck-item">
                <div class="bottleneck-item__head">
                  <span class="bottleneck-item__name">{{ row.label }}</span>
                  <span class="bottleneck-item__total">{{ row.total }} 台主机</span>
                </div>
                <div class="bottleneck-bar">
                  <div
                    v-for="segment in bottleneckSegments(row)"
                    :key="segment.level"
                    class="bottleneck-bar__seg"
                    :class="`is-${segment.level}`"
                    :style="{ width: `${row.total ? (segment.count / row.total) * 100 : 0}%` }"
                    :title="`${segment.label} ${segment.count} 台`"
                  >
                    <span v-if="segment.count">{{ segment.count }}</span>
                  </div>
                </div>
                <div class="bottleneck-item__legend">
                  <span class="is-ok">正常 {{ row.ok }}</span>
                  <span class="is-warn">偏高 {{ row.warn }}</span>
                  <span class="is-danger">高危 {{ row.danger }}</span>
                </div>
                <div v-if="row.top.length" class="bottleneck-item__top">
                  <span
                    v-for="host in row.top"
                    :key="host.host"
                    class="bottleneck-chip"
                    :class="`is-${metricLevel(row.metric, host.value)}`"
                    :title="`${host.host} 最高 ${host.value.toFixed(1)}%`"
                  >
                    {{ host.host }} {{ host.value.toFixed(1) }}%
                  </span>
                </div>
              </div>
            </div>
            <t-empty
              v-else-if="!bottleneckLoading"
              title="最近 1 小时无 cpu/mem/disk 采样数据"
              description="无采样不代表无瓶颈——需节点开启 control_plane.enable_metrics 并有主机上报。"
            />
          </t-loading>
        </div>

        <!-- 内核观测（issue #5）：延迟直方图 + 内核事件时间线 + 按需诊断入口。
             时间窗与节点复用页面全局筛选（range / agent），与整机指标联动；
             证据质量对齐 Evidence Contract——无数据 / 不支持 / 过期补发必须
             如实标注，绝不渲染成 0 值柱或 0 值平线。 -->
        <div class="chart-group" id="group-kernel-hist">
          <div class="chart-group__title">
            延迟直方图<span>（{{ kernelDistributions.length }}）</span>
            <t-input
              v-model="kernelLabelFilter"
              size="small"
              clearable
              class="kernel-label-filter"
              placeholder="标签过滤 k=v,k2=v2"
              @enter="query"
              @clear="query"
            >
              <template #suffix><t-icon name="filter" /></template>
            </t-input>
          </div>
          <t-alert
            v-if="kernelError"
            theme="error"
            class="kernel-alert"
            message="延迟直方图加载失败，请稍后重试或检查节点 bpf-sensor 状态。"
          />
          <t-alert
            v-else-if="!kernelLoading && kernelDistributions.length === 0"
            class="kernel-alert"
            message="窗口内暂无直方图数据——节点可能未启用 eBPF 采集或内核不支持对应探针；这不代表延迟为 0。"
          />
          <div v-else class="chart-grid">
            <HistogramChart
              v-for="card in kernelCards"
              :key="card.kind"
              :title="card.title"
              :kind="card.kind"
              :unit="card.unit"
              :bars="card.bars"
              :p50="card.p50"
              :p95="card.p95"
              :p99="card.p99"
              :sample-count="card.sampleCount"
              :total-count="card.totalCount"
              :quality="card.quality"
            />
          </div>
        </div>

        <div class="chart-group" id="group-kernel-events">
          <div class="chart-group__title">
            内核事件时间线<span>（{{ kernelEvents.length }}）</span>
          </div>
          <div class="kernel-events-toolbar">
            <t-select
              v-model="kernelEventSeverity"
              size="small"
              style="width: 110px"
              :options="KERNEL_EVENT_SEVERITY_OPTIONS"
              @change="loadKernel()"
            />
            <t-select
              v-model="kernelEventKind"
              size="small"
              style="width: 172px"
              :options="KERNEL_EVENT_KIND_OPTIONS"
              filterable
              @change="loadKernel()"
            />
            <t-select
              v-model="kernelEventQuality"
              size="small"
              style="width: 128px"
              :options="KERNEL_EVENT_QUALITY_OPTIONS"
              @change="loadKernel()"
            />
            <span class="kernel-events-toolbar__hint">时间窗跟随页面全局时间范围（{{ rangeLabel }}），随查询 30s 自动刷新</span>
          </div>
          <t-alert
            v-if="kernelEventsError"
            theme="error"
            class="kernel-alert"
            message="内核事件加载失败，请稍后重试或检查节点 bpf-sensor 状态。"
          />
          <template v-else>
            <t-alert
              v-if="kernelDegradedNotice"
              theme="warning"
              class="kernel-alert"
              :message="kernelDegradedNotice"
            />
            <t-alert
              v-else-if="!kernelLoading && kernelEvents.length === 0"
              class="kernel-alert"
              message="窗口内暂无内核事件上报。无事件不代表无异常——仅表示该时段没有事件进入摄取链路。"
            />
            <div v-if="kernelEventGroups.length" class="kernel-timeline">
              <div v-for="group in kernelEventGroups" :key="group.day" class="kernel-timeline__day">
                <div class="kernel-timeline__date">{{ group.label }}</div>
                <div
                  v-for="row in group.events"
                  :key="row.id"
                  class="kernel-timeline__item"
                  @click="openKernelEvent(row)"
                >
                  <span class="kernel-timeline__icon" :class="`kernel-sev--${row.severity}`">
                    <t-icon :name="severityIcon(row.severity)" />
                  </span>
                  <div class="kernel-timeline__body">
                    <div class="kernel-timeline__head">
                      <t-icon :name="kindIcon(row.kind)" class="kernel-timeline__kind-icon" />
                      <span class="kernel-timeline__kind">{{ kernelKindLabel(row.kind) }}</span>
                      <code class="kernel-timeline__raw">{{ row.kind }}</code>
                      <t-tag :theme="severityTagTheme(row.severity)" variant="light" size="small">
                        {{ KERNEL_SEVERITY_LABEL[row.severity] || row.severity }}
                      </t-tag>
                      <t-tag v-if="row.quality !== 'valid'" :theme="qualityTagTheme(row.quality)" variant="light" size="small">
                        {{ KERNEL_QUALITY_LABEL[row.quality] || row.quality }}
                      </t-tag>
                    </div>
                    <div class="kernel-timeline__sub">
                      <span>#{{ row.agent_id }}<template v-if="row.resource_id"> · {{ row.resource_id }}</template></span>
                      <span v-if="eventSummary(row)"> · {{ eventSummary(row) }}</span>
                    </div>
                  </div>
                  <span class="kernel-timeline__time">
                    {{ formatTime(row.observed_at) }}
                    <span v-if="row.ingested_at !== row.observed_at" class="kernel-timeline__ingested">
                      入库 {{ formatTime(row.ingested_at, 'm') }}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </template>
        </div>

        <!-- 按需诊断入口（issue #11）：manage-service#9 诊断任务 API 已交付，
             真实创建流（模板白名单 / 显式审批 / 进度轮询 / 证据与制品回看）见
             DiagnosisDialog；未选节点时如实提示，不提供无目标的假按钮。 -->
        <div class="kernel-diag">
          <div class="kernel-diag__text">
            <span class="kernel-diag__title">按需诊断</span>
            <span class="kernel-diag__hint">
              选择白名单模板对目标节点发起限时诊断（默认 60s、需显式审批），完成后在对话框内跟踪进度、
              回看证据与火焰图制品，成功任务还可一键导出故障案例；也可从下方内核事件直接发起。
            </span>
          </div>
          <t-space size="8px">
            <t-tooltip
              :content="agentId ? '选择模板并确认审批后发起诊断' : '请先在顶部选择目标节点（诊断按节点发起）'"
              :disabled="!!agentId"
            >
              <span>
                <t-button
                  size="small"
                  variant="outline"
                  :disabled="!agentId"
                  @click="diagDialogVisible = true"
                >
                  <template #icon><t-icon name="precise-monitor" /></template>
                  发起诊断
                </t-button>
              </span>
            </t-tooltip>
            <t-button size="small" variant="text" theme="primary" @click="goOperations">前往运维任务</t-button>
          </t-space>
        </div>
        <diagnosis-dialog
          :visible="diagDialogVisible"
          :agent-id="agentId || 0"
          :project-id="projectId"
          @update:visible="diagDialogVisible = $event"
        />
      </div>

      <!-- 右侧锚点导航（指标分组 + 内核观测分组） -->
      <div class="portrait-anchor">
        <div
          v-for="group in anchorItems"
          :key="group.id"
          class="portrait-anchor__item"
          :class="{ active: activeGroup === group.id }"
          @click="scrollToGroup(group.id)"
        >
          {{ group.name }}<span>{{ group.count }}</span>
        </div>
      </div>
    </div>

    <!-- 指标元数据（超管） -->
    <t-dialog v-model:visible="metaVisible" header="指标元数据" :footer="false" width="780px">
      <div class="detail-toolbar">
        <t-input v-model="metaForm.metrics_name" placeholder="指标名，如 cpu_usage" style="width: 200px" />
        <t-input v-model="metaForm.metrics_ch_name" placeholder="中文名" style="width: 160px" />
        <t-input v-model="metaForm.unit" placeholder="单位" style="width: 100px" />
        <t-input v-model="metaForm.description" placeholder="描述" style="width: 220px" />
        <t-button theme="primary" :loading="metaSaving" @click="saveMeta">保存</t-button>
      </div>
      <t-table row-key="id" size="small" :data="metaRows" :columns="metaColumns">
        <template #meta_action="{ row }">
          <t-link theme="primary" @click="editMeta(row)">编辑</t-link>
        </template>
      </t-table>
    </t-dialog>

    <!-- 内核事件详情抽屉（与工作台共用一套实现；issue #11 携带项目作用域用于诊断创建） -->
    <KernelEventDrawer
      v-model:visible="kernelEventDrawerVisible"
      :event="currentKernelEvent"
      :project-id="projectId"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { notifyError } from '@/manage/notify';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { publishPageSelection } from '@/manage/pageContext';
import {
  bpfApi,
  favoriteApi,
  manageApi,
  manageSession,
  metricApi,
  metricMetaApi,
  type Agent,
  type BPFHistogramDistribution,
  type BPFKernelEvent,
  type MetricMeta,
  type MetricSample,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { CHART_COLORS } from '@/manage/terms';
import {
  aggregateCounterRates,
  chartScale,
  COUNTER_WARMUP_SECONDS,
  formatChartValue,
  formatMetricRawCell,
  formatMetricValue,
  isCounterMetric,
  latestRowsFromSeries,
  metricDisplayGroup,
  metricDisplayName,
  metricDisplayUnit,
  metricUnit,
  summarizePoints,
  toCounterRates,
} from '@/pages/manage/utils/metric-format';
import {
  KERNEL_KIND_CATALOG,
  KERNEL_QUALITY_LABEL,
  KERNEL_SEVERITY_LABEL,
  kindIcon,
  kernelKindLabel,
  qualityTagTheme,
  severityIcon,
  severityTagTheme,
} from '@/pages/manage/utils/kernel-events';
import {
  bucketBars,
  eventSummary,
  groupEventsByDay,
  qualityChips,
} from '@/pages/manage/utils/kernel-observability';
import MetricChart from '@/pages/manage/components/MetricChart.vue';
import HistogramChart from '@/pages/manage/components/HistogramChart.vue';
import KernelEventDrawer from '@/pages/manage/components/KernelEventDrawer.vue';
import DiagnosisDialog from '@/pages/manage/components/DiagnosisDialog.vue';
import { useProjectScope } from '@/manage/projectScope';
import CardInfo from '@/manage/components/CardInfo.vue';

const router = useRouter();
const route = useRoute();
const { projectId, bindScope } = useProjectScope();

const agents = ref<Agent[]>([]);
const agentId = ref<number>();
const metrics = ref<string[]>([]);
const metricNames = ref<string[]>([]);
const range = ref('1h');
// 展示用采样序列：瞬时指标为服务端聚合序列，累计计数器为按节点差分后的速率序列。
const samplesByMetric = ref<Record<string, MetricSample[]>>({});
// 各指标原始采样点数，用于判断采样点是否足以计算速率。
const rawCounts = ref<Record<string, number>>({});
// 「最新值」表格数据源：单节点模式为节点快照，聚合模式由各指标序列末点回填。
const latestRaw = ref<MetricSample[]>([]);
const metaByName = ref<Record<string, MetricMeta>>({});
const isSuperAdmin = manageSession.user()?.is_super_admin === true;
const metaVisible = ref(false);
// 指标多选浮层是否展开：打开元数据弹窗时必须先收起，否则浮层会盖住弹窗按钮。
const metricPopupVisible = ref(false);
const metaSaving = ref(false);
const metaRows = ref<MetricMeta[]>([]);
const metaForm = reactive({ metrics_name: '', metrics_ch_name: '', unit: '', description: '' });
const metaColumns = [
  { colKey: 'metrics_name', title: '指标', width: 180 },
  { colKey: 'metrics_ch_name', title: '中文名', width: 140 },
  { colKey: 'unit', title: '单位', width: 100 },
  { colKey: 'description', title: '描述', ellipsis: true },
  { colKey: 'meta_action', title: '操作', width: 90 },
];
const loading = ref(false);
const autoRefresh = ref(false);
const lastRefreshAt = ref('');
// 本次查询的结束时间（秒），用于把「实际覆盖」终点收敛到当前时间。
const queryEnd = ref(0);
let refreshTimer: ReturnType<typeof setInterval> | null = null;
const metricKeyword = ref('');
const activeGroup = ref('');
// 各指标占用最高的主机（最近 1 小时）：项目平均值会掩盖单台高负载。
const hotHosts = ref<Record<string, { host: string; value: number }>>({});

// ==================== 系统瓶颈分布（epic #17 §十 层 2） ====================
// 按主机窗口最高占用分档（阈值与 KPI 徽标 / metricLevel 一致：≥90 高、≥70 偏高），
// 数据与「最热主机」同源（loadHotHosts 同一次拉取），无新增后端接口。
interface BottleneckRow {
  metric: string;
  label: string;
  ok: number;
  warn: number;
  danger: number;
  total: number;
  /** 偏高及以上的主机（按占用倒序，最多展示 3 台）。 */
  top: Array<{ host: string; value: number }>;
}

const bottleneckRows = ref<BottleneckRow[]>([]);
/** 至少一个资源偏高及以上的主机数（右侧锚点计数）。 */
const bottleneckFlagged = ref(0);
// 首次进入先置 true：数据未回时不闪「无数据」空态；无项目作用域时查询不发起，保持不谎报。
const bottleneckLoading = ref(true);

function bottleneckSegments(row: BottleneckRow) {
  return [
    { level: 'ok', label: '正常', count: row.ok },
    { level: 'warn', label: '偏高', count: row.warn },
    { level: 'danger', label: '高危', count: row.danger },
  ].filter((segment) => segment.count > 0);
}


// ==================== 内核可观测（issue #5） ====================

// 延迟直方图分布（窗口内按 kind 归并）与内核事件流。
const kernelDistributions = ref<BPFHistogramDistribution[]>([]);
const kernelEvents = ref<BPFKernelEvent[]>([]);
const kernelLoading = ref(false);
const kernelError = ref(false);
const kernelEventsError = ref(false);
// 标签过滤（k=v,k2=v2，作用于直方图摘要行）；时间窗复用页面全局 range。
const kernelLabelFilter = ref('');
const kernelEventSeverity = ref('all');
const kernelEventKind = ref('all');
const kernelEventQuality = ref('all');
const kernelEventDrawerVisible = ref(false);
const currentKernelEvent = ref<BPFKernelEvent | null>(null);
// 按需诊断对话框（issue #11）：目标节点 = 页面顶部节点筛选。
const diagDialogVisible = ref(false);

const KERNEL_EVENT_SEVERITY_OPTIONS = [
  { value: 'all', label: '全部级别' },
  { value: 'critical', label: '严重' },
  { value: 'warning', label: '警告' },
  { value: 'info', label: '提示' },
];
const KERNEL_EVENT_KIND_OPTIONS = [
  { value: 'all', label: '全部类型' },
  ...KERNEL_KIND_CATALOG.map((item) => ({ value: item.kind, label: item.label })),
];
const KERNEL_EVENT_QUALITY_OPTIONS = [
  { value: 'all', label: '全部质量' },
  { value: 'valid', label: '有效' },
  { value: 'stale', label: '过期补发' },
  { value: 'unsupported', label: '不支持' },
  { value: 'error', label: '采集异常' },
];

// 直方图卡数据：桶分布差分（累计 LE 计数 → 桶区间频次）+ 分位数 + 质量徽标。
const kernelCards = computed(() =>
  kernelDistributions.value.map((dist) => ({
    kind: dist.kind,
    title: kernelKindLabel(dist.kind),
    unit: dist.unit,
    bars: bucketBars(dist.buckets, dist.unit),
    p50: dist.p50,
    p95: dist.p95,
    p99: dist.p99,
    sampleCount: dist.sample_count,
    totalCount: dist.total_count,
    quality: qualityChips(dist.quality_counts),
  })),
);

// 事件时间线按天分组（组内倒序）。
const kernelEventGroups = computed(() => groupEventsByDay(kernelEvents.value));

// 事件流质量降级提示：stale / unsupported / error 明确标注，不当 0 值。
const kernelDegradedNotice = computed(() => {
  const counts = { stale: 0, unsupported: 0, error: 0 };
  kernelEvents.value.forEach((event) => {
    if (event.quality in counts) counts[event.quality as keyof typeof counts] += 1;
  });
  const parts: string[] = [];
  if (counts.stale) parts.push(`${counts.stale} 条过期补发`);
  if (counts.unsupported) parts.push(`${counts.unsupported} 条不支持样本`);
  if (counts.error) parts.push(`${counts.error} 条采集异常`);
  return parts.length ? `事件流包含${parts.join('、')}，均保留原始发生时间（observed_at），仅供参考、不代表指标为 0。` : '';
});

function openKernelEvent(row: BPFKernelEvent) {
  currentKernelEvent.value = row;
  kernelEventDrawerVisible.value = true;
}

// 备用入口：完整任务列表仍在运维任务页（诊断对话框内跟踪当前任务）。
function goOperations() {
  const pid = projectId.value;
  router.push(pid ? { path: '/manage/operations', query: { project_id: String(pid) } } : '/manage/operations');
}

const wholeMachineMetrics = [
  'cpu_usage', 'mem_used', 'mem_usage', 'disk_usage', 'load1', 'load5', 'load15',
  'rx_bytes', 'net_rx_bytes', 'tx_bytes', 'net_tx_bytes',
];
const KPI_METRICS = ['cpu_usage', 'mem_used', 'mem_usage', 'disk_usage', 'rx_bytes', 'net_rx_bytes'];

const rangeOptions = [
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
  { value: '3d', label: '3d' },
  { value: '7d', label: '7d' },
];

const latestColumns = [
  { colKey: 'label_display', title: '指标名称', width: 180 },
  { colKey: 'metric', title: '原始指标名', width: 150 },
  { colKey: 'unit_display', title: '单位', width: 80 },
  { colKey: 'value_display', title: '当前值', width: 150 },
  { colKey: 'raw_display', title: '原始值', width: 170 },
  { colKey: 'ts_display', title: '采集时间', width: 180 },
];

// 指标中文名：后端元数据优先，内置目录兜底（线上元数据通常只维护少数几条）。
function metricLabel(metric: string): string {
  return metricDisplayName(metric, metaByName.value[metric]?.metrics_ch_name);
}

// 指标分组（按元数据 group_ch_name）
const metricGroups = computed(() => {
  const kw = metricKeyword.value.trim().toLowerCase();
  const names = metricNames.value.filter((name) => {
    if (!kw) return true;
    const meta = metaByName.value[name];
    return name.toLowerCase().includes(kw) || (meta?.metrics_ch_name || '').includes(kw);
  });
  const map = new Map<string, Array<{ name: string; label: string; description: string }>>();
  names.forEach((name) => {
    const meta = metaByName.value[name];
    const group = metricDisplayGroup(name, meta?.group_ch_name);
    if (!map.has(group)) map.set(group, []);
    map.get(group)!.push({
      name,
      label: meta?.metrics_ch_name ? `${meta.metrics_ch_name}` : name,
      description: meta?.description || '',
    });
  });
  return Array.from(map.entries()).map(([name, items]) => ({ name, items }));
});

const allChecked = computed(() => metricNames.value.length > 0 && metrics.value.length === metricNames.value.length);
const someChecked = computed(() => metrics.value.length > 0 && !allChecked.value);

function toggleAll(checked: boolean) {
  metrics.value = checked ? [...metricNames.value] : [];
}
function toggleGroup(group: { name: string; items: Array<{ name: string }> }) {
  const names = group.items.map((item) => item.name);
  const allIn = names.every((name) => metrics.value.includes(name));
  if (allIn) {
    metrics.value = metrics.value.filter((name) => !names.includes(name));
  } else {
    metrics.value = Array.from(new Set([...metrics.value, ...names]));
  }
}

const currentAgentLabel = computed(() => {
  const agent = agents.value.find((item) => item.id === agentId.value);
  return agent ? `${agent.ip}` : '';
});

// 页面上下文：AI 对话知道"当前监控的是哪台机器"，不必再让用户报 IP。
watchEffect(() => {
  publishPageSelection(
    {
      kind: 'monitoring',
      agent_id: agentId.value || undefined,
      ip: currentAgentLabel.value || undefined,
      metrics: metrics.value.slice(0, 12),
      range: range.value,
    },
    '/manage/monitoring',
  );
});
const rangeLabel = computed(() => rangeOptions.find((item) => item.value === range.value)?.label || range.value);

function metricLevel(metric: string, max: number): 'danger' | 'warn' | 'ok' {
  if (metric.endsWith('_usage') || metric === 'cpu_usage') {
    if (max >= 90) return 'danger';
    if (max >= 70) return 'warn';
    return 'ok';
  }
  return 'ok';
}

const series = computed(() => {
  const items = metrics.value
    .map((metric, index) => {
      const samples = samplesByMetric.value[metric] || [];
      const rawCount = rawCounts.value[metric] || 0;
      const values = samples.map((item) => item.value);
      const max = values.length ? Math.max(...values) : 0;
      const min = values.length ? Math.min(...values) : 0;
      const meta = metaByName.value[metric];
      // 图表单位与纵轴刻度必须同源，否则标题写 KB 而刻度是 GB 数值会读错量级。
      const scale = chartScale(metric, values);
      const stats = summarizePoints(samples.map((item) => ({ ts: item.ts, value: item.value })));
      return {
        metric,
        samples,
        insufficient: rawCount > 0 && samples.length === 0,
        color: CHART_COLORS[index % CHART_COLORS.length],
        label: metricLabel(metric),
        unit: scale.unit,
        level: metricLevel(metric, max),
        percentAxis: metric.endsWith('_usage'),
        // 图表序列（项目聚合口径）与统计
        chartSeries: [{
          key: metric,
          label: agentId.value ? currentAgentLabel.value || metric : '项目聚合',
          active: true,
          points: samples.map((item) => ({ ts: item.ts, value: item.value })),
        }],
        format: (value: number): string => formatChartValue(metric, value, scale),
        stats,
        // KPI 卡的单位由模板里的 <span> 单独渲染，这里只给数值，否则会出现「7.66%%」。
        latest_display: values.length ? formatChartValue(metric, samples[samples.length - 1].value, scale) : '-',
      };
    });
  return items;
});

// 实际覆盖的时间范围：服务端采样点上限可能导致实际覆盖区间小于所选时间范围。
// 序列点是时间桶起点，末桶还要算到桶结束，才是真正的覆盖范围。
const coverage = computed(() => {
  let from = 0;
  let to = 0;
  // 实际有数值的桶数：用来判断区间内是否存在缺口（服务端采样点上限会造成部分时段缺失）。
  let filled = 0;
  series.value.forEach((item) => {
    item.samples.forEach((sample) => {
      if (!from || sample.ts < from) from = sample.ts;
      if (sample.ts > to) to = sample.ts;
    });
    if (item.samples.length) filled += item.samples.length;
  });
  // 末桶追加一个桶宽才是覆盖终点，但不能越过本次查询的结束时间
  // （7d 的桶宽 42 分钟，直接相加会显示到未来时间）。
  const end = Math.min(to + bucketStep(), queryEnd.value || to + bucketStep());
  if (!from || !to) return null;
  const span = end - from;
  const step = bucketStep();
  const expected = Math.max(1, Math.round(span / step));
  // 单个指标的桶数 = 期望桶数；多指标时取平均覆盖率。
  const metrics = series.value.filter((item) => item.samples.length).length || 1;
  const ratio = Math.min(1, filled / metrics / expected);
  return { from, to: end, ratio };
});

// 实际覆盖明显小于所选窗口时给出提示（服务端聚合单次最多读 10000 条采样点）。
const coverageShort = computed(() => {
  if (!coverage.value) return false;
  return coverage.value.to - coverage.value.from < rangeSeconds() * 0.9;
});

const coverageShortText = computed(() => {
  if (!coverage.value) return '';
  const hours = (coverage.value.to - coverage.value.from) / 3600;
  return hours >= 1 ? `${hours.toFixed(1)} 小时` : `${Math.round(hours * 60)} 分钟`;
});

// 首尾跨度够长但中间缺桶：数据不连续，需要如实提示，不能让用户误以为曲线是完整的。
const coverageGap = computed(() => {
  if (!coverage.value) return false;
  if (coverageShort.value) return false;
  return coverage.value.ratio < 0.9;
});

// 按 group_ch_name 分组
const groupedSeries = computed(() => {
  const map = new Map<string, typeof series.value>();
  series.value.forEach((item) => {
    const group = metricDisplayGroup(item.metric, metaByName.value[item.metric]?.group_ch_name);
    if (!map.has(group)) map.set(group, []);
    map.get(group)!.push(item);
  });
  return Array.from(map.entries()).map(([name, items], index) => ({
    name,
    id: `g${index}`,
    items,
  }));
});

// 右侧锚点导航：指标分组 + 瓶颈分布 + 内核观测分组（issue #5 / epic #17）。
const anchorItems = computed(() => [
  ...groupedSeries.value.map((group) => ({ name: group.name, id: group.id, count: group.items.length })),
  { name: '系统瓶颈分布', id: 'bottleneck', count: bottleneckFlagged.value },
  { name: '延迟直方图', id: 'kernel-hist', count: kernelDistributions.value.length },
  { name: '内核事件时间线', id: 'kernel-events', count: kernelEvents.value.length },
]);

// KPI 概览条（固定 4 卡）
const kpiCards = computed(() => {
  const cards = series.value.filter((item) => KPI_METRICS.includes(item.metric));
  const picked = (cards.length ? cards : series.value.slice(0, 4)).slice(0, 4);
  return picked.map((item) => {
    let badge = '正常';
    let badgeTheme: 'success' | 'warning' | 'danger' | 'primary' = 'success';
    const value = Number(item.samples[item.samples.length - 1]?.value || 0);
    if (item.metric === 'cpu_usage') {
      if (value >= 80) { badge = '偏高'; badgeTheme = 'danger'; }
      else if (value >= 60) { badge = '注意'; badgeTheme = 'warning'; }
    } else if (item.metric === 'disk_usage') {
      if (value >= 90) { badge = '高'; badgeTheme = 'danger'; }
      else if (value >= 70) { badge = '偏高'; badgeTheme = 'warning'; }
    } else {
      badge = '当前';
      badgeTheme = 'primary';
    }
    // sparkline（88x36）
    const values = item.samples.map((sample) => sample.value);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    const span = max - min || 1;
    const step = Math.max(1, Math.floor(values.length / 44));
    const thin = values.filter((_, index) => index % step === 0).slice(-44);
    const spark = thin
      .map((value, index) => `${(index / Math.max(thin.length - 1, 1)) * 88},${32 - ((value - min) / span) * 28}`)
      .join(' ');
    // 最热主机：项目平均值会掩盖单台高负载，这里标出占用最高的那台。
    const hot = hotHosts.value[item.metric];
    return {
      ...item,
      badge,
      badgeTheme,
      spark,
      hot: hot
        ? (() => {
          const view = formatMetricValue(item.metric, hot.value);
          return { host: hot.host, display: view.unit ? `${view.text} ${view.unit}` : view.text };
        })()
        : null,
    };
  });
});

const latestRows = computed(() =>
  latestRaw.value.map((row) => {
    // 单位列与「当前值」同口径；原始值保留基础单位，便于核对。
    const view = formatMetricValue(row.metric, row.value);
    return {
      ...row,
      row_key: row.metric,
      label_display: metricLabel(row.metric),
      unit_display: view.unit,
      // 单位单独占一列，当前值里不再重复单位。
      value_display: view.text,
      raw_display: formatMetricRawCell(row.metric, row.value, view.unit),
      ts_display: formatTime(row.ts),
    };
  }),
);

// 服务端降采样时间桶宽度（与查询参数一致）。
function bucketStep() {
  return Math.max(30, Math.floor(rangeSeconds() / 240));
}

function rangeSeconds() {
  switch (range.value) {
    case '15m': return 900;
    case '6h': return 21600;
    case '24h': return 86400;
    case '3d': return 259200;
    case '7d': return 604800;
    default: return 3600;
  }
}

// 直方图 + 事件一次拉取；时间窗复用页面 range，节点复用 agent 筛选。
async function loadKernel(silent = false) {
  if (!projectId.value) return;
  if (!silent) kernelLoading.value = true;
  const to = Math.floor(Date.now() / 1000);
  const from = to - rangeSeconds();
  const label = kernelLabelFilter.value.trim();
  const results = await Promise.allSettled([
    bpfApi.histograms(projectId.value, {
      agent_id: agentId.value || undefined,
      label: label || undefined,
      from,
      to,
      limit: 500,
    }),
    bpfApi.kernelEvents(projectId.value, {
      agent_id: agentId.value || undefined,
      severity: kernelEventSeverity.value === 'all' ? undefined : kernelEventSeverity.value,
      kind: kernelEventKind.value === 'all' ? undefined : kernelEventKind.value,
      quality: kernelEventQuality.value === 'all' ? undefined : kernelEventQuality.value,
      from,
      to,
      limit: 200,
    }),
  ]);
  const histResult = results[0];
  const eventResult = results[1];
  if (histResult.status === 'fulfilled') {
    kernelDistributions.value = histResult.value.list || [];
    kernelError.value = false;
  } else {
    kernelError.value = true;
    kernelDistributions.value = [];
    if (!silent) notifyError(histResult.reason, '加载延迟直方图失败');
  }
  if (eventResult.status === 'fulfilled') {
    kernelEvents.value = eventResult.value.list || [];
    kernelEventsError.value = false;
  } else {
    kernelEventsError.value = true;
    kernelEvents.value = [];
    if (!silent) notifyError(eventResult.reason, '加载内核事件失败');
  }
  if (!silent) kernelLoading.value = false;
}

function pickDefaultMetrics() {
  const available = wholeMachineMetrics.filter((name) => metricNames.value.includes(name));
  if (available.length) return available.slice(0, 8);
  return metricNames.value.slice(0, 4);
}

function selectWholeMachine() {
  metrics.value = pickDefaultMetrics();
  query();
}

function onAgentChange() {
  if (agentId.value && metrics.value.length === 0) {
    metrics.value = pickDefaultMetrics();
  }
  query();
}

function onAutoRefreshChange(enabled: boolean) {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (enabled) {
    refreshTimer = setInterval(() => {
      if (!document.hidden) query();
    }, 30000);
  }
}
onBeforeUnmount(() => {
  if (refreshTimer) clearInterval(refreshTimer);
});

const favoriteKey = computed(() => `monitor:${projectId.value}`);
async function restoreFavorite(quiet = false) {
  try {
    const data = await favoriteApi.list();
    const item = (data.list || []).find((row) => row.page_key === favoriteKey.value);
    const value = item?.value;
    if (Array.isArray(value) && value.length) {
      metrics.value = value.map(String).filter((name) => metricNames.value.includes(name));
    }
    if (metrics.value.length === 0) {
      metrics.value = pickDefaultMetrics();
    }
    if (!quiet) {
      MessagePlugin.success('已恢复收藏指标');
      await query();
    }
  } catch (error: any) {
    if (metrics.value.length === 0) metrics.value = pickDefaultMetrics();
    if (!quiet) notifyError(error, '恢复收藏失败');
  }
}
async function saveFavorite() {
  try {
    await favoriteApi.upsert(favoriteKey.value, metrics.value);
    MessagePlugin.success('指标收藏已保存');
  } catch (error: any) {
    notifyError(error, '保存收藏失败');
  }
}

async function loadAgents() {
  if (!projectId.value) return;
  const [agentsData, namesData] = await Promise.all([
    manageApi.listAgents({ page: 1, page_size: 200 }),
    metricApi.names(projectId.value),
  ]);
  agents.value = (agentsData.list || []).filter((item) => item.project_id === projectId.value);
  metricNames.value = namesData.list || [];
  try {
    const metaData = await metricMetaApi.meta();
    const map: Record<string, MetricMeta> = {};
    (metaData.list || []).forEach((item) => { map[item.metrics_name] = item; });
    metaByName.value = map;
  } catch {
    metaByName.value = {};
  }
  if (metrics.value.length === 0) {
    await restoreFavorite(true);
  }
  await query();
}

// 全局查询入口：整机指标与内核观测共用（时间范围 / 节点筛选 / 查询按钮 /
// 自动刷新都走这里），保证「时间范围切换与全局时间选择器联动」。
// 瓶颈分布/最热主机与所选指标无关（固定 HOT_METRICS），随查询一并刷新，
// 避免清空指标选择后分布区停在旧数据。
async function query() {
  if (!projectId.value) {
    // 无项目作用域时不发起查询：如实结束加载态，分布区显示空态而非永久占位。
    bottleneckLoading.value = false;
    return;
  }
  const to = Math.floor(Date.now() / 1000);
  await Promise.all([loadMetrics(), loadKernel(), loadHotHosts(to)]);
}

async function loadMetrics() {
  if (!projectId.value) return;
  if (metrics.value.length === 0) {
    samplesByMetric.value = {};
    rawCounts.value = {};
    latestRaw.value = [];
    return;
  }
  loading.value = true;
  try {
    const to = Math.floor(Date.now() / 1000);
    queryEnd.value = to;
    const from = to - rangeSeconds();
    const step = bucketStep();
    // 瞬时指标走服务端聚合序列；累计计数器必须取原始采样点，
    // 先按节点差分成速率再跨节点平均（跨节点累计量级差异大，直接平均会产生假尖峰）。
    const gaugeMetrics = metrics.value.filter((metric) => !isCounterMetric(metric));
    const counterMetrics = metrics.value.filter((metric) => isCounterMetric(metric));
    const [seriesResults, rawResults] = await Promise.all([
      Promise.all(
        gaugeMetrics.map((metric) => fetchGaugeSeries(metric, from, to, step)),
      ),
      Promise.all(
        counterMetrics.map((metric) => fetchCounterSamples(metric, from, to)),
      ),
    ]);
    const next: Record<string, MetricSample[]> = {};
    const counts: Record<string, number> = {};
    gaugeMetrics.forEach((metric, index) => {
      const points = seriesResults[index] || [];
      counts[metric] = points.length;
      next[metric] = points
        .map((point) => ({
          id: 0,
          agent_id: agentId.value || 0,
          metric,
          value: point.avg,
          tags: '',
          ts: point.bucket,
        }));
    });
    counterMetrics.forEach((metric, index) => {
      const raw = rawResults[index] || [];
      counts[metric] = raw.length;
      // since=from：剔除预热窗口的数据，预热样本只用于给窗口起点配到同源前驱
      next[metric] = aggregateCounterRates(raw, step, metric, from);
    });
    samplesByMetric.value = next;
    rawCounts.value = counts;
    lastRefreshAt.value = formatTime(Math.floor(Date.now() / 1000), 'm');
    await refreshLatest(agentId.value, to);
  } catch (error: any) {
    notifyError(error, '加载指标失败');
  } finally {
    loading.value = false;
  }
}

// 原始采样点接口单次最多返回 10000 条（超出后按时间倒序截断，最早的数据会被丢掉），
// 因此长窗口按时间切片分批拉取，保证 6h/24h 窗口能覆盖完整区间。
const COUNTER_QUERY_LIMIT = 10000;
// 每片时长（秒）：单片原始采样点控制在万条以内。
const COUNTER_CHUNK_SECONDS = 7200;
// 切片数量上限：更长的窗口不再继续切片，避免请求风暴（此时覆盖区间会被截断）。
const COUNTER_MAX_CHUNKS = 12;

// 服务端聚合接口（/metrics/series）单次最多读取 10000 条原始采样点，
// 而聚合结果覆盖不到整个窗口。项目级查询会同时扫描所有主机，
// 10000 条只够覆盖 4~5 小时，6h/24h 窗口因此只剩最近一段。
// 这里把窗口切成若干片分别聚合再合并，让 6h/24h 能覆盖完整区间。
const SERIES_CHUNK_SECONDS = 7200;
// 分片数量上限：更长的窗口不再继续切分，避免请求风暴。
const SERIES_MAX_CHUNKS = 12;

async function fetchGaugeSeries(
  metric: string,
  from: number,
  to: number,
  step: number,
): Promise<Array<{ bucket: number; avg: number }>> {
  const span = Math.max(to - from, 1);
  const chunkCount = Math.min(
    SERIES_MAX_CHUNKS,
    Math.max(1, Math.ceil(span / SERIES_CHUNK_SECONDS)),
  );
  const chunkSpan = span / chunkCount;
  const jobs: Array<Promise<Array<{ bucket: number; avg: number }>>> = [];
  for (let i = 0; i < chunkCount; i += 1) {
    const start = Math.floor(from + i * chunkSpan);
    const end = i === chunkCount - 1 ? to : Math.ceil(start + chunkSpan);
    jobs.push(
      metricMetaApi
        .series(projectId.value, {
          agent_id: agentId.value || undefined,
          metric,
          from: start,
          to: end,
          step,
          agg: 'avg',
        })
        .then((result) => result.list || []),
    );
  }
  const lists = await Promise.all(jobs);
  const merged = new Map<number, number>();
  lists.forEach((list) => list.forEach((point) => merged.set(point.bucket, point.avg)));
  return Array.from(merged.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([bucket, avg]) => ({ bucket, avg }));
}

async function fetchCounterSamples(metric: string, from: number, to: number): Promise<MetricSample[]> {
  const span = Math.max(to - from, 1);
  const chunkCount = Math.min(COUNTER_MAX_CHUNKS, Math.max(1, Math.ceil(span / COUNTER_CHUNK_SECONDS)));
  const chunkSpan = span / chunkCount;
  const tasks: Array<Promise<MetricSample[]>> = [];
  for (let i = 0; i < chunkCount; i += 1) {
    const start = Math.floor(from + i * chunkSpan);
    const end = i === chunkCount - 1 ? to : Math.ceil(start + chunkSpan);
    tasks.push(
      metricApi
        .query(projectId.value, {
          agent_id: agentId.value || undefined,
          metric,
          // 每片额外向前取一段预热历史，保证片首的采样点也能配到同源前驱
          from: start - COUNTER_WARMUP_SECONDS,
          to: end,
          limit: COUNTER_QUERY_LIMIT,
        })
        .then((result) => result.list || []),
    );
  }
  const lists = await Promise.all(tasks);
  const merged = new Map<number, MetricSample>();
  lists.forEach((list) => list.forEach((row) => merged.set(row.id, row)));
  return Array.from(merged.values());
}

// 单节点模式下图表未选中的累计计数器没有序列可差分，按指标补一次窄窗口原始采样换算速率。
async function fetchCounterRates(agentID: number, counterMetrics: string[], to: number) {
  const rates: Record<string, { value: number; ts: number }> = {};
  if (!projectId.value || !counterMetrics.length) return rates;
  const from = to - 900;
  const results = await Promise.all(
    counterMetrics.map((metric) =>
      metricApi.query(projectId.value, {
        agent_id: agentID,
        metric,
        // 额外向前取一段预热历史，让窗口起点也能配到同源前驱
        from: from - COUNTER_WARMUP_SECONDS,
        to,
        limit: 2000,
      }),
    ),
  );
  results.forEach((result, index) => {
    const samples = toCounterRates(result.list || []);
    const last = samples[samples.length - 1];
    if (last) rates[counterMetrics[index]] = { value: last.value, ts: last.ts };
  });
  return rates;
}

// 最热主机：一次拉取最近一小时的原始点（未选节点时为全项目，选了节点时只取该主机），
// 按主机聚合出占用最高的那台，避免为每台主机各发一次请求。
// 同一份数据顺带产出「系统瓶颈分布」（epic #17 §十 层 2）：
// 每资源按主机窗口最高值分档计数 + 偏高主机排行；口径与 KPI「最热主机」一致。
const HOT_METRICS = ['cpu_usage', 'mem_usage', 'disk_usage'];

async function loadHotHosts(to: number): Promise<void> {
  const from = to - 3600;
  bottleneckLoading.value = true;
  try {
    const results = await Promise.all(
      HOT_METRICS.map((metric) =>
        metricApi
          .query(projectId.value, {
            agent_id: agentId.value || undefined,
            metric,
            from,
            to,
            limit: 10000,
          })
          .then((r) => r.list || []),
      ),
    );
    const out: Record<string, { host: string; value: number }> = {};
    const rows: BottleneckRow[] = [];
    const flagged = new Set<string>();
    results.forEach((list, index) => {
      const metric = HOT_METRICS[index];
      const byAgent = new Map<number, number[]>();
      list.forEach((row) => {
        const values = byAgent.get(row.agent_id) || [];
        values.push(row.value);
        byAgent.set(row.agent_id, values);
      });
      const perHost = Array.from(byAgent.entries()).map(([agentID, values]) => {
        const agent = agents.value.find((item) => item.id === agentID);
        return {
          host: agent ? agent.hostname || agent.ip : `#${agentID}`,
          value: values.length ? Math.max(...values) : 0,
        };
      });
      perHost.sort((a, b) => b.value - a.value);
      const [best] = perHost;
      if (best) out[metric] = best;

      // 分档计数（阈值与 metricLevel 同源：usage 类 ≥90 高、≥70 偏高）。
      const row: BottleneckRow = { metric, label: metricLabel(metric), ok: 0, warn: 0, danger: 0, total: perHost.length, top: [] };
      perHost.forEach((host) => {
        const level = metricLevel(metric, host.value);
        row[level] += 1;
        if (level !== 'ok') flagged.add(host.host);
        if (level !== 'ok' && row.top.length < 3) row.top.push(host);
      });
      rows.push(row);
    });
    hotHosts.value = out;
    bottleneckRows.value = rows;
    bottleneckFlagged.value = flagged.size;
  } catch {
    hotHosts.value = {};
    bottleneckRows.value = [];
    bottleneckFlagged.value = 0;
  } finally {
    bottleneckLoading.value = false;
  }
}

async function refreshLatest(agentID: number | undefined, to: number) {
  if (!agentID) {
    // 聚合模式没有单节点快照，用各指标序列末点回填，避免「最新值」表格恒为空。
    latestRaw.value = latestRowsFromSeries(series.value);
    return;
  }
  const latestData = await metricApi.latest(agentID);
  const rows = (latestData.list || []).map((row) => ({ ...row }));
  // 累计计数器展示速率：优先用已查询的序列，未选中指标的计数器再补一次窄窗口采样。
  const counters = rows.filter((row) => isCounterMetric(row.metric));
  if (counters.length) {
    const missing = counters
      .filter((row) => !samplesByMetric.value[row.metric]?.length)
      .map((row) => row.metric);
    const extra = await fetchCounterRates(agentID, missing, to);
    counters.forEach((row) => {
      const samples = samplesByMetric.value[row.metric] || [];
      const last = samples[samples.length - 1];
      if (last) {
        row.value = last.value;
        row.ts = last.ts;
      } else if (extra[row.metric]) {
        row.value = extra[row.metric].value;
        row.ts = extra[row.metric].ts;
      }
    });
  }
  latestRaw.value = rows;
}

async function openMeta() {
  metricPopupVisible.value = false;
  try {
    const data = await metricMetaApi.meta();
    metaRows.value = data.list || [];
    metaVisible.value = true;
  } catch (error: any) {
    notifyError(error, '加载指标元数据失败');
  }
}
function editMeta(row: MetricMeta) {
  Object.assign(metaForm, {
    metrics_name: row.metrics_name,
    metrics_ch_name: row.metrics_ch_name,
    unit: row.unit,
    description: row.description,
  });
}
async function saveMeta() {
  if (!metaForm.metrics_name.trim()) return;
  metaSaving.value = true;
  try {
    await metricMetaApi.saveMeta(metaForm.metrics_name.trim(), {
      metrics_ch_name: metaForm.metrics_ch_name,
      unit: metaForm.unit,
      description: metaForm.description,
    });
    await openMeta();
    const data = await metricMetaApi.meta();
    const map: Record<string, MetricMeta> = {};
    (data.list || []).forEach((item) => { map[item.metrics_name] = item; });
    metaByName.value = map;
    MessagePlugin.success('已保存');
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    metaSaving.value = false;
  }
}

function scrollToMetric(metric: string) {
  document.getElementById(`metric-${metric}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function scrollToGroup(groupId: string) {
  activeGroup.value = groupId;
  document.getElementById(`group-${groupId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

onMounted(async () => {
  try {
    await bindScope();
    await loadAgents();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
  // 查询未发起（无项目作用域/初始化失败）时结束分布区加载态，不永久转圈。
  bottleneckLoading.value = false;
  // epic #17 §十 四层观测导航：分区直达路由（meta.section）落地后滚到对应分区。
  // 等首屏数据渲染完（loadAgents 内已 await query）再定位，避免锚点高度未就绪。
  const section = typeof route.meta.section === 'string' ? route.meta.section : '';
  if (section) {
    await nextTick();
    document.getElementById(`group-${section}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.portrait-filter {
  position: sticky;
  top: 0;
  z-index: 100;
  padding: 10px 0;
  background: #fff;
  border-bottom: 1px solid var(--td-component-border);

  &__row {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }

  &__right {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-left: auto;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__hint {
    color: var(--td-text-color-placeholder);
  }

  &__warn {
    padding: 1px 8px;
    color: #a8500b;
    font-size: 12px;
    background: #fff3e0;
    border-radius: 3px;
  }

  &__summary {
    display: flex;
    gap: 16px;
    align-items: center;
    padding-top: 8px;
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.portrait-ip {
  padding: 2px 12px;
  color: #003cab;
  font-weight: 600;
  background: #e0ebff;
  border-radius: 3px;
}

.portrait-body {
  display: flex;
  gap: 16px;
  margin-top: 14px;
}

.portrait-main {
  flex: 1;
  min-width: 0;
}

.portrait-anchor {
  position: sticky;
  top: 110px;
  flex-shrink: 0;
  width: 130px;
  height: fit-content;

  &__item {
    display: flex;
    justify-content: space-between;
    padding: 6px 10px;
    margin-bottom: 2px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
    border-radius: 4px;
    cursor: pointer;

    span {
      color: var(--td-text-color-placeholder);
    }

    &:hover,
    &.active {
      color: var(--td-brand-color);
      background: var(--td-gray-color-1);
    }
  }
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.kpi-card {
  position: relative;
  display: flex;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  overflow: hidden;
  cursor: pointer;

  &:hover {
    border-color: var(--td-brand-color);
  }

  &__bar {
    flex-shrink: 0;
    width: 4px;
  }

  &__body {
    flex: 1;
    min-width: 0;
    padding: 10px 14px;
  }

  &__head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  &__label {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__num {
    margin: 4px 0;
    font-size: 24px;
    font-weight: 600;
  }

  &__unit {
    margin-left: 3px;
    color: var(--td-text-color-secondary);
    font-size: 12px;
    font-weight: 400;
  }

  &__hot {
    overflow: hidden;
    color: #ed7b2f;
    font-size: 11px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__spark {
    display: block;
    width: 88px;
    height: 36px;
  }
}

.chart-group {
  margin-bottom: 18px;

  &__title {
    margin-bottom: 10px;
    font-size: 15px;
    font-weight: 600;

    span {
      color: var(--td-text-color-placeholder);
      font-size: 13px;
      font-weight: 400;
    }
  }
}

.chart-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

// 系统瓶颈分布（epic #17 §十 层 2）：分档条 + 偏高主机排行。
.bottleneck-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.bottleneck-item {
  padding: 12px 14px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-medium);

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  &__name {
    font-size: 14px;
    font-weight: 600;
  }

  &__total {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }

  &__legend {
    display: flex;
    gap: 12px;
    margin-top: 6px;
    color: var(--td-text-color-secondary);
    font-size: 12px;

    .is-ok { color: var(--td-success-color); }
    .is-warn { color: var(--td-warning-color); }
    .is-danger { color: var(--td-error-color); }
  }

  &__top {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
}

.bottleneck-bar {
  display: flex;
  height: 16px;
  overflow: hidden;
  border-radius: 8px;
  background: var(--td-bg-color-component);

  &__seg {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    color: #fff;
    font-size: 11px;

    &.is-ok { background: var(--td-success-color); }
    &.is-warn { background: var(--td-warning-color); }
    &.is-danger { background: var(--td-error-color); }
  }
}

.bottleneck-chip {
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;

  &.is-ok { color: var(--td-success-color); background: var(--td-success-color-light); }
  &.is-warn { color: var(--td-warning-color); background: var(--td-warning-color-light); }
  &.is-danger { color: var(--td-error-color); background: var(--td-error-color-light); }
}

// 内核观测（issue #5）：直方图标签过滤、事件工具栏、时间线与按需诊断占位。
.kernel-label-filter {
  width: 210px;
  margin-left: 12px;
  font-weight: 400;
  vertical-align: middle;
}

.kernel-alert {
  margin-bottom: 12px;
}

.kernel-events-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 10px;

  &__hint {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }
}

.kernel-timeline {
  max-height: 560px;
  padding: 2px 0 6px;
  overflow-y: auto;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__day:not(:first-child) {
    border-top: 1px solid var(--td-component-border);
  }

  &__date {
    padding: 8px 12px 2px;
    color: var(--td-text-color-placeholder);
    font-size: 12px;
    font-weight: 600;
  }

  &__item {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 8px 12px;
    cursor: pointer;

    &:hover {
      background: var(--td-gray-color-1);
    }
  }

  &__icon {
    display: inline-flex;
    font-size: 18px;
    line-height: 20px;

    &.kernel-sev--critical {
      color: #d54941;
    }

    &.kernel-sev--warning {
      color: #ed7b2f;
    }

    &.kernel-sev--info {
      color: var(--td-brand-color);
    }
  }

  &__body {
    flex: 1;
    min-width: 0;
  }

  &__head {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
  }

  &__kind-icon {
    color: var(--td-text-color-secondary);
    font-size: 14px;
  }

  &__kind {
    font-size: 13px;
    font-weight: 600;
  }

  &__raw {
    color: var(--td-text-color-placeholder);
    font-size: 11px;
  }

  &__sub {
    margin-top: 2px;
    color: var(--td-text-color-secondary);
    font-size: 12px;
    word-break: break-all;
  }

  &__time {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    flex-shrink: 0;
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }

  &__ingested {
    color: var(--td-text-color-placeholder);
    font-size: 11px;
  }
}

.kernel-diag {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  margin-bottom: 18px;
  background: #fff;
  border: 1px dashed var(--td-component-border);
  border-radius: 6px;

  &__text {
    display: flex;
    gap: 10px;
    align-items: center;
    min-width: 0;
  }

  &__title {
    flex-shrink: 0;
    font-size: 14px;
    font-weight: 600;
  }

  &__hint {
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.chart-card {
  padding: 12px 14px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__head {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 8px;
  }

  &__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;

    &.danger {
      background: #d54941;
    }

    &.warn {
      background: #ed7b2f;
    }

    &.ok {
      background: #00a870;
    }
  }

  &__name {
    font-weight: 600;
  }

  &__en {
    color: var(--td-text-color-placeholder);
    font-size: 11px;
  }

  &__unit {
    padding: 0 6px;
    color: var(--td-brand-color);
    font-size: 11px;
    background: var(--brand-color-light, #f2f3ff);
    border-radius: 3px;
  }

  svg {
    display: block;
    width: 100%;
    height: 160px;
  }

  &__axis {
    display: flex;
    justify-content: space-between;
    color: var(--td-text-color-placeholder);
    font-size: 11px;
  }

  &__stats {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    padding-top: 8px;
    margin-top: 6px;
    border-top: 1px solid var(--td-component-border);
    color: var(--td-text-color-secondary);
    font-size: 12px;

    b.danger {
      color: #d54941;
    }

    b.warn {
      color: #ed7b2f;
    }
  }

  &__warn {
    flex: 0 0 100%;
    color: #ed7b2f;
  }
}

.latest-block {
  margin-top: 6px;
}

.detail-toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 10px;
}

// 指标选择弹层
.metric-select {
  max-height: 560px;
  padding: 14px 16px;
  overflow-y: auto;

  &__head {
    display: flex;
    gap: 14px;
    align-items: center;
    margin-bottom: 10px;
  }

  &__count {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__groups {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px 20px;
  }

  &__group-name {
    margin: 8px 0 4px;
    color: var(--td-brand-color);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  &__items {
    display: flex;
    flex-direction: column;
  }

  &__item {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 3px 0;
    font-size: 13px;
    cursor: pointer;

    span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }

  &__foot {
    padding-top: 12px;
    margin-top: 8px;
    border-top: 1px solid var(--td-component-border);
  }
}
</style>
