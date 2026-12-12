<template>
  <!-- 整机监控面板（对齐原版 osportrait）：
       ① 顶部当前状态概览（CPU / 内存 / 磁盘 / 网络 / 负载，带单位与阈值状态）
       ② 中部按指标分组的多指标趋势图（纵轴刻度 + 单位 + 图例 + 时间轴 + 统计脚注）
       ③ 底部按指标分组的中文明细表（中文名 / 单位 / 换算值 / 原始值，可查看原始采样） -->
  <div class="monitor-panel">
    <div class="monitor-panel__toolbar">
      <t-radio-group v-model="range" variant="default-filled" @change="load">
        <t-radio-button v-for="item in rangeOptions" :key="item.value" :value="item.value">
          {{ item.label }}
        </t-radio-button>
      </t-radio-group>
      <t-popup v-model:visible="metricPopupVisible" trigger="click" placement="bottom-left">
        <template #content>
          <div class="metric-picker">
            <t-checkbox :checked="allChecked" :indeterminate="someChecked" @change="toggleAll">
              全选
            </t-checkbox>
            <span class="metric-picker__count">已选 {{ selectedMetrics.length }} 项</span>
            <t-input v-model="metricKeyword" clearable placeholder="搜索指标" style="width: 180px" />
            <div class="metric-picker__list">
              <label v-for="item in metricOptions" :key="item.value" class="metric-picker__item">
                <input
                  type="checkbox"
                  :checked="selectedMetrics.includes(item.value)"
                  @change="toggleMetric(item.value)"
                />
                <span>{{ item.label }}</span>
              </label>
            </div>
            <div class="metric-picker__foot">
              <t-button size="small" variant="outline" @click="selectCore">整机指标</t-button>
              <t-button size="small" theme="primary" @click="confirmMetrics">确定</t-button>
            </div>
          </div>
        </template>
        <t-button variant="outline" style="width: 210px">
          {{ selectedMetrics.length ? `已选 ${selectedMetrics.length} 项指标` : '选择指标' }}
          <template #suffix><t-icon name="chevron-down" /></template>
        </t-button>
      </t-popup>
      <t-select
        v-model="sourceKey"
        style="width: 220px"
        :options="sourceOptions"
        @change="load"
      />
      <t-button variant="outline" :loading="loading" @click="load">刷新</t-button>
      <span v-if="coverage" class="monitor-panel__coverage">
        实际覆盖 {{ formatTime(coverage.from, 'm') }} ~ {{ formatTime(coverage.to, 'm') }}
      </span>
      <span v-if="sourceCount > 1" class="monitor-panel__hint">
        该主机记录含 {{ sourceCount }} 个上报来源（克隆机混报），已按来源拆分绘制，避免互相穿插形成假尖刺
      </span>
    </div>

    <t-loading :loading="loading" size="small">
      <template v-if="!loading && !overviewCards.length">
        <t-empty title="该主机在当前周期暂无监控数据（确认 agent 已开启 control_plane.enable_metrics）" />
      </template>

      <template v-else>
        <!-- ① 顶部状态概览 -->
        <div class="monitor-overview">
          <div v-for="card in overviewCards" :key="card.key" class="monitor-overview__card">
            <div class="monitor-overview__head">
              <span class="monitor-overview__label">{{ card.label }}</span>
              <t-tag :theme="card.theme" size="small" light>{{ card.badge }}</t-tag>
            </div>
            <div class="monitor-overview__value">
              {{ card.value }}<span class="monitor-overview__unit">{{ card.unit }}</span>
            </div>
            <div class="monitor-overview__sub">{{ card.sub }}</div>
            <svg v-if="card.spark" class="monitor-overview__spark" viewBox="0 0 120 30" preserveAspectRatio="none">
              <polyline :points="card.spark" fill="none" :stroke="card.color" stroke-width="1.5" />
            </svg>
          </div>
        </div>

        <!-- ② 分组趋势图 -->
        <div v-for="group in chartGroups" :key="group.name" class="monitor-group">
          <div class="monitor-group__title">
            {{ group.name }}<span>（{{ group.items.length }}）</span>
          </div>
          <div class="monitor-group__grid">
            <MetricChart
              v-for="item in group.items"
              :key="item.metric"
              :title="item.label"
              :metric="item.metric"
              :unit="item.unit"
              :series="item.series"
              :primary-key="item.primaryKey"
              :format="item.format"
              :stats="item.stats"
              :percent-axis="item.percentAxis"
            />
          </div>
        </div>

        <!-- ③ 分组明细表 -->
        <div v-for="group in tableGroups" :key="`table-${group.name}`" class="monitor-table-group">
          <CardInfo :card-title="group.name">
            <t-table row-key="row_key" size="small" :data="group.rows" :columns="tableColumns">
              <template #value_display="{ row }">
                <span class="monitor-table__value">{{ row.value_display }}</span>
              </template>
              <template #raw_display="{ row }">
                <span class="monitor-table__raw">{{ row.raw_display }}</span>
                <t-link theme="primary" size="small" @click="openRaw(row)">原始采样</t-link>
              </template>
              <template #ts_display="{ row }">{{ row.ts_display }}</template>
            </t-table>
          </CardInfo>
        </div>
      </template>
    </t-loading>

    <!-- 原始采样点查看 -->
    <t-dialog
      v-model:visible="rawVisible"
      :header="`${rawMetricLabel} · 原始采样点${rawRows.length ? `（最近 ${rawRows.length} 条）` : ''}`"
      :footer="false"
      width="720px"
    >
      <t-table row-key="id" size="small" :data="rawRows" :columns="rawColumns">
        <template #ts_display="{ row }">{{ row.ts_display }}</template>
        <template #source_display="{ row }">{{ row.source_display }}</template>
      </t-table>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { metricApi, metricMetaApi, type MetricMeta, type MetricSample } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { CHART_COLORS } from '@/manage/terms';
