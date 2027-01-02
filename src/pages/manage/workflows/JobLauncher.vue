<template>
  <el-drawer
    :model-value="true"
    :title="retryId ? '重试失败主机 · #' + retryId : '发起作业'"
    size="min(710px, 100%)"
    :close-on-click-modal="false"
    :close-on-press-escape="!busy"
    :show-close="!busy"
    @close="emit('close')">
    <el-form v-if="!retryId && !preview" :disabled="busy" label-position="top">
      <el-radio-group v-model="kind" class="wf-bar" @change="choose(0)">
        <el-radio-button value="script">脚本</el-radio-button
        ><el-radio-button value="playbook">处置模板</el-radio-button>
      </el-radio-group>
      <div class="wf-grid">
        <el-form-item :label="kind === 'script' ? '脚本' : '处置模板'" required>
          <el-select v-model="item" placeholder="选择已发布版本" filterable @change="choose">
            <el-option v-for="d in choices" :key="d.id" :value="d.id" :label="d.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="版本" required
          ><el-input-number v-model="version" :min="1" :max="definition?.current_version || 1" :precision="0"
        /></el-form-item>
      </div>
      <workflow-targets v-model="targets" :project="project" />
      <el-form-item label="执行参数（JSON 对象）"
        ><el-input v-model="params" type="textarea" :rows="3" class="wf-code-input"
      /></el-form-item>
      <div class="wf-grid">
        <el-form-item label="每批台数"
          ><el-input-number v-model="policy.batch_size" :min="1" :max="500" :precision="0"
        /></el-form-item>
        <el-form-item label="并发上限"
          ><el-input-number v-model="policy.concurrency" :min="1" :max="500" :precision="0"
        /></el-form-item>
        <el-form-item label="容许失败台数"
          ><el-input-number v-model="policy.max_failures" :min="0" :max="5000" :precision="0"
        /></el-form-item>
        <el-form-item label="容许失败比例 (%)"
          ><el-input-number v-model="policy.failure_percent" :min="0" :max="100" :precision="0"
        /></el-form-item>
      </div>
      <p class="wf-muted">
        默认出现失败就停止后续批次。设置非零阈值时，超过任一已设置的阈值就会停止。结果未知的主机需先核实。
      </p>
    </el-form>
    <div v-else-if="preview">
      <div class="wf-bar">
        <el-tag :type="tone(preview.risk.level)">{{ preview.risk.level }}</el-tag>
        <b>{{ retryId ? '沿用原作业' : definition?.name }} · v{{ preview.version }}</b>
        <span class="wf-muted">{{ preview.steps }} 个步骤</span>
      </div>
      <div class="wf-grid">
        <div class="wf-panel">
          目标主机<strong>{{ preview.targets.length }}</strong>
        </div>
        <div class="wf-panel">
          每批最多<strong>{{ Math.min(preview.policy.batch_size, preview.policy.concurrency) }}</strong>
        </div>
        <div class="wf-panel">
          离线主机<strong>{{ preview.targets.filter((t) => !t.online).length }}</strong>
        </div>
      </div>
      <el-alert
        :closable="false"
        show-icon
        :type="preview.risk.blocked ? 'error' : preview.risk.requires_approval ? 'warning' : 'info'"
        :title="riskHint" />
      <p v-for="(m, i) in preview.risk.matches" :key="i" class="wf-muted">
        {{ m.level }} · {{ m.rule }} · {{ m.action === 'deny' ? '拒绝执行' : '需要审批' }}
      </p>
      <el-table :data="preview.targets" max-height="265" row-key="agent_id" class="wf-table">
        <el-table-column prop="agent_id" label="编号" width="70" />
        <el-table-column label="主机" min-width="145"
          ><template #default="{ row }"
            >{{ row.hostname || row.resource_id }}
            <div class="wf-muted">{{ row.ip }}</div></template
          ></el-table-column
        >
        <el-table-column label="系统" min-width="116"
          ><template #default="{ row }">{{ row.os_family }} {{ row.arch }}</template></el-table-column
        >
        <el-table-column label="连接" width="80"
          ><template #default="{ row }">{{ row.online ? '在线' : '离线' }}</template></el-table-column
        >
      </el-table>
      <div v-for="(action, i) in preview.actions" :key="i" class="wf-panel">
        <div class="wf-status">
          <b>{{ i + 1 }} · {{ action.name }}</b>
          <span v-if="action.script_id"
            >{{ action.interpreter }} · #{{ action.script_id }} v{{ action.script_version }}</span
          >
          <span v-else>物料 #{{ action.artifact_id }} → {{ action.target_path }}</span>
          <span class="wf-muted"
            >{{ action.timeout_sec }} 秒 · {{ action.continue_on_error ? '失败后继续' : '失败时停止' }}</span
          >
          <el-button v-if="action.script_id" type="primary" link :disabled="busy" @click="readScript(action)">{{
            bodies[action.sha256] ? '收起内容' : '核对脚本'
          }}</el-button>
        </div>
        <div class="wf-muted wf-wrap">SHA-256 {{ action.sha256 }}</div>
        <pre v-if="bodies[action.sha256]" class="wf-code">{{ bodies[action.sha256] }}</pre>
      </div>
      <div class="wf-muted wf-wrap">
        容许失败 {{ preview.policy.max_failures }} 台 · {{ preview.policy.failure_percent }}%<br />
        提交校验值 {{ preview.hash }}
      </div>
      <div v-if="!retryId">
        <h4>执行参数</h4>
        <pre class="wf-code">{{ params }}</pre>
      </div>
    </div>
    <el-empty v-else description="仅在核对失败主机后重试" />
    <template #footer>
      <div class="wf-bar">
        <el-button :disabled="busy" @click="emit('close')">取消</el-button>
        <el-button v-if="preview && !retryId" :disabled="busy" @click="reset">修改范围</el-button>
        <span class="wf-spacer" />
        <el-button
          v-if="!preview"
          type="primary"
          :disabled="!retryId && (!item || !targets.length || !version)"
          :loading="busy"
          @click="inspect"
          >预览作业</el-button
        >
        <el-button
          v-else-if="preview.risk.requires_approval && !credential"
          type="warning"
          :disabled="preview.risk.blocked || needsGlobal"
          :loading="busy"
          @click="approve"
          >审批本次执行</el-button
        >
        <el-button v-else type="primary" :disabled="preview.risk.blocked" :loading="busy" @click="submit"
          >确认执行</el-button
        >
      </div>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { manageSession } from '@/manage/api';
