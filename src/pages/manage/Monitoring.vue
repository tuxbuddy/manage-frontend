<template>
  <t-card :bordered="false" title="监控">
    <template #actions>
      <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="loadAgents">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="query">刷新</t-button>
    </template>

    <div class="manage-toolbar">
      <t-select v-model="agentId" style="width: 260px" clearable placeholder="全部节点（项目聚合）" @change="onAgentChange">
        <t-option v-for="agent in agents" :key="agent.id" :value="agent.id"
          :label="`${agent.hostname || agent.ip}（${agent.ip}）`" />
      </t-select>
      <t-select v-model="metrics" multiple :max="8" style="width: 360px" placeholder="选择指标（最多 8 个）"
        @change="query">
        <t-option v-for="name in metricNames" :key="name" :value="name" :label="metricLabel(name)" />
      </t-select>
      <t-select v-model="range" style="width: 140px" @change="query">
        <t-option value="15m" label="最近 15 分钟" />
        <t-option value="1h" label="最近 1 小时" />
        <t-option value="6h" label="最近 6 小时" />
        <t-option value="24h" label="最近 24 小时" />
      </t-select>
      <t-button variant="outline" @click="selectWholeMachine">整机指标</t-button>
      <t-button variant="outline" :disabled="!metrics.length" @click="saveFavorite">保存指标</t-button>
      <t-button variant="outline" @click="restoreFavorite">恢复收藏</t-button>
      <t-button v-if="isSuperAdmin" variant="outline" @click="openMeta">指标元数据</t-button>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && series.length === 0"
        title="暂无指标数据（节点需开启 control_plane.enable_metrics）" />
      <template v-else>
        <div class="monitor-stats">
          <div v-for="item in latestStats" :key="item.metric" class="manage-stat">
            <span>{{ item.metric }}</span>
            <b>{{ item.display }}</b>
            <em>{{ item.extra }}</em>
          </div>
        </div>

        <div class="monitor-grid">
          <div v-for="item in series" :key="item.metric" class="monitor-panel">
            <div class="monitor-panel-head">
              <span class="monitor-panel-title">{{ item.metric }}</span>
              <span class="monitor-panel-meta">
                最新 {{ item.latest_display }} · 最大 {{ item.max_display }} · 平均 {{ item.avg_display }}
              </span>
            </div>
            <svg :viewBox="`0 0 ${chartWidth} ${chartHeight}`" preserveAspectRatio="none">
              <polyline :points="item.points" fill="none" :stroke="item.color" stroke-width="2" />
            </svg>
            <div class="manage-chart-axis">
              <span>{{ item.samples[0] ? formatTime(item.samples[0].ts) : '' }}</span>
              <span>{{ item.samples[item.samples.length - 1] ? formatTime(item.samples[item.samples.length - 1].ts) : '' }}</span>
            </div>
          </div>
        </div>

        <t-divider>最新值</t-divider>
        <t-table row-key="row_key" size="small" :data="latestRows" :columns="latestColumns" />
      </template>
    </t-loading>

    <t-dialog v-model:visible="metaVisible" header="指标元数据" :footer="false" width="780px">
      <div class="manage-toolbar">
        <t-input v-model="metaForm.metrics_name" placeholder="指标名，如 cpu_usage" style="width: 200px" />
        <t-input v-model="metaForm.metrics_ch_name" placeholder="中文名" style="width: 160px" />
        <t-input v-model="metaForm.unit" placeholder="单位" style="width: 100px" />
        <t-input v-model="metaForm.description" placeholder="描述" style="width: 220px" />
        <t-button theme="primary" :loading="metaSaving" @click="saveMeta">保存</t-button>
      </div>
      <t-table row-key="id" size="small" :data="metaRows" :columns="metaColumns">
        <template #meta_action="{ row }">
          <t-button variant="text" size="small" @click="editMeta(row)">编辑</t-button>
        </template>
      </t-table>
    </t-dialog>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  favoriteApi,
  manageApi,
  manageSession,
  metricApi,
  metricMetaApi,
  type Agent,
  type MetricMeta,
  type MetricSample,
  type Project,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

const projects = ref<Project[]>([]);
const projectId = ref(0);
const agents = ref<Agent[]>([]);
const agentId = ref<number>(0);
const metrics = ref<string[]>([]);
const metricNames = ref<string[]>([]);
const range = ref('1h');
const samplesByMetric = ref<Record<string, MetricSample[]>>({});
const latest = ref<MetricSample[]>([]);
const metaByName = ref<Record<string, MetricMeta>>({});
const isSuperAdmin = manageSession.user()?.is_super_admin === true;
const metaVisible = ref(false);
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
const palette = ['#0052d9', '#0594fa', '#00a870', '#ed7b2f', '#e34d59', '#834ec2', '#d4a01f', '#0e7a8a'];
const wholeMachineMetrics = [
  'cpu_usage', 'mem_usage', 'disk_usage', 'load1', 'load5', 'load15',
  'net_rx_bytes', 'net_tx_bytes',
];

const latestColumns = [
  { colKey: 'metric', title: '指标', width: 200 },
  { colKey: 'value_display', title: '最新值', width: 160 },
  { colKey: 'ts_display', title: '时间', width: 190 },
];

function metricLabel(metric: string): string {
  const meta = metaByName.value[metric];
  if (meta?.metrics_ch_name) {
    return `${meta.metrics_ch_name}（${metric}${meta.unit ? ' · ' + meta.unit : ''}）`;
  }
  return metric;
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

const series = computed(() => {
  const items = metrics.value
    .map((metric, index) => {
      const samples = samplesByMetric.value[metric] || [];
      if (samples.length === 0) return null;
      const values = samples.map((item) => item.value);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = max - min || 1;
      const points = samples
        .map((item, sampleIndex) => {
          const x = (sampleIndex / Math.max(samples.length - 1, 1)) * chartWidth;
          const y = chartHeight - ((item.value - min) / span) * (chartHeight - 20) - 10;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      const sum = values.reduce((acc, value) => acc + value, 0);
      return {
        metric,
        samples,
        points,
        color: palette[index % palette.length],
        latest_display: formatMetric(metric, samples[samples.length - 1].value),
        max_display: formatMetric(metric, max),
        avg_display: formatMetric(metric, sum / values.length),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  return items;
});

const latestStats = computed(() =>
  latest.value.slice(0, 8).map((row) => ({
    metric: row.metric,
    display: formatMetric(row.metric, row.value),
    extra: formatTime(row.ts),
  })),
);

const latestRows = computed(() =>
  latest.value.map((row) => ({
    ...row,
    row_key: row.metric,
    value_display: formatMetric(row.metric, row.value),
    ts_display: formatTime(row.ts),
  })),
);

function rangeSeconds() {
  switch (range.value) {
    case '15m': return 900;
    case '6h': return 21600;
    case '24h': return 86400;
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

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  if (!projectId.value && projects.value.length) projectId.value = projects.value[0].id;
}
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

onMounted(async () => {
  try {
    await loadProjects();
    await loadAgents();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>

<style scoped>
.monitor-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.monitor-stats .manage-stat em {
  display: block;
  color: #8a8a8a;
  font-size: 12px;
  font-style: normal;
}
.monitor-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.monitor-panel {
  border: 1px solid #ececec;
  border-radius: 6px;
  padding: 12px;
  background: #fff;
}
.monitor-panel-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}
.monitor-panel-title {
  font-weight: 600;
}
.monitor-panel-meta {
  color: #8a8a8a;
  font-size: 12px;
}
.monitor-panel svg {
  width: 100%;
  height: 180px;
  display: block;
}
</style>