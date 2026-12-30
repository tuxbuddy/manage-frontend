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
        <el-select v-model="agentId" data-testid="monitor-node" style="width: 240px" clearable placeholder="全部节点（项目聚合）" @change="onAgentChange">
          <el-option v-for="agent in agents" :key="agent.id" :value="agent.id"
            :label="`${agent.hostname || agent.ip}（${agent.ip}）`"/>
        </el-select>
        <el-radio-group v-model="range"  @change="query">
          <el-radio-button v-for="item in rangeOptions" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button>
        </el-radio-group>
        <!-- 指标多选弹层（复刻 metric-select） -->
        <el-popover v-model:visible="metricPopupVisible" trigger="click" placement="bottom-start" :width="960" popper-style="padding: 12px">
          <div class="metric-select">
              <div class="metric-select__head">
                <el-checkbox :checked="allChecked" :indeterminate="someChecked" @change="toggleAll">全选</el-checkbox>
                <span class="metric-select__count">选中 {{ metrics.length }} 个</span>
                <el-button v-if="metrics.length" text type="primary" @click="metrics = []">取消全选</el-button>
                <el-input v-model="metricKeyword" clearable placeholder="搜索指标（中英文）" style="width: 220px">
                  <template #suffix><MIcon name="search"/></template>
                </el-input>
              </div>
              <div class="metric-select__groups">
                <el-empty v-if="metricGroups.length === 0" size="small" description="暂无可选指标（当前筛选下没有匹配的指标，或节点尚未上报指标元数据）"/>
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
                <el-space :size="10">
                  <el-button plain @click="selectWholeMachine">整机指标</el-button>
                  <el-button plain @click="saveFavorite">保存为收藏</el-button>
                  <el-button v-if="isSuperAdmin" plain @click="openMeta">指标元数据</el-button>
                  <el-button type="primary" @click="query(true)">查询</el-button>
                </el-space>
              </div>
            </div>
          <template #reference>
            <el-button plain style="width: 220px">
              {{ metrics.length ? `已选 ${metrics.length} 项指标` : '选择指标' }}
              <MIcon name="chevron-down" style="margin-left: 6px" />
            </el-button>
          </template>
        </el-popover>
        <el-button type="primary" @click="query(true)">
          <template #icon><MIcon name="search"/></template>
          查询
        </el-button>
        <div class="portrait-filter__right">
          <span>自动刷新</span>
          <el-switch v-model="autoRefresh" @change="onAutoRefreshChange"/>
          <span class="portrait-filter__hint">30s</span>
          <el-tooltip content="恢复上次保存的指标选择（未保存过则回到默认指标）">
            <el-button plain size="small" @click="restoreFavorite()">恢复已存指标</el-button>
          </el-tooltip>
        </div>
      </div>
      <div class="portrait-filter__summary">
        <span v-if="currentAgentLabel" class="portrait-ip">{{ currentAgentLabel }}</span>
        <span>查询范围：最近 {{ rangeLabel }} · {{ metrics.length }} 项指标</span>
        <span v-if="coverage">实际覆盖 {{ formatTime(coverage.from, 'm') }} ~ {{ formatTime(coverage.to, 'm') }}</span>
        <span v-if="coverageShort" class="portrait-filter__warn">
          采样覆盖 {{ coverageShortText }}，短于查询窗口
        </span>
        <span v-else-if="coverageGap" class="portrait-filter__warn">
          查询区间内部分时段缺少采样
        </span>
        <span v-if="lastRefreshAt">最近刷新 {{ lastRefreshAt }}</span>
      </div>
    </div>

    <div class="portrait-body">
      <div class="portrait-main">
        <host-metric-queue
          v-if="queueAgentId"
          :project-id="projectId"
          :agent-id="queueAgentId"
          :revision="queueRevision"
        />
        <!-- KPI 概览条 -->
        <div v-if="kpiCards.length" class="kpi-grid">
          <div v-for="item in kpiCards" :key="item.metric" class="kpi-card" @click="scrollToMetric(item.metric)">
            <div class="kpi-card__bar" :style="{ background: item.color }" />
            <div class="kpi-card__body">
              <div class="kpi-card__head">
                <span class="kpi-card__label">{{ item.label }}</span>
                <el-tag :type="item.badgeTheme" size="small" light>{{ item.badge }}</el-tag>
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

        <div v-loading="loading">
          <el-empty v-if="!loading && !latestFailed && !invalidLatest && !latestRows.length && series.length === 0" description="该指标在当前周期暂无上报数据（主机离线或未开启指标上报）"/>
          <template v-else>
            <!-- 分组图卡 -->
            <div v-for="group in groupedSeries" :key="group.name" class="chart-group" :id="`group-${group.id}`">
              <div class="chart-group__title">{{ group.name }}<span>（{{ group.items.length }}）</span></div>
              <div class="chart-grid">
                <metric-chart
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
                </metric-chart>
              </div>
            </div>

            <card-info card-title="最新值" class="latest-block">
              <template #title-extra>
                <span class="portrait-filter__hint">{{ agentId ? '当前节点快照' : '项目聚合（各指标序列末点）' }}</span>
              </template>
              <div v-if="latestFailed || invalidLatest || missingRates" role="status" class="snapshot-notice" data-testid="snapshot-notice">
                <span v-if="latestFailed">最新值加载失败，请重新查询。</span>
                <span v-if="invalidLatest">有 {{ invalidLatest }} 条快照的时间、数值或节点信息无效，已隐藏。请核对服务版本与存量迁移。</span>
                <span v-if="missingRates">有 {{ missingRates }} 项计数器无法核实同来源速率，当前值显示为「-」，原始值保留累计字节。</span>
              </div>
              <metric-readings data-testid="monitor-snapshot" :aria-busy="loading" :rows="latestRows" />
            </card-info>
          </template>
        </div>

        <!-- 系统瓶颈分布（epic #17 §十 层 2）：按主机窗口最高占用分档 + 偏高主机排行。
             与 KPI「最热主机」同一次拉取（loadHotHosts），阈值与 KPI 徽标同源（metricLevel）；
             节点筛选与页面全局筛选联动：单机模式只统计当前主机，未选节点时统计全项目。
             无采样 / 加载失败 / 部分失败分别如实展示，不把「无采样」渲染成「无瓶颈」，
             也不把「接口失败」伪装成「无采样」。 -->
        <div class="chart-group" id="group-bottleneck">
          <div class="chart-group__title">
            系统瓶颈分布<span>（最近 1 小时 · {{ agentId ? '当前主机' : '全项目主机' }}按最高占用分档）</span>
          </div>
          <div v-loading="bottleneckLoading">
            <el-alert
              v-if="bottleneckError"
              type="error"
              class="kernel-alert"
              title="系统瓶颈分布加载失败，请稍后重试或检查服务状态。"/>
            <template v-else>
              <el-alert
                v-if="bottleneckPartialError.length"
                type="warning"
                class="kernel-alert"
                :title="`部分资源指标加载失败（${bottleneckPartialError.join('、')}），分档仅包含成功加载的资源。`"/>
              <el-alert
                v-if="bottleneckRows.length && bottleneckNoDataLabels.length"
                class="kernel-alert"
                :title="`${bottleneckNoDataLabels.join('、')} 在窗口内无采样数据——这不代表没有瓶颈。`"/>
              <div v-if="bottleneckRows.length" class="bottleneck-list">
                <div v-for="row in bottleneckRows" :key="row.metric" class="bottleneck-item">
                  <div class="bottleneck-item__head">
                    <span class="bottleneck-item__name">{{ row.label }}</span>
                    <span class="bottleneck-item__total" :title="bottleneckCoverageTitle(row)">
                      <template v-if="!agentId && row.total < agents.length">{{ row.total }} / {{ agents.length }} 台有采样</template>
                      <template v-else>{{ row.total }} 台主机</template>
                    </span>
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
                  <div v-if="row.top.length || row.topHidden" class="bottleneck-item__top">
                    <span
                      v-for="host in row.top"
                      :key="host.agentId"
                      class="bottleneck-chip"
                      :class="`is-${metricLevel(row.metric, host.value)}`"
                      :title="`${host.host} 最高 ${host.value.toFixed(1)}%`"
                    >
                      {{ host.host }} {{ host.value.toFixed(1) }}%
                    </span>
                    <span
                      v-if="row.topHidden"
                      class="bottleneck-chip is-more"
                      :title="`另有 ${row.topHidden} 台偏高及以上主机未展开`"
                    >
                      +{{ row.topHidden }} 台
                    </span>
                  </div>
                </div>
              </div>
              <el-empty
                v-else-if="!bottleneckLoading"
                :description="bottleneckEmptyTitle"/>
            </template>
          </div>
        </div>

        <!-- 内核观测（issue #5）：延迟直方图 + 内核事件时间线 + 按需诊断入口。
             时间窗与节点复用页面全局筛选（range / agent），与整机指标联动；
             证据质量对齐 Evidence Contract——无数据 / 不支持 / 过期补发必须
             如实标注，绝不渲染成 0 值柱或 0 值平线。 -->
        <div class="chart-group" id="group-kernel-hist">
          <div class="chart-group__title kernel-heading">
            <div>延迟直方图<span>（{{ histogramNotice ? '待筛选' : kernelDistributions.length }}）</span></div>
            <histogram-filter v-model="kernelLabelFilter" @apply="loadKernel()" />
          </div>
          <el-alert v-if="histogramNotice" :title="histogramNotice" type="info" :closable="false"
            class="kernel-alert" data-testid="histogram-filter-notice" />
          <el-alert
            v-else-if="kernelError"
            type="error"
            class="kernel-alert"
            title="延迟直方图加载失败，请稍后重试或检查节点 bpf-sensor 状态。"/>
          <el-alert
            v-else-if="!kernelLoading && kernelDistributions.length === 0"
            class="kernel-alert"
            title="窗口内暂无直方图数据——节点可能未启用 eBPF 采集或内核不支持对应探针；这不代表延迟为 0。"/>
          <div v-else class="chart-grid">
            <histogram-chart
              v-for="card in kernelCards"
              :key="card.kind"
              :title="card.title"
              :kind="card.kind"
              :unit="card.unit"
              :bars="card.bars"
              :p50="card.p50"
              :p95="card.p95"
              :p99="card.p99"
              :granularity="card.granularity"
              :truncated="card.truncated"
              :incomplete-samples="card.incompleteSamples"
              :legacy-rollup="card.legacyRollup"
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
            <el-select
              v-model="kernelEventSeverity"
              size="small"
              style="width: 110px"
              :options="KERNEL_EVENT_SEVERITY_OPTIONS"
              @change="loadKernel()"/>
            <el-select
              v-model="kernelEventKind"
              size="small"
              style="width: 172px"
              :options="KERNEL_EVENT_KIND_OPTIONS"
              filterable
              @change="loadKernel()"/>
            <el-select
              v-model="kernelEventQuality"
              size="small"
              style="width: 128px"
              :options="KERNEL_EVENT_QUALITY_OPTIONS"
              @change="loadKernel()"/>
            <span class="kernel-events-toolbar__hint">时间窗跟随页面全局时间范围（{{ rangeLabel }}），随查询 30s 自动刷新</span>
          </div>
          <el-alert
            v-if="kernelEventsError"
            type="error"
            class="kernel-alert"
            title="内核事件加载失败，请稍后重试或检查节点 bpf-sensor 状态。"/>
          <template v-else>
            <el-alert
              v-if="kernelDegradedNotice"
              type="warning"
              class="kernel-alert"
              :title="kernelDegradedNotice"/>
            <el-alert
              v-else-if="!kernelLoading && kernelEvents.length === 0"
              class="kernel-alert"
              title="窗口内暂无内核事件上报。无事件不代表无异常——仅表示该时段没有事件进入摄取链路。"/>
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
                    <MIcon :name="severityIcon(row.severity)"/>
                  </span>
                  <div class="kernel-timeline__body">
                    <div class="kernel-timeline__head">
                      <MIcon :name="kindIcon(row.kind)" class="kernel-timeline__kind-icon"/>
                      <span class="kernel-timeline__kind">{{ kernelKindLabel(row.kind) }}</span>
                      <code class="kernel-timeline__raw">{{ row.kind }}</code>
                      <el-tag :type="severityTagTheme(row.severity)" effect="light" size="small">
                        {{ KERNEL_SEVERITY_LABEL[row.severity] || row.severity }}
                      </el-tag>
                      <el-tag v-if="row.quality !== 'valid'" :type="qualityTagTheme(row.quality)" effect="light" size="small">
                        {{ KERNEL_QUALITY_LABEL[row.quality] || row.quality }}
                      </el-tag>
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
          <el-space :size="8">
            <el-tooltip
              :content="agentId ? '选择模板并确认审批后发起诊断' : '请先在顶部选择目标节点（诊断按节点发起）'"
              :disabled="!!agentId">
              <span>
                <el-button
                  size="small"
                  plain
                  :disabled="!agentId"
                  @click="diagDialogVisible = true">
                  <template #icon><MIcon name="precise-monitor"/></template>
                  发起诊断
                </el-button>
              </span>
            </el-tooltip>
            <el-button size="small" text type="primary" @click="goOperations">前往运维任务</el-button>
          </el-space>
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
    <el-dialog v-model="metaVisible" title="指标元数据"  width="780px">
      <div class="detail-toolbar">
        <el-input v-model="metaForm.metrics_name" placeholder="指标名，如 cpu_usage" style="width: 200px"/>
        <el-input v-model="metaForm.metrics_ch_name" placeholder="中文名" style="width: 160px"/>
        <el-input v-model="metaForm.unit" placeholder="单位" style="width: 100px"/>
        <el-input v-model="metaForm.description" placeholder="描述" style="width: 220px"/>
        <el-button type="primary" :loading="metaSaving" @click="saveMeta">保存</el-button>
      </div>
      <MTable row-key="id" size="small" :data="metaRows" :columns="metaColumns">
        <template #meta_action="{ row }">
          <el-link underline="never" type="primary" @click="editMeta(row)">编辑</el-link>
        </template>
      </MTable>
    </el-dialog>

    <!-- 内核事件详情抽屉（与工作台共用一套实现；issue #11 携带项目作用域用于诊断创建） -->
    <kernel-event-drawer
      v-model:visible="kernelEventDrawerVisible"
      :event="currentKernelEvent"
      :project-id="projectId"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { notifyError } from '@/manage/notify';
