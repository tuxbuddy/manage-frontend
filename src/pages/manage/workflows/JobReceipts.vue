<template>
  <el-drawer :model-value="true" :title="'执行详情 · #' + jobId" size="min(940px,100%)" @close="emit('close')">
    <div class="wf-bar">
      <el-button :loading="busy" @click="load">刷新</el-button>
      <template v-if="canEdit && job">
        <el-button v-if="active" :disabled="busy" @click="operate('reconcile')">核对回执</el-button>
        <el-button
          v-if="active && !job.cancel_requested"
          :disabled="busy"
          plain
          type="danger"
          @click="operate('cancel')"
          >取消作业</el-button
        >
        <el-button v-if="mayRetry" :disabled="busy" type="primary" @click="emit('retry', job.id)"
          >重试失败主机</el-button
        >
      </template>
      <span class="wf-spacer" />
      <el-tag v-if="job" :type="tone(job.status)">{{ states[job.status] || job.status }}</el-tag>
    </div>
    <template v-if="job">
      <div class="wf-grid">
        <div class="wf-panel">
          成功 / 总数<strong>{{ job.target_success }} / {{ job.target_total }}</strong>
        </div>
        <div class="wf-panel">
          失败<strong>{{ job.target_failed }}</strong>
        </div>
        <div class="wf-panel">
          待核实<strong>{{ job.target_unknown }}</strong>
        </div>
        <div class="wf-panel">
          已取消<strong>{{ job.target_canceled }}</strong>
        </div>
      </div>
      <el-alert
        v-if="job.target_unknown"
        show-icon
        title="存在结果未知的主机。请核对回执，系统不会自动重试这些目标。"
        type="warning"
        :closable="false" />
      <el-alert v-if="job.message" :title="job.message" :closable="false" type="info" />
      <p class="wf-wrap">
        {{ job.job_type === 'script' ? '脚本' : '模板' }} #{{ job.ref_id }} v{{ job.ref_version }} ·
        {{ job.risk_level }} · {{ job.operator_name }} · {{ formatTime(job.created_at) }}
      </p>
      <p v-if="job.policy" class="wf-muted">
        每批 {{ job.policy.batch_size }} 台 · 并发 {{ job.policy.concurrency }} · 当前步骤 {{ job.current_step }} ·
        {{ job.reviewer_id ? '审批人 #' + job.reviewer_id : '无需审批' }}
        <span v-if="job.retried_by"> · 已重试 #{{ job.retried_by }}</span>
      </p>
      <p v-if="job.binding_hash" class="wf-muted wf-wrap">执行校验值 {{ job.binding_hash }}</p>
      <el-table v-if="job.steps?.length" :data="job.steps" class="wf-table" size="small">
        <el-table-column prop="ordinal" label="顺序" width="64" />
        <el-table-column prop="name" label="步骤" min-width="130" />
        <el-table-column label="状态" width="110"
          ><template #default="{ row }">{{ states[row.status] || row.status }}</template></el-table-column
        >
        <el-table-column label="关联任务" min-width="120"
          ><template #default="{ row }">{{ row.task_ids?.join(', ') || row.task_id || '—' }}</template></el-table-column
        >
        <el-table-column prop="message" label="说明" min-width="120" />
      </el-table>
      <div class="wf-bar">
        <el-input v-model="text" placeholder="筛选主机、IP 或资源编号" clearable />
        <el-select v-model="filter" placeholder="所有状态" clearable>
          <el-option
            v-for="s in [...new Set(job.targets.map((t) => t.state))]"
            :key="s"
            :value="s"
            :label="states[s] || s" />
        </el-select>
        <span class="wf-muted">{{ filtered.length }} 台</span>
      </div>
      <el-table :data="filtered.slice((page - 1) * 50, page * 50)" row-key="id">
        <el-table-column type="expand"
          ><template #default="{ row }">
            <pre class="wf-code">{{ pretty(row.result || row.message || '尚无回执') }}</pre>
          </template></el-table-column
        >
        <el-table-column prop="wave" label="批次" width="65" />
        <el-table-column label="主机" min-width="155"
          ><template #default="{ row }"
            >{{ row.hostname || row.resource_id }}
            <div class="wf-muted">{{ row.ip }}</div></template
          ></el-table-column
        >
        <el-table-column label="状态" width="115"
          ><template #default="{ row }"
            ><el-tag :type="tone(row.state)">{{ states[row.state] || row.state }}</el-tag></template
          ></el-table-column
        >
        <el-table-column label="任务" width="82"
          ><template #default="{ row }">{{ row.task_id || '—' }}</template></el-table-column
        >
        <el-table-column label="退出码" width="78"
          ><template #default="{ row }">{{ row.exit_code < 0 ? '—' : row.exit_code }}</template></el-table-column
        >
        <el-table-column prop="message" label="回执" min-width="162" show-overflow-tooltip />
      </el-table>
      <el-pagination
        v-model:current-page="page"
        small
        :total="filtered.length"
        :page-size="50"
        layout="prev,pager,next"
        hide-on-single-page />
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed, watch } from 'vue';
import { jobApi, type JobExecutionView } from '@/manage/api/jobs';
import { formatTime, useAction, pretty, states, tone } from './shared';

const props = defineProps<{ jobId: number; project: number; canEdit: boolean }>();
const emit = defineEmits<{ close: []; retry: [id: number] }>();
const job = ref<JobExecutionView>();
const { run, busy, confirm } = useAction();
const filter = ref('');
const text = ref('');
const page = ref(1);
watch([filter, text], () => {
  page.value = 1;
});
const filtered = computed(
  () =>
    job.value?.targets?.filter(
      (t) =>
        (!filter.value || filter.value === t.state) &&
        [t.hostname, t.ip, t.resource_id].join(' ').toLowerCase().includes(text.value.trim().toLowerCase()),
    ) || [],
);
const active = computed(() => ['pending', 'running', 'unknown'].includes(job.value?.status || ''));
const mayRetry = computed(() => {
  const j = job.value;
  return (
    j &&
    !j.cancel_requested &&
    !j.retried_by &&
    !j.target_unknown &&
    ['partial', 'failed'].includes(j.status) &&
    (j.current_step <= 1 || j.job_type === 'script') &&
    j.targets.some((t) => t.state === 'failed')
  );
});
function load() {
  return run(async () => {
    job.value = (await jobApi.getExecution(props.project, props.jobId)).execution;
  });
}
function operate(action: 'cancel' | 'reconcile') {
  return run(async () => {
    const cancel = action === 'cancel';
    await confirm(
      cancel ? '将阻止后续批次，已经执行的操作不会回滚。' : '将核对已收到的回执，满足策略时可能派发下一批。',
      cancel ? '取消作业' : '核对回执',
      cancel ? '确认取消' : '继续核对',
    );
    job.value = (
      await (cancel ? jobApi.cancelExecution : jobApi.reconcileExecution)(props.project, props.jobId)
    ).execution;
  });
}
let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  load();
  timer = setInterval(() => {
    if (active.value && !document.hidden) load();
  }, 5000);
});
onBeforeUnmount(() => clearInterval(timer));
</script>
