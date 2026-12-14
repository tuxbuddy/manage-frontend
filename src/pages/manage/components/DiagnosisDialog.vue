<template>
  <!-- 按需诊断对话框（issue #11，manage-service#9 已交付；#48 高危凭证流）：
       模板白名单选择 + 审批创建 → 轮询进度 → 回看证据/制品 → 导出故障案例。
       medium/low：approved=true 布尔位；high：grant 签发一次性凭证 → 创建携带
       approval_token（拒绝 reason 原文进对话框，不吞回执）。
       模板只来自 GET /api/v1/diagnosis-templates（白名单），加载失败如实报错、不虚构模板。 -->
  <t-dialog
    :visible="visible"
    header="按需诊断"
    :footer="false"
    width="640px"
    :close-on-overlay-click="false"
    @visible-change="onVisibleChange"
  >
    <!-- 未创建：创建表单 -->
    <template v-if="!task">
      <t-alert
        v-if="loadError"
        theme="error"
        class="diag-dialog__alert"
        message="诊断模板加载失败，暂不能发起诊断（模板必须来自服务端白名单）。"
      />
      <t-form label-align="top">
        <t-form-item label="目标节点">
          <t-input :value="agentLabel" disabled />
        </t-form-item>
        <t-form-item label="诊断模板" :help="templateHelp">
          <t-select
            v-model="templateName"
            :options="templateOptions"
            filterable
            placeholder="选择白名单模板"
            :disabled="loadError"
          />
        </t-form-item>
        <t-form-item label="采样时长（秒）" :help="durationHelp">
          <t-input-number
            v-model="durationSec"
            :min="1"
            :max="durationMax"
            :steps="10"
            style="width: 100%"
            :disabled="loadError"
          />
        </t-form-item>
        <t-form-item>
          <t-checkbox v-model="approved" :disabled="loadError">
            {{ approveCheckboxLabel }}
          </t-checkbox>
        </t-form-item>
      </t-form>
      <t-alert
        v-if="submitError"
        theme="error"
        class="diag-dialog__alert"
        :message="submitError"
      />
      <div class="diag-dialog__actions">
        <t-space size="10px">
          <t-button variant="outline" @click="close">取消</t-button>
          <t-button theme="primary" :loading="creating" :disabled="loadError" @click="submit">
            发起诊断
          </t-button>
        </t-space>
      </div>
    </template>

    <!-- 已创建：进度轮询 + 证据/制品回看 -->
    <template v-else>
      <t-descriptions :column="2" border size="small">
        <t-descriptions-item label="任务 ID">
          <code class="diag-dialog__code">#{{ task.id }}</code>
        </t-descriptions-item>
        <t-descriptions-item label="状态">
          <t-tag :theme="diagnosisStatusTheme(task.status)" variant="light">
            {{ diagnosisStatusLabel(task.status) }}
          </t-tag>
        </t-descriptions-item>
        <t-descriptions-item label="模板">{{ task.template }}</t-descriptions-item>
        <t-descriptions-item label="采样时长">{{ task.duration_sec }}s</t-descriptions-item>
        <t-descriptions-item label="节点">#{{ task.agent_id }}</t-descriptions-item>
        <t-descriptions-item label="风险级别">{{ diagnosisRiskLabel(task.risk_level) }}</t-descriptions-item>
        <t-descriptions-item label="发起人">{{ task.operator_name || '-' }}</t-descriptions-item>
        <t-descriptions-item label="审批人">{{ task.approved_by_name || '-' }}</t-descriptions-item>
        <t-descriptions-item label="摘要" :span="2">{{ task.summary || '-' }}</t-descriptions-item>
        <t-descriptions-item v-if="task.message" label="说明" :span="2">{{ task.message }}</t-descriptions-item>
      </t-descriptions>

      <div class="diag-dialog__section">证据（evidence）</div>
      <pre v-if="evidenceText" class="diag-dialog__pre">{{ evidenceText }}</pre>
      <div v-else class="diag-dialog__empty">{{ evidenceHint }}</div>

      <template v-if="task.artifact">
        <div class="diag-dialog__section">制品（火焰图 / profile）</div>
        <div class="diag-dialog__artifact">
          <span class="diag-dialog__artifact-meta">
            #{{ task.artifact.artifact_id }} · {{ formatBytes(task.artifact.bytes) }}
            · 下载保障 {{ task.artifact.ttl_hours }}h
          </span>
          <t-button size="small" variant="outline" theme="primary" @click="downloadArtifact">
            下载制品
          </t-button>
        </div>
      </template>

      <div v-if="pollNote" class="diag-dialog__empty">{{ pollNote }}</div>

      <div class="diag-dialog__actions">
        <t-space size="10px">
          <t-button
            v-if="!terminal"
            size="small"
            variant="outline"
            theme="danger"
            :loading="canceling"
            @click="cancelTask"
          >
            取消任务
          </t-button>
          <t-button
            v-if="terminal && task.status === 'succeeded'"
            size="small"
            variant="outline"
            :loading="exporting"
            @click="exportCase"
          >
            导出故障案例
          </t-button>
          <t-button size="small" theme="primary" @click="close">关闭</t-button>
        </t-space>
      </div>
    </template>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { notifyError } from '@/manage/notify';