import { ElMessage as MessagePlugin } from 'element-plus';
import { publishPageSelection } from '@/manage/pageContext';
import { usePolling } from '@/manage/usePolling';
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
  mergeMetricChunks,
  metricDisplayGroup,
  metricDisplayName,
  summarizePoints,
  latestCounterValue,
} from '@/pages/manage/utils/metric-format';
import { planCounterChunks } from '@/pages/manage/utils/metric-chunks';
import { fetchAllPages } from '@/manage/fetchAll';
import {
  RESOURCE_LEVEL_LABEL,
  RESOURCE_LEVEL_THEME,
  isUsageMetric,
  metricLevel,
  summarizeHotHosts,
  type BottleneckRow,
  type HotHostMetricInput,
} from '@/pages/manage/utils/bottleneck';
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
  validHistogramLabels,
} from '@/pages/manage/utils/kernel-observability';
import MetricReadings from '@/pages/manage/components/MetricReadings.vue';
import MetricChart from '@/pages/manage/components/MetricChart.vue';
import HistogramChart from '@/pages/manage/components/HistogramChart.vue';
import HistogramFilter from '@/pages/manage/components/HistogramFilter.vue';
import HostMetricQueue from '@/pages/manage/components/HostMetricQueue.vue';
import KernelEventDrawer from '@/pages/manage/components/KernelEventDrawer.vue';
import DiagnosisDialog from '@/pages/manage/components/DiagnosisDialog.vue';
import { useProjectScope } from '@/manage/projectScope';
import CardInfo from '@/manage/components/CardInfo.vue';

