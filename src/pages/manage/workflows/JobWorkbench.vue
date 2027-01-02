<template>
  <el-tabs v-model="tab">
    <el-tab-pane label="执行记录" name="history">
      <div class="wf-bar">
        <el-button v-if="canEdit" type="primary" @click="start()">发起作业</el-button>
        <el-select v-model="status" clearable placeholder="全部状态" @change="resetList">
          <el-option v-for="s in statusList" :key="s" :value="s" :label="states[s]" />
        </el-select>
        <el-select v-model="kind" clearable placeholder="全部类型" @change="resetList">
          <el-option value="script" label="脚本" /><el-option value="playbook" label="处置模板" />
        </el-select>
        <span class="wf-spacer" />
        <el-button :loading="busy" @click="load">刷新</el-button>
      </div>
      <el-table v-loading="busy" :data="rows" row-key="id" empty-text="当前筛选下没有执行记录">
        <el-table-column label="作业" min-width="182">
          <template #default="{ row }">
            <el-button link type="primary" @click="show(row.id)"
              >#{{ row.id }} · {{ nameOf(row) }} v{{ row.ref_version }}</el-button
            >
            <div class="wf-muted">
              {{ row.retry_of ? '重试 #' + row.retry_of : row.trigger_source === 'schedule' ? '定时触发' : '手动执行' }}
              · {{ row.operator_name }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="108">
          <template #default="{ row }"
            ><el-tag :type="tone(row.status)">{{ states[row.status] || row.status }}</el-tag></template
          >
        </el-table-column>
        <el-table-column label="成功 / 总数" min-width="142">
          <template #default="{ row }">
            {{ row.target_success }} / {{ row.target_total }}
            <el-progress
              :show-text="false"
              :percentage="Math.round((100 * row.target_success) / (row.target_total || 1))"
              :stroke-width="4"
              status="success" />
          </template>
        </el-table-column>
        <el-table-column prop="target_failed" label="失败" width="65" />
        <el-table-column prop="target_unknown" label="待核实" width="80" />
        <el-table-column prop="risk_level" label="风险" width="66" />
        <el-table-column label="发起时间" min-width="176"
          ><template #default="{ row }">{{ formatTime(row.created_at) }}</template></el-table-column
        >
        <el-table-column fixed="right" width="76" label="操作"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="show(row.id)">详情</el-button></template
          ></el-table-column
        >
      </el-table>
      <el-pagination
        v-model:current-page="page"
        :page-size="20"
        :total="total"
        layout="total, prev, pager, next"
        small
        @current-change="load" />
    </el-tab-pane>
    <el-tab-pane label="脚本库" name="script">
      <job-library v-if="tab === 'script'" v-bind="library" kind="script" @refresh="definitions" @start="start" />
    </el-tab-pane>
    <el-tab-pane label="处置模板" name="playbook">
      <job-library v-if="tab === 'playbook'" v-bind="library" kind="playbook" @refresh="definitions" @start="start" />
    </el-tab-pane>
    <el-tab-pane label="定时作业" name="timers">
      <job-automation v-if="tab === 'timers'" v-bind="library" />
    </el-tab-pane>
    <el-tab-pane label="风险规则" name="rules">
      <job-rules v-if="tab === 'rules'" :project="project" :can-edit="canEdit" />
    </el-tab-pane>
  </el-tabs>
  <job-launcher v-if="launch" v-bind="library" :initial="launch" @close="launch = undefined" @started="started" />
  <job-receipts
    v-if="detail"
    :key="detail"
    :project="project"
    :can-edit="canEdit"
    :job-id="detail"
    @close="
      detail = 0;
      load();
    "
    @retry="retry" />
</template>
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { fetchAllPages } from '@/manage/fetchAll';
import { jobApi, type JobScript, type JobPlaybook, type JobExecution, type JobExecutionInput } from '@/manage/api/jobs';
import { useAction, states, tone, formatTime } from './shared';
import JobLibrary from './JobLibrary.vue';
import JobAutomation from './JobAutomation.vue';
import JobRules from './JobRules.vue';
import JobLauncher from './JobLauncher.vue';
import JobReceipts from './JobReceipts.vue';

const props = defineProps<{ project: number; canEdit: boolean }>();
const tab = ref('history');
const scripts = ref<JobScript[]>([]);
const templates = ref<JobPlaybook[]>([]);
const library = computed(() => ({ ...props, scripts: scripts.value, templates: templates.value }));
const rows = ref<JobExecution[]>([]);
const launch = ref<JobExecutionInput>();
const detail = ref(0);
const total = ref(0);
const page = ref(1);
const status = ref('');
const kind = ref('');
const statusList = ['running', 'pending', 'succeeded', 'failed', 'partial', 'unknown', 'canceled'];
const { run, busy } = useAction();
const loader = useAction();
function definitions() {
  return loader.run(async () => {
    const [a, b] = await Promise.all([
      fetchAllPages<JobScript>((n, size) => jobApi.scripts(props.project, { page: n, page_size: size })),
      fetchAllPages<JobPlaybook>((n, size) => jobApi.playbooks(props.project, { page: n, page_size: size })),
    ]);
    scripts.value = a.items;
    templates.value = b.items;
    if (a.capped || b.capped) ElMessage.warning('脚本或模板超过 1000 条，当前仅显示前 1000 条');
  });
}
function nameOf(e: JobExecution) {
  return (
    (e.job_type === 'script' ? scripts.value : templates.value).find((x) => x.id === e.ref_id)?.name ||
    `${e.job_type === 'script' ? '脚本' : '模板'} #${e.ref_id}`
  );
}
async function load() {
  const query = { page: page.value, page_size: 20, status: status.value, job_type: kind.value };
  if (busy.value) return;
  await run(async () => {
    const data = await jobApi.executions(props.project, query);
    rows.value = data.list || [];
    total.value = data.total;
  });
  if (query.page !== page.value || query.status !== status.value || query.job_type !== kind.value) load();
}
function resetList() {
  page.value = 1;
  load();
}
function start(input: JobExecutionInput = { job_type: 'script' }) {
  launch.value = input;
}
function retry(id: number) {
  detail.value = 0;
  start({ retry_of: id });
}
function show(id: number) {
  detail.value = id;
}
function started(id: number) {
  launch.value = undefined;
  tab.value = 'history';
  status.value = '';
  kind.value = '';
  resetList();
  show(id);
}
onMounted(() => {
  definitions();
  load();
});
</script>