import {
  chartScale,
  COUNTER_WARMUP_SECONDS,
  formatChartValue,
  formatMetricRaw,
  formatMetricRawCell,
  formatMetricValue,
  groupMetricsByCatalog,
  isCounterMetric,
  metricDisplayGroup,
  metricDisplayName,
  metricDisplayUnit,
  parseSourceTags,
  pickCurrentSource,
  summarizePoints,
  toCounterRates,
  bucketSeriesBySource,
  type SourceSeries,
} from '@/pages/manage/utils/metric-format';
import CardInfo from '@/manage/components/CardInfo.vue';
import MetricChart from './MetricChart.vue';

const props = defineProps<{
  /** 主机（agent）ID。 */
  agentId: number;
  /** 所属项目 ID。 */
  projectId: number;
}>();

const range = ref('1h');
const loading = ref(false);
const metricNames = ref<string[]>([]);
const metaByName = ref<Record<string, MetricMeta>>({});
const selectedMetrics = ref<string[]>([]);
const sourceKey = ref('');
// 各指标按来源拆分后的序列。
const seriesByMetric = ref<Record<string, SourceSeries[]>>({});
// 各指标的原始采样点（用于原始值查看）。
const rawByMetric = ref<Record<string, MetricSample[]>>({});
// 主机最新上报快照。
const latestRows = ref<MetricSample[]>([]);
const rawVisible = ref(false);
const metricPopupVisible = ref(false);
const metricKeyword = ref('');
const rawMetric = ref('');
const rawRows = ref<MetricSample[]>([]);

const rangeOptions = [
  { value: '15m', label: '15分钟' },
  { value: '1h', label: '1小时' },
  { value: '6h', label: '6小时' },
  { value: '24h', label: '24小时' },
];

// 默认展示的核心整机指标（按组取），其余指标可在下拉里追加。
const CORE_METRICS = [
  'cpu_usage', 'load1', 'load5', 'load15',
  'mem_usage', 'mem_used_kb', 'mem_total_kb',
  'disk_usage', 'disk_used_kb', 'disk_total_kb',
  'net_rx_bytes', 'net_tx_bytes',
];