import {
  diagnosisApi,
  downloadFile,
  manageSession,
  type DiagnosisTask,
  type DiagnosisTemplate,
} from '@/manage/api';
import { formatBytes } from '@/manage/format';
import {
  diagnosisApprovalRejectText,
  diagnosisEvidenceText,
  diagnosisRiskLabel,
  diagnosisStatusLabel,
  diagnosisStatusTheme,
  isTerminalDiagnosisStatus,
  normalizeDiagnosisDuration,
  pickDiagnosisTemplate,
  validateDiagnosisCreate,
} from '@/pages/manage/utils/diagnosis';

const props = defineProps<{
  visible: boolean;
  /** 目标节点（事件下钻时取 event.agent_id，页面入口取当前节点筛选）。 */
  agentId: number;
  projectId: number;
}>();

const emit = defineEmits<{ (e: 'update:visible', value: boolean): void }>();

// ==================== 创建表单 ====================

const templates = ref<DiagnosisTemplate[]>([]);
const loadError = ref(false);
const templateName = ref('');
const durationSec = ref(60);
const approved = ref(false);
const creating = ref(false);
// 提交失败（含审批凭证拒绝 reason）原文展示区：不吞后端回执。
const submitError = ref('');

// ==================== 任务进度 ====================

const task = ref<DiagnosisTask | null>(null);
const canceling = ref(false);
const exporting = ref(false);
const pollNote = ref('');

const isSuperAdmin = manageSession.user()?.is_super_admin === true;

const agentLabel = computed(() => (props.agentId ? `#${props.agentId}` : '-'));

const templateOptions = computed(() =>
  templates.value.map((item) => ({
    value: item.Name,
    label: `${item.Name} · ${diagnosisRiskLabel(item.RiskLevel)}`,
  })),
);

const selectedTemplate = computed(() => pickDiagnosisTemplate(templates.value, templateName.value));

// 高危模板（RiskLevel=high）：审批载体是一次性凭证（manage-service#48），
// 勾选框只作意图确认，真正授权来自 grant → approval_token 两步流。
const isHighRisk = computed(() => selectedTemplate.value?.RiskLevel === 'high');

const approveCheckboxLabel = computed(() =>
  isHighRisk.value
    ? '我确认发起该高危诊断（将先签发一次性审批凭证，10 分钟内有效）'
    : '我确认发起该诊断（审批标记 approved=true）',
);

const templateHelp = computed(
  () =>
    selectedTemplate.value?.Description ||
    '模板来自服务端白名单（GET /api/v1/diagnosis-templates），前端不提供自定义模板',
);

