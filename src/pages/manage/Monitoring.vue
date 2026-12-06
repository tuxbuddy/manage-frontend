<template>
  <t-card :bordered="false" title="监控">
    <template #actions>
      <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="loadAgents">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="query">刷新</t-button>
    </template>

    <div class="manage-toolbar">
      <t-select v-model="agentId" style="width: 240px" clearable placeholder="全部节点" @change="query">
        <t-option v-for="agent in agents" :key="agent.id" :value="agent.id"
          :label="`${agent.hostname || agent.ip}（${agent.ip}）`" />
      </t-select>
      <t-select v-model="metric" style="width: 220px" clearable placeholder="指标" @change="query">
        <t-option v-for="name in metricNames" :key="name" :value="name" :label="name" />
      </t-select>
      <t-select v-model="range" style="width: 140px" @change="query">
        <t-option value="15m" label="最近 15 分钟" />
        <t-option value="1h" label="最近 1 小时" />
        <t-option value="6h" label="最近 6 小时" />
        <t-option value="24h" label="最近 24 小时" />
      </t-select>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && samples.length === 0" title="暂无指标数据（节点需开启 control_plane.enable_metrics）" />
      <template v-else>
        <div class="manage-chart">
          <svg :viewBox="`0 0 ${chartWidth} ${chartHeight}`" preserveAspectRatio="none">
            <polyline :points="points" fill="none" stroke="#0052d9" stroke-width="2" />
          </svg>
          <div class="manage-chart-axis">
            <span>{{ samples[0] ? formatTime(samples[0].ts) : '' }}</span>
            <span>{{ samples[samples.length - 1] ? formatTime(samples[samples.length - 1].ts) : '' }}</span>
          </div>
        </div>
        <t-table row-key="id" size="small" :data="latestRows" :columns="latestColumns" />
      </template>
    </t-loading>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, metricApi, type Agent, type MetricSample, type Project } from '@/manage/api';
import { formatTime } from '@/manage/format';

const projects = ref<Project[]>([]);
const projectId = ref(0);
const agents = ref<Agent[]>([]);
const agentId = ref<number>(0);
const metric = ref('cpu_usage');
const metricNames = ref<string[]>([]);
const range = ref('1h');
const samples = ref<MetricSample[]>([]);
const latest = ref<MetricSample[]>([]);
const loading = ref(false);
const chartWidth = 900;
const chartHeight = 220;

const latestColumns = [
  { colKey: 'metric', title: '指标', width: 180 },
  { colKey: 'value_display', title: '最新值', width: 140 },
  { colKey: 'ts_display', title: '时间', width: 190 },
];
const latestRows = computed(() =>
  latest.value.map((row) => ({ ...row, value_display: row.value.toFixed(2), ts_display: formatTime(row.ts) })),
);
const points = computed(() => {
  if (samples.value.length === 0) return '';
  const values = samples.value.map((item) => item.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return samples.value
    .map((item, index) => {
      const x = (index / Math.max(samples.value.length - 1, 1)) * chartWidth;
      const y = chartHeight - ((item.value - min) / span) * (chartHeight - 20) - 10;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
});

function rangeSeconds() {
  switch (range.value) {
    case '15m': return 900;
    case '6h': return 21600;
    case '24h': return 86400;
    default: return 3600;
  }
}

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  if (!projectId.value && projects.value.length) projectId.value = projects.value[0].id;
}
async function loadAgents() {
  if (!projectId.value) return;
  const [agentsData, namesData] = await Promise.all([
    manageApi.listAgents({ page: 1, page_size: 200 }),
    metricApi.names(projectId.value),
  ]);
  agents.value = agentsData.list || [];
  metricNames.value = namesData.list || [];
  await query();
}
async function query() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - rangeSeconds();
    const data = await metricApi.query(projectId.value, {
      agent_id: agentId.value || undefined,
      metric: metric.value || undefined,
      from,
      to,
      limit: 5000,
    });
    samples.value = data.list || [];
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
.manage-chart {
  border: 1px solid #ececec;
  border-radius: 6px;
  padding: 12px;
  background: #fff;
  margin-bottom: 16px;
}
.manage-chart svg {
  width: 100%;
  height: 220px;
  display: block;
}
.manage-chart-axis {
  display: flex;
  justify-content: space-between;
  color: #999;
  font-size: 12px;
  margin-top: 6px;
}
</style>