const tableColumns = [
  { colKey: 'label_display', title: '指标名称', width: 180 },
  { colKey: 'metric', title: '原始指标名', width: 150 },
  { colKey: 'unit_display', title: '单位', width: 80 },
  { colKey: 'value_display', title: '当前值', width: 130 },
  { colKey: 'raw_display', title: '原始值', width: 260 },
  { colKey: 'ts_display', title: '采集时间', width: 170 },
];

const rawColumns = [
  { colKey: 'ts_display', title: '采集时间', width: 180 },
  { colKey: 'value_display', title: '原始值', width: 180 },
  { colKey: 'source_display', title: '上报来源', width: 260 },
];

const metricOptions = computed(() => {
  const keyword = metricKeyword.value.trim().toLowerCase();
  return metricNames.value
    .filter((name) => {
      if (!keyword) return true;
      const meta = metaByName.value[name];
      return name.toLowerCase().includes(keyword)
        || metricDisplayName(name, meta?.metrics_ch_name).toLowerCase().includes(keyword);
    })
    .map((name) => ({
      label: `${metricDisplayName(name, metaByName.value[name]?.metrics_ch_name)}（${name}）`,
      value: name,
    }));
});

const allChecked = computed(
  () => metricNames.value.length > 0 && selectedMetrics.value.length === metricNames.value.length,
);
const someChecked = computed(
  () => selectedMetrics.value.length > 0 && !allChecked.value,
);

function toggleMetric(metric: string) {
  if (selectedMetrics.value.includes(metric)) {
    selectedMetrics.value = selectedMetrics.value.filter((item) => item !== metric);
  } else {
    selectedMetrics.value = [...selectedMetrics.value, metric];
  }
}

function toggleAll(checked: boolean) {
  selectedMetrics.value = checked ? [...metricNames.value] : [];
}

function selectCore() {
  selectedMetrics.value = CORE_METRICS.filter((name) => metricNames.value.includes(name));
}

function confirmMetrics() {
  metricPopupVisible.value = false;
  if (!selectedMetrics.value.length) {
    selectedMetrics.value = CORE_METRICS.filter((name) => metricNames.value.includes(name));
  }
  load();
}

function rangeSeconds(): number {
  switch (range.value) {
    case '15m': return 900;
    case '6h': return 21600;
    case '24h': return 86400;
    default: return 3600;
  }
}

/** 时间桶宽度：控制在每条曲线约 240 个点以内，既能看出趋势又不至于绘制过密。 */
function bucketStep(): number {
  return Math.max(15, Math.floor(rangeSeconds() / 240));
}

// 原始采样点单次最多 10000 条，按时间切片分批拉取，保证宽窗口覆盖完整区间。
const QUERY_LIMIT = 10000;
const QUERY_CHUNK_SECONDS = 21600;
const QUERY_MAX_CHUNKS = 6;

async function fetchSamples(metric: string, from: number, to: number): Promise<MetricSample[]> {
  const span = Math.max(to - from, 1);
  const chunkCount = Math.min(QUERY_MAX_CHUNKS, Math.max(1, Math.ceil(span / QUERY_CHUNK_SECONDS)));
  const chunkSpan = span / chunkCount;
  const tasks: Array<Promise<MetricSample[]>> = [];
  for (let i = 0; i < chunkCount; i += 1) {
    const start = Math.floor(from + i * chunkSpan);
    const end = i === chunkCount - 1 ? to : Math.ceil(start + chunkSpan);
    tasks.push(
      metricApi
        .query(props.projectId, {
          agent_id: props.agentId,
          metric,
          // 累计计数器需要窗口起点也能配到同源前驱，多取一段预热历史。
          from: start - (isCounterMetric(metric) ? COUNTER_WARMUP_SECONDS : 0),
          to: end,
          limit: QUERY_LIMIT,
        })
        .then((result) => result.list || []),
    );
  }
  const lists = await Promise.all(tasks);
  const merged = new Map<number, MetricSample>();
  lists.forEach((list) => list.forEach((row) => merged.set(row.id, row)));
  return Array.from(merged.values()).sort((a, b) => Number(a.ts) - Number(b.ts));
}