const durationMax = computed(() => {
  const max = selectedTemplate.value?.MaxDurationSec || 0;
  return max > 0 ? max : 600;
});

const durationHelp = computed(() => {
  const tpl = selectedTemplate.value;
  const fallback = tpl && tpl.DefaultDurationSec > 0 ? tpl.DefaultDurationSec : 60;
  return `缺省 ${fallback}s，上限 ${durationMax.value}s（超出会被服务端拒绝）`;
});

const terminal = computed(() => (task.value ? isTerminalDiagnosisStatus(task.value.status) : false));

const evidenceText = computed(() => diagnosisEvidenceText(task.value?.evidence));

const evidenceHint = computed(() => {
  if (!task.value) return '';
  if (!terminal.value) return '任务未到终态，暂无内联证据';
  return '本次任务未回传内联证据（不代表无异常，详见任务消息与制品）';
});

function resetForm() {
  templates.value = [];
  loadError.value = false;
  templateName.value = '';
  durationSec.value = 60;
  approved.value = false;
  creating.value = false;
  submitError.value = '';
  task.value = null;
  canceling.value = false;
  exporting.value = false;
  pollNote.value = '';
}

async function loadTemplates() {
  loadError.value = false;
  try {
    const data = await diagnosisApi.templates();
    templates.value = data.list || [];
    if (templates.value.length) {
      templateName.value = templates.value[0].Name;
      durationSec.value = normalizeDiagnosisDuration(selectedTemplate.value, 0);
    } else {
      loadError.value = true;
    }
  } catch {
    templates.value = [];
    loadError.value = true;
  }
}

// ==================== 创建与轮询 ====================

const POLL_INTERVAL_MS = 2000;
// 轮询上限 5 分钟：超时如实提示「仍在执行」，不假装完成。
const MAX_POLLS = 150;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pollCount = 0;

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function startPolling(taskId: number) {
  stopPolling();
  pollCount = 0;
  pollTimer = setInterval(async () => {
    pollCount += 1;
    try {
      const data = await diagnosisApi.get(taskId);
      task.value = data.task;
      if (isTerminalDiagnosisStatus(data.task.status)) {
        stopPolling();
        return;
      }
    } catch {
      // 单轮查询失败不打断轮询，由计数上限统一兜底。
    }
    if (pollCount >= MAX_POLLS) {
      stopPolling();
      pollNote.value = '任务仍在执行，可稍后重新打开本对话框查看进度。';
    }
  }, POLL_INTERVAL_MS);
}

async function submit() {
  const reason = validateDiagnosisCreate({
    template: templateName.value,
    templates: templates.value,
    approved: approved.value,
    isSuperAdmin,
  });
  if (reason) {
    MessagePlugin.warning(reason);
    return;
  }
  if (!props.projectId) {
    MessagePlugin.warning('缺少项目作用域，无法发起诊断');
    return;
  }
  if (!props.agentId) {
    MessagePlugin.warning('缺少目标节点，无法发起诊断');
    return;
  }
  creating.value = true;
  submitError.value = '';
  try {
    const duration = normalizeDiagnosisDuration(selectedTemplate.value, durationSec.value);
    const target = {
      agent_id: props.agentId,
      template: templateName.value,
      duration_sec: duration,
    };
    if (isHighRisk.value) {
      // 高危两步流（manage-service#48）：先签发绑定执行参数哈希的一次性
      // 凭证，再以同一组参数携带 approval_token 创建——换参数/重放/过期
      // 会在消费处被拒，拒绝 reason 如实进对话框（见 submitError）。
      const grant = await diagnosisApi.grantApproval(props.projectId, target);
      const token = grant.approval?.token;
      if (!token) {
        throw new Error('审批凭证签发响应缺少 token 字段');
      }
      const data = await diagnosisApi.create(props.projectId, {
        ...target,
        approval_token: token,
      });
      task.value = data.task;
      startPolling(data.task.id);
    } else {
      // medium/low：布尔位路径与旧行为一致。
      const data = await diagnosisApi.create(props.projectId, {
        ...target,
        approved: true,
      });
      task.value = data.task;
      startPolling(data.task.id);
    }
  } catch (error) {
    // 审批拒绝（params_mismatch/consumed/expired/…）与普通错误都原文进
    // 对话框——不吞后端回执，用户能看懂「为什么被拒」。
    submitError.value = diagnosisApprovalRejectText(
      error instanceof Error ? error.message : '',
    ) || '发起诊断失败';
  } finally {
    creating.value = false;
  }
}