import {
  jobApi,
  type JobPreview,
  type PreviewAction,
  type JobScript,
  type JobPlaybook,
  type JobExecutionInput,
  type JobCredential,
} from '@/manage/api/jobs';
import { formatTime, useAction, parseFields, tone, requestKey } from './shared';
import WorkflowTargets from './WorkflowTargets.vue';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  project: number;
  initial: JobExecutionInput;
  scripts: JobScript[];
  templates: JobPlaybook[];
}>();
const emit = defineEmits<{ close: []; started: [id: number] }>();
const { busy, run, confirm } = useAction();
const retryId = props.initial.retry_of;
const kind = ref(props.initial.job_type || 'script');
const item = ref(props.initial.script_id || props.initial.playbook_id || 0);
const version = ref(props.initial.version || 1);
const targets = ref<number[]>([]);
const params = ref(JSON.stringify(props.initial.params || {}, null, 2));
const policy = ref({ batch_size: 10, concurrency: 10, max_failures: 0, failure_percent: 0 });
const choices = computed(() => (kind.value === 'script' ? props.scripts : props.templates));
const definition = computed(() => choices.value.find((d) => d.id === item.value));
const preview = ref<JobPreview>();
const bodies = ref<Record<string, string>>({});
const credential = ref<JobCredential>();
let frozen: JobExecutionInput = {};
const needsGlobal = computed(() => preview.value?.risk.level === 'L3' && !manageSession.user()?.is_super_admin);
const riskHint = computed(() => {
  if (preview.value?.risk.blocked) return '命中禁止执行规则';
  if (needsGlobal.value) return '本次作业需要全局管理员审批';
  if (credential.value) return `本次审批有效至 ${formatTime(credential.value.expires_at)}`;
  return preview.value?.risk.requires_approval
    ? '核对范围和风险后，单独审批本次作业。'
    : '本次检查无需审批，确认后下发。';
});
function readScript(action: PreviewAction) {
  return run(async () => {
    if (!action.script_id) return;
    if (bodies.value[action.sha256]) {
      delete bodies.value[action.sha256];
      return;
    }
    const data = await jobApi.getScript(props.project, action.script_id);
    const ver = data.script.versions?.find(
      (v) => v.version === action.script_version && v.content_hash === action.sha256,
    );
    if (!ver) {
      preview.value = undefined;
      credential.value = undefined;
      throw new Error('脚本与预览不一致，请重新预览');
    }
    bodies.value[action.sha256] = ver.content;
  });
}
function choose(id: number) {
  item.value = id;
  version.value = definition.value?.current_version || 1;
  params.value = '{}';
}
function reset() {
  bodies.value = {};
  preview.value = undefined;
  credential.value = undefined;
  frozen = {};
}
function inspect() {
  return run(async () => {
    const data: JobExecutionInput = retryId
      ? { retry_of: retryId }
      : {
        job_type: kind.value,
        script_id: kind.value === 'script' ? item.value : undefined,
        playbook_id: kind.value === 'playbook' ? item.value : undefined,
        version: version.value,
        params: parseFields(params.value),
        selector: { agent_ids: [...targets.value] },
        policy: { ...policy.value },
      };
    const { preview: p } = await jobApi.previewExecution(props.project, data);
    preview.value = p;
    frozen = { ...data, expected_hash: p.hash, idempotency_key: requestKey() };
  });
}
function approve() {
  return run(async () => {
    if (!preview.value) return;
    await confirm(
      `为 ${preview.value.targets.length} 台主机签发本次 ${preview.value.risk.level} 作业的一次性执行凭证？`,
      '审批作业',
      '确认审批',
    );
    credential.value = (await jobApi.grantApproval(props.project, frozen)).credential;
  });
}
function submit() {
  return run(async () => {
    if (!preview.value) return;
    await confirm(
      `将向 ${preview.value.targets.length} 台主机派发 v${preview.value.version} 作业，是否继续？`,
      '执行作业',
      '立即执行',
    );
    const data = { ...frozen, approval_token: credential.value?.token };
    try {
      const response = retryId
        ? await jobApi.retryExecution(props.project, retryId, data)
        : await jobApi.createExecution(props.project, data);
      emit('started', response.execution.id);
    } catch (e) {
      const { status } = e as { status?: number };
      if (status && status >= 400 && status < 500) reset();
      throw e;
    }
  });
}
onMounted(() => {
  if (retryId) inspect();
});
</script>