/** 全部检测到的上报来源（合并各指标的来源去重）。 */
const sourceOptions = computed(() => {
  const map = new Map<string, string>();
  Object.values(seriesByMetric.value).forEach((list) => {
    list.forEach((item) => {
      if (item.key) map.set(item.key, item.label);
    });
  });
  const options = [{ label: '当前来源（最新上报）', value: '' }];
  Array.from(map.entries())
    .sort((a, b) => a[1].localeCompare(b[1]))
    .forEach(([key, label]) => options.push({ label, value: key }));
  return options;
});

const sourceCount = computed(() => sourceOptions.value.length - 1);

/** 取某个指标实际参与绘画的序列：选定来源优先，否则用最新上报来源。 */
function seriesOf(metric: string): SourceSeries[] {
  const list = seriesByMetric.value[metric] || [];
  if (!list.length) return [];
  if (sourceKey.value) {
    const picked = list.filter((item) => item.key === sourceKey.value);
    return picked.length ? picked : [pickCurrentSource(list)!];
  }
  const current = pickCurrentSource(list);
  return current ? [current] : [];
}

function formatterOf(metric: string, values: number[]) {
  // 图表单位必须与纵轴刻度同源：标题写 GB 时，刻度也必须是 GB 数值。
  const scale = chartScale(metric, values);
  return {
    scale,
    format: (value: number): string => formatChartValue(metric, value, scale),
  };
}

function unitOf(metric: string): string {
  return metricDisplayUnit(metric, metaByName.value[metric]?.unit);
}

const chartGroups = computed(() => {
  const items = selectedMetrics.value
    .map((metric) => {
      const list = seriesOf(metric);
      if (!list.length) return null;
      const primary = list[0];
      const stats = summarizePoints(primary.points);
      const meta = metaByName.value[metric];
      const { scale, format } = formatterOf(metric, primary.points.map((point) => point.value));
      return {
        metric,
        label: metricDisplayName(metric, meta?.metrics_ch_name),
        unit: scale.unit,
        group: metricDisplayGroup(metric, meta?.group_ch_name),
        series: list.map((item, index) => ({
          key: item.key,
          label: item.label,
          points: item.points,
          active: index === 0,
        })),
        primaryKey: primary.key,
        stats,
        format,
        percentAxis: metric.endsWith('_usage'),
      };
    })
    .filter(Boolean) as Array<{
      metric: string;
      label: string;
      unit: string;
      group: string;
      series: Array<{ key: string; label: string; points: any[]; active: boolean }>;
      primaryKey: string;
      stats: { current: number; max: number; min: number; avg: number; count: number };
      format: (value: number) => string;
      percentAxis: boolean;
    }>;
  return groupMetricsByCatalog(items.map((item) => item.metric), (metric) => {
    const found = items.find((item) => item.metric === metric);
    return found ? found.group : '其他';
  }).map((group) => ({
    name: group.group,
    items: items.filter((item) => group.metrics.includes(item.metric)),
  }));
});