async function cancelTask() {
  if (!task.value) return;
  canceling.value = true;
  try {
    const data = await diagnosisApi.cancel(task.value.id);
    task.value = data.task;
    if (isTerminalDiagnosisStatus(data.task.status)) stopPolling();
  } catch (error) {
    notifyError(error, '取消诊断失败');
  } finally {
    canceling.value = false;
  }
}

// ==================== 结果动作（制品 / 案例导出） ====================

async function downloadArtifact() {
  const current = task.value;
  if (!current?.artifact) return;
  try {
    const path =
      current.artifact.download_path || `/api/v1/artifacts/${current.artifact.artifact_id}/download`;
    // 走带鉴权的 downloadFile（<a href> 直链会丢凭据）。
    await downloadFile(path, `diagnosis-task-${current.id}-artifact-${current.artifact.artifact_id}`);
  } catch (error) {
    notifyError(error, '下载制品失败');
  }
}

async function exportCase() {
  if (!task.value) return;
  exporting.value = true;
  try {
    // ai-service POST /api/v1/diagnosis-tasks/:id/export-case（经 /ai/ 反代）。
    await diagnosisApi.exportCase(task.value.id, { project_id: props.projectId });
    MessagePlugin.success('故障案例已导出');
  } catch (error) {
    // ai-service 未部署/能力关闭时如实透传（CASE_DISABLED 等），不伪装成功。
    notifyError(error, '导出故障案例失败');
  } finally {
    exporting.value = false;
  }
}

// ==================== 关闭 ====================

function close() {
  stopPolling();
  emit('update:visible', false);
}

function onVisibleChange(value: boolean) {
  if (!value) stopPolling();
  emit('update:visible', value);
}

// visible 监听放在脚本末尾：immediate 回调会触发 resetForm/stopPolling，
// 依赖的轮询状态（pollTimer 等）必须先完成初始化，避免 TDZ。
watch(
  () => props.visible,
  (open) => {
    if (open) {
      resetForm();
      loadTemplates();
    } else {
      stopPolling();
    }
  },
  // 挂载时已打开也要拉模板（页面直接以 visible=true 渲染的场景）。
  { immediate: true },
);

// 换模板/时长即清掉上一次的拒绝回执（reason 绑定的是上一组参数）。
watch([templateName, durationSec], () => {
  submitError.value = '';
});

onBeforeUnmount(() => stopPolling());

</script>

<style lang="less" scoped>
.diag-dialog__alert {
  margin-bottom: 12px;
}

.diag-dialog__section {
  margin: 14px 0 6px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  font-weight: 600;
}

.diag-dialog__code {
  font-size: 12px;
  word-break: break-all;
}

.diag-dialog__pre {
  max-height: 220px;
  padding: 10px;
  margin: 0;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  background: var(--td-gray-color-1);
  border-radius: 4px;
}

.diag-dialog__empty {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.diag-dialog__artifact {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  background: var(--td-gray-color-1);
  border-radius: 4px;
}

.diag-dialog__artifact-meta {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.diag-dialog__actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 12px;
  margin-top: 12px;
  border-top: 1px solid var(--td-component-border);
}
</style>
