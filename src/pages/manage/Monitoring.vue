<template>
  <!-- 整机监控：复刻原版 osportrait（吸顶筛选 + KPI 概览条 + 分组图卡 + 右侧锚点导航 +
       指标选择弹层 + 30s 自动刷新 + 指标元数据维护）。 -->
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
              <div class="kpi-card__num">{{ item.latest_display }}</div>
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
                <div v-for="item in group.items" :key="item.metric" class="chart-card" :id="`metric-${item.metric}`">
                  <div class="chart-card__head">
                    <span class="chart-card__dot" :class="item.level" />
                    <span class="chart-card__name">{{ item.label }}</span>
                    <code class="chart-card__en">{{ item.metric }}</code>
                    <span v-if="item.unit" class="chart-card__unit">{{ item.unit }}</span>
                  </div>
                  <svg :viewBox="`0 0 ${chartWidth} ${chartHeight}`" preserveAspectRatio="none">
                    <polyline :points="item.points" fill="none" :stroke="item.color" stroke-width="2" />
                  </svg>
                  <div class="chart-card__axis">
                    <span>{{ item.samples[0] ? formatTime(item.samples[0].ts, 'm') : '' }}</span>
                    <span>{{ item.samples[item.samples.length - 1] ? formatTime(item.samples[item.samples.length - 1].ts, 'm') : '' }}</span>
                  </div>
                  <div class="chart-card__stats">
                    <span>当前 <b :class="item.level">{{ item.latest_display }}</b></span>
                    <span>最大 <b>{{ item.max_display }}</b></span>
                    <span>最小 <b>{{ item.min_display }}</b></span>
                    <span>平均 <b>{{ item.avg_display }}</b></span>
                  </div>
                </div>
              </div>
            </div>

            <CardInfo card-title="最新值" class="latest-block">
              <t-table row-key="row_key" size="small" :data="latestRows" :columns="latestColumns" />
            </CardInfo>
          </template>
        </t-loading>
      </div>

      <!-- 右侧锚点导航 -->
      <div v-if="groupedSeries.length" class="portrait-anchor">
        <div
          v-for="group in groupedSeries"
          :key="group.name"
          class="portrait-anchor__item"
          :class="{ active: activeGroup === group.id }"
          @click="scrollToGroup(group.id)"
        >
          {{ group.name }}<span>{{ group.items.length }}</span>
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
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  favoriteApi,
  manageApi,
  manageSession,
  metricApi,
  metricMetaApi,
  type Agent,
  type MetricMeta,
  type MetricSample,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { CHART_COLORS } from '@/manage/terms';
import { useProjectScope } from '@/manage/projectScope';
import CardInfo from '@/manage/components/CardInfo.vue';

const { projectId, bindScope } = useProjectScope();

const agents = ref<Agent[]>([]);
const agentId = ref<number>();
const metrics = ref<string[]>([]);
const metricNames = ref<string[]>([]);
const range = ref('1h');
const samplesByMetric = ref<Record<string, MetricSample[]>>({});
const latest = ref<MetricSample[]>([]);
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
const chartWidth = 900;
const chartHeight = 180;
const autoRefresh = ref(false);
const lastRefreshAt = ref('');
let refreshTimer: ReturnType<typeof setInterval> | null = null;
const metricKeyword = ref('');
const activeGroup = ref('');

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
  { colKey: 'metric', title: '指标', width: 200 },
  { colKey: 'label_display', title: '中文名', width: 180 },
  { colKey: 'value_display', title: '最新值', width: 160 },
  { colKey: 'ts_display', title: '时间', width: 190 },
];

function metricLabel(metric: string): string {
  const meta = metaByName.value[metric];
  return meta?.metrics_ch_name || metric;
}