defineOptions({ name: 'ManageMonitoring' });

const router = useRouter();
const route = useRoute();
const { projectId, bindScope } = useProjectScope();

const agents = ref<Agent[]>([]);
const agentId = ref<number>();
const queueRevision = ref(0);
const queueAgentId = computed(() => agents.value.find(
  (agent) => agent.id === agentId.value && agent.project_id === projectId.value,
)?.id);
const metrics = ref<string[]>([]);
const metricNames = ref<string[]>([]);
const range = ref('1h');
// 展示用采样序列：瞬时指标为服务端聚合序列，累计计数器为按节点差分后的速率序列。
const samplesByMetric = ref<Record<string, MetricSample[]>>({});
// 各指标原始采样点数，用于判断采样点是否足以计算速率。
const rawCounts = ref<Record<string, number>>({});
// 「最新值」表格数据源：单节点模式为节点快照，聚合模式由各指标序列末点回填。
const latestRaw = ref<MetricSample[]>([]);
const latestRates = ref(new Map<string, number>());
const invalidLatest = ref(0);
const latestFailed = ref(false);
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
const metricKeyword = ref('');
const activeGroup = ref('');
// 各指标占用最高的主机（最近 1 小时）：项目平均值会掩盖单台高负载。
const hotHosts = ref<Record<string, { host: string; value: number }>>({});