/** 顶部概览卡：CPU / 内存 / 磁盘 / 网络 / 负载。 */
const overviewCards = computed(() => {
  const cards: Array<{
    key: string;
    label: string;
    value: string;
    unit: string;
    badge: string;
    theme: 'success' | 'warning' | 'danger' | 'primary';
    sub: string;
    color: string;
    spark: string;
  }> = [];
  const pick = (metric: string) => {
    const list = seriesOf(metric);
    if (!list.length) return null;
    const points = list[0].points;
    return points.length ? summarizePoints(points) : null;
  };
  const sparkOf = (metric: string): string => {
    const list = seriesOf(metric);
    if (!list.length) return '';
    const points = list[0].points.slice(-60);
    if (points.length < 2) return '';
    const values = points.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    return points
      .map((point, index) => {
        const x = (index / Math.max(points.length - 1, 1)) * 120;
        const y = 28 - ((point.value - min) / span) * 24;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const cpu = pick('cpu_usage');
  if (cpu) {
    const theme = cpu.max >= 90 ? 'danger' : cpu.max >= 70 ? 'warning' : 'success';
    const badge = cpu.max >= 90 ? '高' : cpu.max >= 70 ? '偏高' : '正常';
    cards.push({
      key: 'cpu',
      label: 'CPU 使用率',
      value: formatMetricValue('cpu_usage', cpu.current).text,
      unit: '%',
      badge,
      theme,
      sub: `峰值 ${formatMetricValue('cpu_usage', cpu.max).text}%`,
      color: CHART_COLORS[0],
      spark: sparkOf('cpu_usage'),
    });
  }

  const memUsage = pick('mem_usage');
  const memUsed = pick('mem_used_kb');
  const memTotal = pick('mem_total_kb');
  if (memUsage) {
    const theme = memUsage.max >= 90 ? 'danger' : memUsage.max >= 70 ? 'warning' : 'success';
    const badge = memUsage.max >= 90 ? '高' : memUsage.max >= 70 ? '偏高' : '正常';
    const used = memUsed ? formatMetricValue('mem_used_kb', memUsed.current) : null;
    const total = memTotal ? formatMetricValue('mem_total_kb', memTotal.current) : null;
    cards.push({
      key: 'mem',
      label: '内存使用率',
      value: formatMetricValue('mem_usage', memUsage.current).text,
      unit: '%',
      badge,
      theme,
      sub: used && total ? `已用 ${used.text} ${used.unit} / 共 ${total.text} ${total.unit}` : '',
      color: CHART_COLORS[1],
      spark: sparkOf('mem_usage'),
    });
  }

  const diskUsage = pick('disk_usage');
  const diskUsed = pick('disk_used_kb');
  const diskTotal = pick('disk_total_kb');
  if (diskUsage) {
    const theme = diskUsage.max >= 90 ? 'danger' : diskUsage.max >= 70 ? 'warning' : 'success';
    const badge = diskUsage.max >= 90 ? '高' : diskUsage.max >= 70 ? '偏高' : '正常';
    const used = diskUsed ? formatMetricValue('disk_used_kb', diskUsed.current) : null;
    const total = diskTotal ? formatMetricValue('disk_total_kb', diskTotal.current) : null;
    cards.push({
      key: 'disk',
      label: '磁盘使用率',
      value: formatMetricValue('disk_usage', diskUsage.current).text,
      unit: '%',
      badge,
      theme,
      sub: used && total ? `已用 ${used.text} ${used.unit} / 共 ${total.text} ${total.unit}` : '',
      color: CHART_COLORS[2],
      spark: sparkOf('disk_usage'),
    });
  }

  const rx = pick('net_rx_bytes');
  if (rx) {
    const view = formatMetricValue('net_rx_bytes', rx.current);
    cards.push({
      key: 'net_rx',
      label: '网络接收速率',
      value: view.text,
      unit: view.unit,
      badge: '当前',
      theme: 'primary',
      sub: `峰值 ${formatMetricValue('net_rx_bytes', rx.max).text} ${formatMetricValue('net_rx_bytes', rx.max).unit}`,
      color: CHART_COLORS[3],
      spark: sparkOf('net_rx_bytes'),
    });
  }

  const tx = pick('net_tx_bytes');
  if (tx) {
    const view = formatMetricValue('net_tx_bytes', tx.current);
    cards.push({
      key: 'net_tx',
      label: '网络发送速率',
      value: view.text,
      unit: view.unit,
      badge: '当前',
      theme: 'primary',
      sub: `峰值 ${formatMetricValue('net_tx_bytes', tx.max).text} ${formatMetricValue('net_tx_bytes', tx.max).unit}`,
      color: CHART_COLORS[4],
      spark: sparkOf('net_tx_bytes'),
    });
  }

  const load1 = pick('load1');
  if (load1) {
    const load5 = pick('load5');
    const load15 = pick('load15');
    cards.push({
      key: 'load',
      label: '系统负载',
      value: formatMetricValue('load1', load1.current).text,
      unit: '',
      badge: '1 分钟',
      theme: 'primary',
      sub: `5 分钟 ${load5 ? formatMetricValue('load5', load5.current).text : '-'} · 15 分钟 ${load15 ? formatMetricValue('load15', load15.current).text : '-'}`,
      color: CHART_COLORS[5],
      spark: sparkOf('load1'),
    });
  }
  return cards;
});

/** 明细表：按指标分组，展示中文名、单位、换算值、原始值。 */
const tableGroups = computed(() => {
  const latestByMetric = new Map<string, MetricSample>();
  latestRows.value.forEach((row) => latestByMetric.set(row.metric, row));
  const rows = selectedMetrics.value.map((metric) => {
    const meta = metaByName.value[metric];
    const list = seriesOf(metric);
    const stats = list.length ? summarizePoints(list[0].points) : null;
    const latest = latestByMetric.get(metric);
    const raw = rawByMetric.value[metric] || [];
    // 当前值：优先用曲线末点（与图上一致），无曲线时退回主机最新快照。
    const currentValue = stats && Number.isFinite(stats.current) ? stats.current : latest?.value;
    const view = formatMetricValue(metric, currentValue);
    // 原始值必须与当前值同源：一条 agent 记录含多台克隆机的上报，
    // 若取全局最后一个原始点，会出现「当前值 6.23% / 原始值 6.68%」这种自相矛盾。
    const primaryKey = list.length ? list[0].key : '';
    const sameSource = raw.filter((item) => {
      const { bootId, node } = parseSourceTags(item.tags);
      return (bootId || node || '') === primaryKey;
    });
    const rawLast = sameSource.length ? sameSource[sameSource.length - 1] : (raw.length ? raw[raw.length - 1] : latest);
    // 原始值保留基础单位（KB / B / %…），与「当前值」的换算单位对照更直观；
    // 单位与展示单位一致时不再重复（百分比指标的原始值就是同一个百分比）。
    const rawText = rawLast ? formatMetricRawCell(metric, rawLast.value, view.unit) : '-';
    return {
      row_key: metric,
      metric,
      label_display: metricDisplayName(metric, meta?.metrics_ch_name),
      unit_display: Number.isFinite(currentValue) ? view.unit : unitOf(metric),
      // 单位单独占一列，当前值里不再重复单位。
      value_display: Number.isFinite(currentValue) ? view.text : '-',
      raw_display: rawText,
      ts_display: rawLast ? formatTime(rawLast.ts) : '-',
    };
  });
  return groupMetricsByCatalog(rows.map((row) => row.metric), (metric) => {
    const found = rows.find((row) => row.metric === metric);
    const meta = metaByName.value[metric];
    return metricDisplayGroup(metric, meta?.group_ch_name);
  }).map((group) => ({
    name: group.group,
    rows: rows.filter((row) => group.metrics.includes(row.metric)),
  }));
});

/** 实际覆盖的时间范围（各指标采样点的最早/最晚时间）。 */
const coverage = computed(() => {
  let from = 0;
  let to = 0;
  Object.values(seriesByMetric.value).forEach((list) => {
    list.forEach((item) => {
      item.points.forEach((point) => {
        if (!from || point.ts < from) from = point.ts;
        if (point.ts > to) to = point.ts;
      });
    });
  });
  return from && to ? { from, to } : null;
});

const rawMetricLabel = computed(() => metricDisplayName(rawMetric.value, metaByName.value[rawMetric.value]?.metrics_ch_name));

async function load() {
  loading.value = true;
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - rangeSeconds();
    const step = bucketStep();

    if (!metricNames.value.length) {
      const namesData = await metricApi.names(props.projectId);
      metricNames.value = namesData.list || [];
    }
    try {
      const metaData = await metricMetaApi.meta();
      const map: Record<string, MetricMeta> = {};
      (metaData.list || []).forEach((item) => { map[item.metrics_name] = item; });
      metaByName.value = map;
    } catch {
      metaByName.value = {};
    }
    if (!selectedMetrics.value.length) {
      selectedMetrics.value = CORE_METRICS.filter((name) => metricNames.value.includes(name));
    }
    selectedMetrics.value = selectedMetrics.value.filter((name) => metricNames.value.includes(name));

    const latestData = await metricApi.latest(props.agentId);
    latestRows.value = latestData.list || [];

    const results = await Promise.all(
      selectedMetrics.value.map(async (metric) => {
        const samples = await fetchSamples(metric, from, to);
        // 累计计数器先按来源换算速率，再分桶；其余指标直接分桶取均值。
        const values = isCounterMetric(metric) ? toCounterRates(samples) : samples;
        const series = bucketSeriesBySource(values, step);
        return { metric, samples, series };
      }),
    );

    const nextSeries: Record<string, SourceSeries[]> = {};
    const nextRaw: Record<string, MetricSample[]> = {};
    results.forEach((item) => {
      nextSeries[item.metric] = item.series;
      nextRaw[item.metric] = item.samples;
    });
    seriesByMetric.value = nextSeries;
    rawByMetric.value = nextRaw;
  } catch (error: any) {
    notifyError(error, '加载整机监控数据失败');
  } finally {
    loading.value = false;
  }
}

function openRaw(row: { metric: string }) {
  rawMetric.value = row.metric;
  const list = rawByMetric.value[row.metric] || [];
  rawRows.value = list.slice(-200).reverse().map((item) => {
    // 原始采样点弹窗展示落库的原始量（KB / B / %…），不做换算。
    const view = formatMetricRaw(row.metric, item.value);
    const tags = item.tags ? item.tags.split(',').map((pair) => pair.split('=')[1] || pair).join(' / ') : '-';
    return {
      ...item,
      value_display: view.unit ? `${view.text} ${view.unit}` : view.text,
      ts_display: formatTime(item.ts),
      source_display: tags,
    };
  });
  rawVisible.value = true;
}

watch(() => props.agentId, () => {
  seriesByMetric.value = {};
  rawByMetric.value = {};
  load();
});

onMounted(load);
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.monitor-panel {
  &__toolbar {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }

  &__coverage,
  &__hint {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }

  &__hint {
    padding: 2px 8px;
    color: #ed7b2f;
    background: #fff7e8;
    border-radius: 3px;
  }
}

.monitor-overview {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 14px;
  margin-bottom: 18px;

  &__card {
    position: relative;
    padding: 14px 16px;
    background: #fff;
    border: 1px solid var(--td-component-border);
    border-radius: 6px;
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__label {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__value {
    margin: 6px 0 2px;
    font-size: 26px;
    font-weight: 600;
    line-height: 32px;
  }

  &__unit {
    margin-left: 4px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
    font-weight: 400;
  }

  &__sub {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }

  &__spark {
    display: block;
    width: 100%;
    height: 30px;
    margin-top: 6px;
  }
}

.monitor-group {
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

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(430px, 1fr));
    gap: 14px;
  }
}

.monitor-table-group {
  margin-bottom: 12px;
}

.metric-picker {
  width: 320px;
  padding: 12px 14px;

  &__count {
    margin-left: 10px;
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }

  &__list {
    display: flex;
    flex-direction: column;
    max-height: 260px;
    padding: 8px 0;
    overflow-y: auto;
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
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    padding-top: 8px;
    border-top: 1px solid var(--td-component-border);
  }
}

.monitor-table {
  &__value {
    font-weight: 600;
  }

  &__raw {
    margin-right: 10px;
    color: var(--td-text-color-secondary);
  }
}
</style>
