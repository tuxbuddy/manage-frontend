<template>
  <t-card :bordered="false" title="总览">
    <template #actions>
      <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="load">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="load">刷新</t-button>
    </template>
    <div class="dash-grid">
      <div class="dash-stat"><span>实例</span><b>{{ overview?.machine_count || 0 }}</b></div>
      <div class="dash-stat"><span>在线 Agent</span><b>{{ overview?.online_count || 0 }}</b></div>
      <div class="dash-stat"><span>离线</span><b>{{ overview?.offline_count || 0 }}</b></div>
      <div class="dash-stat"><span>封禁</span><b>{{ overview?.blocked_count || 0 }}</b></div>
      <div class="dash-stat"><span>集群</span><b>{{ overview?.cluster_count || 0 }}</b></div>
      <div class="dash-stat"><span>仓库</span><b>{{ overview?.repository_count || 0 }}</b></div>
    </div>
    <t-row :gutter="16" class="dash-row">
      <t-col :span="6">
        <t-card :bordered="false" title="最近 Agent" size="small">
          <t-table row-key="id" size="small" :data="agents" :columns="agentColumns" />
        </t-card>
      </t-col>
      <t-col :span="6">
        <t-card :bordered="false" title="最近运维任务" size="small">
          <t-table row-key="id" size="small" :data="tasks" :columns="taskColumns" />
        </t-card>
      </t-col>
    </t-row>
  </t-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  instanceApi,
  manageApi,
  opsApi,
  type Agent,
  type OpsTask,
  type Project,
  type ProjectOverview,
} from '@/manage/api';

const projects = ref<Project[]>([]);
const projectId = ref(0);
const overview = ref<ProjectOverview | null>(null);
const agents = ref<Agent[]>([]);
const tasks = ref<OpsTask[]>([]);
const loading = ref(false);
const agentColumns = [
  { colKey: 'hostname', title: '主机名', width: 140 },
  { colKey: 'ip', title: 'IP', width: 120 },
  { colKey: 'online', title: '在线', width: 80 },
];
const taskColumns = [
  { colKey: 'action', title: '动作', width: 120 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
];

async function load() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const [overviewData, agentData, taskData] = await Promise.all([
      instanceApi.overview(projectId.value),
      manageApi.listAgents({ page: 1, page_size: 5 }),
      opsApi.list(projectId.value, { page: 1, page_size: 5 }),
    ]);
    overview.value = overviewData;
    agents.value = agentData.list || [];
    tasks.value = taskData.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载总览失败');
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  try {
    const data = await manageApi.listProjects({ page: 1, page_size: 100 });
    projects.value = data.list || [];
    if (projects.value.length) {
      projectId.value = projects.value[0].id;
      await load();
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>

<style scoped>
.dash-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}
.dash-stat {
  background: #f7f8fa;
  border-radius: 6px;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dash-stat b {
  font-size: 22px;
  color: #0052d9;
}
.dash-row {
  margin-top: 16px;
}
</style>