// ==================== 系统瓶颈分布（epic #17 §十 层 2） ====================
// 按主机窗口最高占用分档（阈值与 KPI 徽标同源：metricLevel ≥90 高危、≥70 偏高），
// 数据与「最热主机」同源（loadHotHosts 同一次拉取），无新增后端接口。
// 纯计算（分档/排行/无采样判定）在 utils/bottleneck.ts，单测覆盖边界与重名主机。
const bottleneckRows = ref<BottleneckRow[]>([]);
/** 至少一个资源偏高及以上的唯一主机数（右侧锚点计数）。 */
const bottleneckFlagged = ref(0);
// 首次进入先置 true：数据未回时不闪「无数据」空态；无项目作用域时查询不发起，保持不谎报。
const bottleneckLoading = ref(true);
/** 三项资源全部加载失败：展示错误态，不能伪装成「无采样」。 */
const bottleneckError = ref(false);
/** 部分资源加载失败时的指标名称列表。 */
const bottleneckPartialError = ref<string[]>([]);
/** 成功加载但窗口内无采样的资源名称（有其它分档行时提示）。 */
const bottleneckNoDataLabels = ref<string[]>([]);

let hotHostsRequestSeq = 0;

const bottleneckEmptyTitle = computed(() =>
  agentId.value ? '当前主机最近 1 小时无 cpu/mem/disk 采样数据' : '最近 1 小时无 cpu/mem/disk 采样数据',
);

function bottleneckCoverageTitle(row: BottleneckRow): string {
  if (agentId.value || row.total >= agents.value.length) return `${row.total} 台主机窗口内有采样`;
  return `项目共 ${agents.value.length} 台节点，${agents.value.length - row.total} 台窗口内无采样`;
}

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
// 首屏查询前保持加载态，避免先闪一下「暂无直方图/事件」再被数据替换。
const kernelLoading = ref(true);
const kernelError = ref(false);
const kernelEventsError = ref(false);
// 标签过滤（k=v,k2=v2，作用于直方图摘要行）；时间窗复用页面全局 range。
const kernelLabelFilter = ref('');
const lastHistogramLabel = ref('');
const histogramNotice = computed(() => {
  const draft = kernelLabelFilter.value.trim();
  if (!validHistogramLabels(draft)) return '请填写键=值，多组标签用逗号分隔。';
  if (draft !== lastHistogramLabel.value) return kernelLoading.value ? '正在查询直方图' : '条件已更改，请按回车或点击筛选。';
  return '';
});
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
    granularity: dist.granularity,
    truncated: dist.truncated,
    incompleteSamples: dist.incomplete_samples,
    legacyRollup: dist.legacy_rollup,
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