function formatMetric(metric: string, value: number): string {
  if (!Number.isFinite(value)) return '-';
  if (metric.endsWith('_usage') || metric === 'cpu_usage') return `${value.toFixed(2)}%`;
  if (metric.endsWith('_kb')) {
    const gb = value / 1024 / 1024;
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(value / 1024).toFixed(1)} MB`;
  }
  if (metric.endsWith('_bytes')) {
    const gb = value / 1024 / 1024 / 1024;
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
  if (metric === 'cpu_count') return value.toFixed(0);
  return value.toFixed(2);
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
    const group = meta?.group_ch_name || '其他';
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
      const values = samples.map((item) => item.value);
      const max = values.length ? Math.max(...values) : 0;
      const min = values.length ? Math.min(...values) : 0;
      const span = max - min || 1;
      const points = samples
        .map((item, sampleIndex) => {
          const x = (sampleIndex / Math.max(samples.length - 1, 1)) * chartWidth;
          const y = chartHeight - ((item.value - min) / span) * (chartHeight - 20) - 10;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      const sum = values.reduce((acc, value) => acc + value, 0);
      const meta = metaByName.value[metric];
      return {
        metric,
        samples,
        points,
        color: CHART_COLORS[index % CHART_COLORS.length],
        label: metricLabel(metric),
        unit: meta?.unit || '',
        level: metricLevel(metric, max),
        latest_display: values.length ? formatMetric(metric, samples[samples.length - 1].value) : '-',
        max_display: values.length ? formatMetric(metric, max) : '-',
        min_display: values.length ? formatMetric(metric, min) : '-',
        avg_display: values.length ? formatMetric(metric, sum / values.length) : '-',
      };
    });
  return items;
});

// 按 group_ch_name 分组
const groupedSeries = computed(() => {
  const map = new Map<string, typeof series.value>();
  series.value.forEach((item) => {
    const group = metaByName.value[item.metric]?.group_ch_name || '其他';
    if (!map.has(group)) map.set(group, []);
    map.get(group)!.push(item);
  });
  return Array.from(map.entries()).map(([name, items], index) => ({
    name,
    id: `g${index}`,
    items,
  }));
});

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
    return {
      ...item,
      badge,
      badgeTheme,
      spark,
    };
  });
});

const latestRows = computed(() =>
  latest.value.map((row) => ({
    ...row,
    row_key: row.metric,
    label_display: metricLabel(row.metric),
    value_display: formatMetric(row.metric, row.value),
    ts_display: formatTime(row.ts),
  })),
);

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
    if (!quiet) MessagePlugin.error(error?.message || '恢复收藏失败');
  }
}
async function saveFavorite() {
  try {
    await favoriteApi.upsert(favoriteKey.value, metrics.value);
    MessagePlugin.success('指标收藏已保存');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存收藏失败');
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

async function query() {
  if (!projectId.value) return;
  if (metrics.value.length === 0) {
    samplesByMetric.value = {};
    latest.value = [];
    return;
  }
  loading.value = true;
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - rangeSeconds();
    const step = Math.max(30, Math.floor(rangeSeconds() / 240));
    const results = await Promise.all(
      metrics.value.map((metric) =>
        metricMetaApi.series(projectId.value, {
          agent_id: agentId.value || undefined,
          metric,
          from,
          to,
          step,
          agg: 'avg',
        }),
      ),
    );
    const next: Record<string, MetricSample[]> = {};
    metrics.value.forEach((metric, index) => {
      next[metric] = (results[index].list || [])
        .slice()
        .sort((a, b) => a.bucket - b.bucket)
        .map((point) => ({
          id: 0,
          agent_id: agentId.value || 0,
          metric,
          value: point.avg,
          tags: '',
          ts: point.bucket,
        }));
    });
    samplesByMetric.value = next;
    lastRefreshAt.value = formatTime(Math.floor(Date.now() / 1000), 'm');
    if (agentId.value) {
      const latestData = await metricApi.latest(agentId.value);
      latest.value = latestData.list || [];
    } else {
      latest.value = [];
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载指标失败');
  } finally {
    loading.value = false;
  }
}

async function openMeta() {
  metricPopupVisible.value = false;
  try {
    const data = await metricMetaApi.meta();
    metaRows.value = data.list || [];
    metaVisible.value = true;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载指标元数据失败');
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
    MessagePlugin.error(error?.message || '保存失败');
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
    MessagePlugin.error(error?.message || '初始化失败');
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
