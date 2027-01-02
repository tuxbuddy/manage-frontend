<template>
  <el-drawer
    :model-value="true"
    title="创建修复草稿"
    size="min(710px,100%)"
    :close-on-click-modal="false"
    :show-close="!busy"
    :close-on-press-escape="!busy"
    @close="emit('close')">
    <el-alert
      type="info"
      title="草稿只记录主机和软件包，审批并确认后才会下发。需要重启时另行审批。"
      :closable="false"
      show-icon
      class="wf-table" />
    <el-form label-position="top" :disabled="busy">
      <el-form-item label="计划名称" required><el-input v-model="form.name" maxlength="128" /></el-form-item>
      <template v-if="initial.findings">
        <div class="wf-bar">
          <b
            >选中 {{ initial.findings.length }} 项 ·
            {{ new Set(initial.findings.map((t) => t.agent_id)).size }} 台主机</b
          >
          <span v-if="initial.source" class="wf-muted">诊断任务 #{{ initial.source.diagnosis_task_id }}</span>
        </div>
        <el-table :data="initial.findings" row-key="finding_id" max-height="240" class="wf-table">
          <el-table-column label="主机" min-width="125"
            ><template #default="{ row }">{{ row.hostname || row.resource_id }}</template></el-table-column
          >
          <el-table-column label="修复项" min-width="154"
            ><template #default="{ row }"
              >{{ row.package }}
              <div class="wf-muted">{{ row.cve || row.advisory_id }}</div></template
            ></el-table-column
          >
          <el-table-column prop="fixed_version" label="修复版本" min-width="124" />
        </el-table>
      </template>
      <template v-else>
        <el-form-item label="基线" required>
          <el-select v-model="form.baseline" filterable placeholder="选择评估基线" @change="form.targets = []">
            <el-option v-for="v in baselines" :key="v.id" :label="v.name" :value="v.id" />
          </el-select>
        </el-form-item>
        <workflow-targets v-model="form.targets" :project="project" />
        <p class="wf-muted">按所选基线匹配主机上所有缺失的修复版本。提交前请确认主机均在基线范围内。</p>
      </template>
      <div class="wf-grid">
        <el-form-item label="每批主机数"
          ><el-input-number v-model="form.policy.batch_size" :min="1" :max="500" :precision="0"
        /></el-form-item>
        <el-form-item label="容许失败台数"
          ><el-input-number v-model="form.policy.max_failures" :min="0" :max="500" :precision="0"
        /></el-form-item>
      </div>
      <div class="wf-grid">
        <el-form-item label="维护窗口开始（UTC）"
          ><el-input v-model="form.policy.window_start" placeholder="HH:MM"
        /></el-form-item>
        <el-form-item label="维护窗口结束（UTC）"
          ><el-input v-model="form.policy.window_end" placeholder="HH:MM"
        /></el-form-item>
      </div>
      <p class="wf-muted">窗口留空时不限制下发时段。超过允许的失败台数时，停止后续批次。</p>
    </el-form>
    <template #footer>
      <el-button :disabled="busy" @click="emit('close')">取消</el-button>
      <el-button
        type="primary"
        :loading="busy"
        :disabled="!form.name.trim() || (!initial.findings && (!form.baseline || !form.targets.length))"
        @click="save"
        >保存草稿</el-button
      >
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, onMounted, watch } from 'vue';
import { patchApi, remediationApi, type PatchBaseline } from '@/manage/api/patch';
import { useAction, requestKey } from './shared';
import { type DraftInput, selectedPayload } from './patchInputs';
import WorkflowTargets from './WorkflowTargets.vue';

const props = defineProps<{ project: number; initial: DraftInput }>();
const emit = defineEmits<{ close: []; created: [id: number] }>();
const { run, busy } = useAction();
const baselines = ref<PatchBaseline[]>([]);
const form = ref({
  name: props.initial.source?.suggested_plan.name || '',
  baseline: props.initial.baseline?.id,
  targets: [] as number[],
  policy: { window_start: '', window_end: '', batch_size: 10, max_failures: 0 },
});
let key = requestKey();
watch(
  form,
  () => {
    key = requestKey();
  },
  { deep: true },
);
function save() {
  return run(async () => {
    const { name, policy, baseline, targets } = form.value;
    if (!policy.batch_size || policy.max_failures == null) throw new Error('请填写批次和失败阈值');
    const data = props.initial.findings
      ? await remediationApi.createPlan(props.project, selectedPayload(props.initial, name, policy, key))
      : await patchApi.createPlan(props.project, {
        name,
        policy,
        baseline_id: baseline,
        selector: { agent_ids: targets },
        idempotency_key: key,
      });
    emit('created', data.plan.id);
  });
}
onMounted(() => {
  if (!props.initial.findings)
    run(async () => {
      baselines.value = (await patchApi.baselines(props.project)).list || [];
    });
});
</script>