const series = computed(() => {
  const items = metrics.value
    .map((metric, index) => {
      const samples = samplesByMetric.value[metric] || [];
      const rawCount = rawCounts.value[metric] || 0;
      const values = samples.map((item) => item.value);
      const max = values.length ? Math.max(...values) : 0;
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

// 服务端降采样时间桶宽度（与查询参数一致）。
function bucketStep() {
  return Math.max(30, Math.floor(rangeSeconds() / 240));
}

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

// 只提示可观察到的覆盖范围。节点上线时间、断采和查询截断都可能导致覆盖不足。
const coverageShort = computed(() => {
  if (!coverage.value) return false;
  return coverage.value.to - coverage.value.from < rangeSeconds() * 0.9;
});

const coverageShortText = computed(() => {
  if (!coverage.value) return '';
  const hours = (coverage.value.to - coverage.value.from) / 3600;
  if (hours < 1 / 60) return '不足 1 分钟';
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
    let badge = '当前';
    let badgeTheme: 'success' | 'warning' | 'danger' | 'primary' = 'primary';
    const value = Number(item.samples[item.samples.length - 1]?.value || 0);
    // 占用率类指标与瓶颈分布共用同一分档口径，避免 KPI 说偏高而分布计为正常。
    if (isUsageMetric(item.metric)) {
      const level = metricLevel(item.metric, value);
      badge = RESOURCE_LEVEL_LABEL[level];
      badgeTheme = RESOURCE_LEVEL_THEME[level];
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
    const counter = isCounterMetric(row.metric);
    const current = agentId.value && counter ? latestRates.value.get(row.metric) : row.value;
    const view = formatMetricValue(row.metric, current ?? Number.NaN);
    // 项目视图是聚合结果，不能反推累计字节。节点视图始终保留快照中的原始量。
    const raw = !agentId.value && counter ? '-' : formatMetricRawCell(row.metric, row.value, view.unit);
    return {
      ...row,
      row_key: row.metric,
      label_display: metricLabel(row.metric),
      unit_display: view.unit,
      value_display: view.text,
      raw_display: raw,
      ts_display: formatTime(row.ts),
    };
  }),
);
const missingRates = computed(() => agentId.value
  ? latestRaw.value.filter((row) => isCounterMetric(row.metric) && !latestRates.value.has(row.metric)).length
  : 0);

// 直方图 + 事件一次拉取；时间窗复用页面 range，节点复用 agent 筛选。
// 请求序号防乱序：快速切节点/时间范围时，旧响应不得覆盖新选择。
let kernelRequestSeq = 0;
async function loadKernel(silent = false) {
  if (!projectId.value) return;
  kernelRequestSeq += 1;
  const requestId = kernelRequestSeq;
  if (!silent) kernelLoading.value = true;
  const to = Math.floor(Date.now() / 1000);
  const from = to - rangeSeconds();
  const label = kernelLabelFilter.value.trim();
  try {
    const results = await Promise.allSettled([
      validHistogramLabels(label) ? bpfApi.histograms(projectId.value, {
        agent_id: agentId.value || undefined,
        label: label || undefined,
        from,
        to,
        limit: 500,
      }) : Promise.resolve({ list: [] }),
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
    if (requestId !== kernelRequestSeq) return;
    lastHistogramLabel.value = label;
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
  } finally {
    if (requestId === kernelRequestSeq) kernelLoading.value = false;
  }
}

function pickDefaultMetrics() {
  const available = wholeMachineMetrics.filter((name) => metricNames.value.includes(name));
  if (available.length) return available.slice(0, 8);
  return metricNames.value.slice(0, 4);
}

let scopeVersion = 0;
let projectVersion = 0;
let scopeReady = false;
let metricsRequestSeq = 0;
let latestRequestSeq = 0;
// in-flight 守卫（issue #22）：旧版请求序号只丢弃过期响应、不阻止重叠，
// 自动刷新上一轮未完成时新一轮会叠上去占满指标读并发闸；这里进行中就
// 合并本轮，结束后补跑一次，保证最新筛选不丢。
let metricsInFlight = false;
let metricsReloadQueued = false;

// gauge 序列不再分片（issue #22）：服务端聚合已是下推 SQL
// （manage-service internal/app/metric/service.go Aggregate，#69），
// 「单次最多读 1 万行原始采样点」的旧限制已不存在——窗口内样本全部参与
// 聚合，仅当桶数超过 dao.MaxAggregateBuckets(20000) 才截断且显式带
// truncated 标志（24h/60s 才 1440 桶）。一个指标一个请求覆盖整个窗口，
// 7d 范围一次 query 的 /metrics/series 请求数 = 指标个数。
async function fetchGaugeSeries(
  metric: string,
  from: number,
  to: number,
  step: number,
): Promise<Array<{ bucket: number; avg: number }>> {
  const result = await metricMetaApi.series(projectId.value, {
    agent_id: agentId.value || undefined,
    metric,
    from,
    to,
    step,
    agg: 'avg',
  });
  return result.list || [];
}

// 原始采样点接口单次最多返回 10000 条（超出后按时间倒序截断，最早的数据会被丢掉），
// 因此长窗口按时间切片分批拉取，保证 6h/24h 窗口能覆盖完整区间。
const COUNTER_QUERY_LIMIT = 10000;
// 每片时长（秒）：单片原始采样点控制在万条以内。
const COUNTER_CHUNK_SECONDS = 7200;
// 切片数量上限：更长的窗口不再继续切片，避免请求风暴（此时覆盖区间会被截断）。
const COUNTER_MAX_CHUNKS = 12;
const counterChunkCache = new Map<string, CounterChunkEntry>();

function counterChunkKey(metric: string, agentId: number | undefined, start: number, end: number): string {
  return `${metric}|${agentId ?? 0}|${start}|${end}`;
}

function pruneCounterCache(minEnd: number) {
  counterChunkCache.forEach((entry, key) => {
    if (entry.end <= minEnd) counterChunkCache.delete(key);
  });
  // 兜底：切范围/切节点等场景下键整体失配时防止缓存无界增长
  if (counterChunkCache.size > 400) counterChunkCache.clear();
}

async function fetchCounterSamples(metric: string, from: number, to: number): Promise<MetricSample[]> {
  const agent = agentId.value || undefined;
  const version = scopeVersion;
  const plans = planCounterChunks(from, to, COUNTER_CHUNK_SECONDS, COUNTER_MAX_CHUNKS);
  const tasks = plans.map(({ start, end }) => {
    const key = counterChunkKey(metric, agent, start, end);
    const cached = counterChunkCache.get(key);
    if (cached) return Promise.resolve(cached.samples);
    return metricApi
      .query(projectId.value, {
        agent_id: agent,
        metric,
        // 每片额外向前取一段预热历史，保证片首的采样点也能配到同源前驱
        from: start - COUNTER_WARMUP_SECONDS,
        to: end,
        limit: COUNTER_QUERY_LIMIT,
      })
      .then((result) => {
        const samples = result.list || [];
        if (version === scopeVersion) counterChunkCache.set(key, { agentId: agent, start, end, samples });
        return samples;
      });
  });
  const lists = await Promise.all(tasks);
  // 已滑出窗口的旧分片（栅格迁移后的残留）不再可能命中，顺手清掉
  if (version === scopeVersion) pruneCounterCache(plans[0]?.start ?? 0);
  return mergeMetricChunks(lists);
}

// 单节点模式下图表未选中的累计计数器没有序列可差分，按指标补一次窄窗口原始采样换算速率。
function clearSnapshot() {
  latestRaw.value = [];
  latestRates.value = new Map();
  invalidLatest.value = 0;
  latestFailed.value = false;
}

async function refreshLatest(agentID: number | undefined, to: number, counters: Map<string, MetricSample[]>) {
  latestRequestSeq += 1;
  const requestId = latestRequestSeq;
  if (!agentID) {
    clearSnapshot();
    latestRaw.value = latestRowsFromSeries(series.value);
    return;
  }
  const latestData = await metricApi.latest(agentID);
  if (requestId !== latestRequestSeq) return;
  const rows = latestData.list;
  const totals = rows.filter((row) => isCounterMetric(row.metric));
  // 已选计数器复用原始采样，不能把分桶均值或累计字节当成当前速率。
  const missing = totals.filter((row) => !counters.has(row.metric));
  const extra = await Promise.allSettled(missing.map(({ metric }) =>
    metricApi.query(projectId.value, {
      agent_id: agentID, metric, from: to - 900 - COUNTER_WARMUP_SECONDS, to, limit: 2000,
    }),
  ));
  if (requestId !== latestRequestSeq) return;
  extra.forEach((result, index) => {
    if (result.status === 'fulfilled') counters.set(missing[index].metric, result.value.list);
  });
  const rates = new Map<string, number>();
  totals.forEach((row) => {
    const value = latestCounterValue(row, counters.get(row.metric) || []);
    if (value !== undefined) rates.set(row.metric, value);
  });
  latestFailed.value = false;
  invalidLatest.value = latestData.rejected;
  latestRates.value = rates;
  latestRaw.value = rows;
}

async function runMetricsQuery() {
  if (!projectId.value) return;
  metricsRequestSeq += 1;
  const requestId = metricsRequestSeq;
  if (metrics.value.length === 0) {
    latestRequestSeq += 1;
    samplesByMetric.value = {};
    rawCounts.value = {};
    clearSnapshot();
    loading.value = false;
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
    if (requestId !== metricsRequestSeq) return;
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
    await refreshLatest(agentId.value, to, new Map(counterMetrics.map((metric, index) => [metric, rawResults[index]])));
  } catch (error: any) {
    if (requestId !== metricsRequestSeq) return;
    clearSnapshot();
    latestFailed.value = true;
    notifyError(error, '加载指标失败');
  } finally {
    if (requestId === metricsRequestSeq) loading.value = false;
  }
}

async function loadMetrics() {
  if (!projectId.value) return;
  if (metricsInFlight) {
    metricsReloadQueued = true;
    return;
  }
  const version = scopeVersion;
  metricsInFlight = true;
  try {
    await runMetricsQuery();
  } finally {
    if (version === scopeVersion) {
      metricsInFlight = false;
      if (metricsReloadQueued) {
        metricsReloadQueued = false;
        loadMetrics();
      }
    }
  }
}

// 最热主机与序列查询重叠同一批指标、同一窗口（issue #22）：
// 自动刷新下降频到 60s 一次，手动查询/切节点才强制重取。
const HOT_HOSTS_MIN_INTERVAL_MS = 60000;
let hotHostsLastAt = 0;
let hotHostsInFlight = false;
let hotHostsReloadQueued = false;

// 最热主机：一次拉取最近一小时的原始点（未选节点时为全项目，选了节点时只取该主机），
// 按主机聚合出占用最高的那台，避免为每台主机各发一次请求。
// 同一份数据顺带产出「系统瓶颈分布」（epic #17 §十 层 2）：
// 每资源按主机窗口最高值分档计数 + 偏高主机排行；口径与 KPI「最热主机」一致。
const HOT_METRICS = ['cpu_usage', 'mem_usage', 'disk_usage'];

async function runHotHostsQuery(to: number): Promise<void> {
  const from = to - 3600;
  hotHostsRequestSeq += 1;
  const requestId = hotHostsRequestSeq;
  const singleHost = !!agentId.value;
  bottleneckLoading.value = true;
  bottleneckError.value = false;
  bottleneckPartialError.value = [];
  bottleneckNoDataLabels.value = [];
  try {
    // 三项资源独立结算：部分失败仍展示成功项，并显式提示失败的资源；
    // 只有全部失败才进入错误态，避免把接口错误当成「无采样」。
    const settled = await Promise.allSettled(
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
    if (requestId !== hotHostsRequestSeq) return;
    const inputs: HotHostMetricInput[] = [];
    const failedLabels: string[] = [];
    settled.forEach((result, index) => {
      const metric = HOT_METRICS[index];
      if (result.status === 'fulfilled') {
        inputs.push({ metric, label: metricLabel(metric), samples: result.value });
      } else {
        failedLabels.push(metricLabel(metric));
      }
    });
    if (inputs.length === 0) {
      hotHosts.value = {};
      bottleneckRows.value = [];
      bottleneckFlagged.value = 0;
      bottleneckNoDataLabels.value = [];
      bottleneckPartialError.value = [];
      bottleneckError.value = true;
      return;
    }
    const summary = summarizeHotHosts(inputs, agents.value, { singleHost });
    hotHosts.value = summary.hotHosts;
    bottleneckRows.value = summary.rows;
    bottleneckFlagged.value = summary.flagged;
    bottleneckNoDataLabels.value = summary.noDataLabels;
    bottleneckPartialError.value = failedLabels;
    bottleneckError.value = false;
  } catch {
    if (requestId !== hotHostsRequestSeq) return;
    hotHosts.value = {};
    bottleneckRows.value = [];
    bottleneckFlagged.value = 0;
    bottleneckNoDataLabels.value = [];
    bottleneckPartialError.value = [];
    bottleneckError.value = true;
  } finally {
    if (requestId === hotHostsRequestSeq) bottleneckLoading.value = false;
  }
}

async function loadHotHosts(to: number, force = false): Promise<void> {
  if (!force && Date.now() - hotHostsLastAt < HOT_HOSTS_MIN_INTERVAL_MS) return;
  if (hotHostsInFlight) {
    hotHostsReloadQueued = true;
    return;
  }
  const version = scopeVersion;
  hotHostsInFlight = true;
  try {
    await runHotHostsQuery(to);
    if (version === scopeVersion) hotHostsLastAt = Date.now();
  } finally {
    if (version === scopeVersion) {
      hotHostsInFlight = false;
      if (hotHostsReloadQueued) {
        hotHostsReloadQueued = false;
        loadHotHosts(Math.floor(Date.now() / 1000), true);
      }
    }
  }
}

// 全局查询入口：整机指标与内核观测共用（时间范围 / 节点筛选 / 查询按钮 /
// 自动刷新都走这里），保证「时间范围切换与全局时间选择器联动」。
// 瓶颈分布/最热主机与所选指标无关（固定 HOT_METRICS），随查询一并刷新，
// 避免清空指标选择后分布区停在旧数据。
async function query(forceHotHosts = false) {
  queueRevision.value += 1;
  // 指标选择弹层里的「查询 / 整机指标」也走这里：发起查询即收起弹层，避免遮挡刚刷新的图表。
  metricPopupVisible.value = false;
  if (!projectId.value) {
    // 无项目作用域时不发起查询：如实结束加载态，分布区显示空态而非永久占位；
    // 同时作废在途请求，避免旧响应在无作用域/切项目后回填。
    hotHostsRequestSeq += 1;
    kernelRequestSeq += 1;
    metricsRequestSeq += 1;
    latestRequestSeq += 1;
    bottleneckLoading.value = false;
    bottleneckError.value = false;
    bottleneckPartialError.value = [];
    bottleneckNoDataLabels.value = [];
    bottleneckRows.value = [];
    bottleneckFlagged.value = 0;
    kernelLoading.value = false;
    return;
  }
  const to = Math.floor(Date.now() / 1000);
  await Promise.all([loadMetrics(), loadKernel(), loadHotHosts(to, forceHotHosts)]);
}

function selectWholeMachine() {
  metrics.value = pickDefaultMetrics();
  query();
}

function onAgentChange() {
  if (agentId.value && metrics.value.length === 0) {
    metrics.value = pickDefaultMetrics();
  }
  // 切节点影响最热主机的统计口径，强制重取（绕过 60s 降频）。
  query(true);
}

// 30s 自动刷新改 usePolling（issue #22 同款收敛）：隐藏暂停、恢复可见补拉。
const autoRefreshPoller = usePolling(() => query(false), { interval: 30000, immediate: false });

function onAutoRefreshChange(enabled: boolean) {
  if (enabled) autoRefreshPoller.start();
  else autoRefreshPoller.stop();
}

const favoriteKey = computed(() => `monitor:${projectId.value}`);
async function restoreFavorite(quiet = false) {
  const version = projectVersion;
  try {
    const data = await favoriteApi.list();
    if (version !== projectVersion) return;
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
    if (version !== projectVersion) return;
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
  const version = projectVersion;
  // 服务端分页上限 100（issue #24）：按 100/页循环取全量，
  // 节点下拉与「项目共 N 台节点」计数不再被截断。
  const [agentsResult, namesData] = await Promise.all([
    fetchAllPages<Agent>((page, pageSize) => manageApi.listAgents({ page, page_size: pageSize })),
    metricApi.names(projectId.value),
  ]);
  if (version !== projectVersion) return;
  agents.value = agentsResult.items.filter((item) => item.project_id === projectId.value);
  if (agentsResult.capped) MessagePlugin.warning(`节点超过 ${agentsResult.items.length} 台，节点计数与下拉不完整`);
  metricNames.value = namesData.list || [];
  try {
    const metaData = await metricMetaApi.meta();
    if (version !== projectVersion) return;
    const map: Record<string, MetricMeta> = {};
    (metaData.list || []).forEach((item) => { map[item.metrics_name] = item; });
    metaByName.value = map;
  } catch {
    if (version !== projectVersion) return;
    metaByName.value = {};
  }
  if (metrics.value.length === 0) {
    await restoreFavorite(true);
  }
  if (version === projectVersion) await query();
}

// counter 分片缓存（issue #22）：原始点接口的 1 万行上限仍然存在，分片保留；
// 但原始采样点不可变，已完成的历史片缓存复用，自动刷新只重取尾部片——
// 分片边界锚定到固定栅格（chunkLength 对齐），窗口整体前移时除尾片外
// 边界不变，缓存才能命中。
interface CounterChunkEntry {
  agentId: number | undefined;
  start: number;
  end: number;
  samples: MetricSample[];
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

// 节点或项目改变时立即撤下旧结果。旧请求结束时也不能结束新节点的加载态。
function resetMonitor() {
  scopeVersion += 1;
  metricsRequestSeq += 1;
  latestRequestSeq += 1;
  hotHostsRequestSeq += 1;
  kernelRequestSeq += 1;
  metricsInFlight = false;
  metricsReloadQueued = false;
  hotHostsInFlight = false;
  hotHostsReloadQueued = false;
  hotHostsLastAt = 0;
  loading.value = false;
  clearSnapshot();
  samplesByMetric.value = {};
  rawCounts.value = {};
  lastRefreshAt.value = '';
  hotHosts.value = {};
  bottleneckRows.value = [];
  bottleneckFlagged.value = 0;
  bottleneckPartialError.value = [];
  bottleneckNoDataLabels.value = [];
  bottleneckError.value = false;
  bottleneckLoading.value = false;
  kernelDistributions.value = [];
  kernelEvents.value = [];
  kernelError.value = false;
  kernelEventsError.value = false;
  kernelLoading.value = false;
  currentKernelEvent.value = null;
  kernelEventDrawerVisible.value = false;
  diagDialogVisible.value = false;
  counterChunkCache.clear();
}
watch(agentId, resetMonitor, { flush: 'sync' });
watch(projectId, () => {
  projectVersion += 1;
  if (agentId.value !== undefined) agentId.value = undefined;
  else resetMonitor();
  agents.value = [];
  metrics.value = [];
  metricNames.value = [];
  metaByName.value = {};
  if (scopeReady && projectId.value) {
    const version = projectVersion;
    loadAgents().catch((error) => {
      if (version === projectVersion) notifyError(error, '切换项目失败');
    });
  }
}, { flush: 'sync' });
onBeforeUnmount(() => {
  scopeReady = false;
  projectVersion += 1;
  resetMonitor();
});

onMounted(async () => {
  try {
    await bindScope();
    scopeReady = true;
    await loadAgents();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
  // 查询未发起（无项目作用域/初始化失败）时结束分布区加载态，不永久转圈。
  bottleneckLoading.value = false;
  kernelLoading.value = false;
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
  &.is-more { color: var(--td-text-color-secondary); background: var(--td-bg-color-component); }
}

// 内核观测（issue #5）：直方图标签过滤、事件工具栏、时间线与按需诊断占位。
.kernel-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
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

.snapshot-notice {
  display: grid;
  gap: 4px;
  margin-bottom: 8px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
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

// Move section navigation above the charts before the main column collapses.
@media (max-width: 1340px) {
  .chart-grid,
  .bottleneck-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1100px) {
  .portrait-filter,
  .portrait-anchor {
    position: static;
  }

  .portrait-body {
    flex-direction: column;
  }

  .portrait-anchor {
    display: flex;
    flex-wrap: wrap;
    order: -1;
    width: 100%;
    gap: 4px 8px;

    &__item {
      gap: 6px;
      margin: 0;
      padding: 6px 8px;
    }
  }

  .portrait-filter__summary,
  .kernel-events-toolbar,
  .kernel-diag,
  .detail-toolbar {
    flex-wrap: wrap;
    gap: 8px;
    overflow-wrap: anywhere;
  }

  .portrait-filter__row > *,
  .kernel-events-toolbar > * {
    max-width: 100%;
  }

  .portrait-filter__right {
    flex-wrap: wrap;
    margin-left: 0;
  }
}

@media (max-width: 800px) {
  .portrait-page {
    padding: 8px;
  }

  .portrait-filter__row {
    gap: 8px;
  }

  .portrait-filter__row :deep(.el-radio-button__inner) {
    padding: 7px 9px;
  }

  .chart-grid,
  .bottleneck-list,
  .kpi-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .kernel-heading {
    flex-direction: column;
    align-items: stretch;

    :deep(.hist-filter) {
      flex-basis: auto;
    }
  }

  .kernel-timeline__item,
  .kernel-timeline__head {
    flex-wrap: wrap;
    overflow-wrap: anywhere;
  }

  .kernel-timeline__time {
    text-align: left;
  }
}
</style>
