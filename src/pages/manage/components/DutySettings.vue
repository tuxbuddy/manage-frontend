<template>
  <section v-loading="busy" class="duty-settings" data-testid="duty-settings">
    <div class="head">
      <h3>项目值班</h3>
      <el-button link type="primary" @click="refresh">刷新策略</el-button>
    </div>
    <el-alert v-if="error" type="warning" :closable="false" title="无法获取值班策略，请刷新。"/>
    <template v-else-if="data && policy">
      <el-alert v-if="!data.active_channels" type="warning" :closable="false"
        title="没有启用的匹配渠道。请由超级管理员在通知渠道中绑定本项目。"/>
      <el-alert v-else-if="data.default_channels === 0" type="warning" :closable="false"
        title="项目值班组没有可用渠道，无法接收归属不明的告警。"/>
      <el-alert v-if="data.policy.claim_timeout_sec && data.escalation_channels === 0" type="warning"
        :closable="false" :title="`后备组 ${data.policy.escalation_group} 没有可用渠道。超时转派后只能在故障队列查看。`"/>
      <p v-if="data.active_channels">
        已保存的策略匹配 {{ data.policy.external_only ? '外部同步' : '项目值班' }}渠道 {{ data.default_channels }} 个
        <template v-if="data.policy.claim_timeout_sec">，后备组渠道 {{ data.escalation_channels }} 个</template>。
        实际投递还取决于环境、告警级别和维护期。
      </p>
      <p v-if="!data.admin">当前账号可以查看策略，项目管理员可以修改。</p>
      <el-form :disabled="!data.admin || saving" label-position="top" @submit.prevent="save">
        <div class="grid">
          <el-form-item label="项目值班组">
            <el-input v-model="policy.default_group" maxlength="128" aria-label="项目值班组"/>
          </el-form-item>
          <el-form-item label="值班方式">
            <el-switch v-model="policy.external_only" active-text="外部排班，仅同步状态和回链"/>
          </el-form-item>
          <el-form-item v-if="!policy.external_only" label="认领时限（秒，0 表示不转派）">
            <el-input-number v-model="policy.claim_timeout_sec" :min="0" :max="604800" :step="60" :precision="0"/>
          </el-form-item>
          <el-form-item v-if="!policy.external_only && policy.claim_timeout_sec" label="超时转派到">
            <el-input v-model="policy.escalation_group" maxlength="128" aria-label="超时转派到"/>
          </el-form-item>
        </div>
        <p v-if="policy.external_only">仅发送到本项目标为状态同步的 Webhook。请在外部平台管理排班和呼叫静默。</p>
        <p v-else>优先匹配 Ark 归属与本项目责任组。无法确认唯一归属时回到项目值班组。超时只转派一次，需为后备组绑定通知渠道。</p>
        <p v-if="data.admin">更新策略会同步未关闭故障的默认组和认领时限，保留已有负责人和手动转组，不重发历史通知。</p>
        <el-button v-if="data.admin" type="primary" native-type="submit" :loading="saving">保存值班策略</el-button>
      </el-form>
      <div class="head">
        <h3>维护静默</h3>
        <el-button v-if="data.admin" plain @click="startMute">新增维护期</el-button>
      </div>
      <p>静默只抑制本地呼叫。告警、故障记录和外部状态同步继续保留。未指定条件时覆盖本项目全部告警。</p>
      <el-form v-if="editing" label-position="top" :disabled="saving" @submit.prevent="create">
        <div class="grid">
          <el-form-item label="开始时间">
            <el-date-picker v-model="start" type="datetime" :clearable="false"/>
          </el-form-item>
          <el-form-item label="结束时间">
            <el-date-picker v-model="end" type="datetime" :clearable="false"/>
          </el-form-item>
          <el-form-item label="责任组">
            <el-select v-model="mute.group_name" clearable placeholder="全部责任组">
              <el-option v-for="g in data.groups" :key="g" :label="g" :value="g"/>
            </el-select>
          </el-form-item>
          <el-form-item label="告警级别">
            <el-select v-model="mute.severity" clearable placeholder="全部级别">
              <el-option v-for="(label, value) in severities" :key="value" :label="label" :value="value"/>
            </el-select>
          </el-form-item>
          <el-form-item label="节点 ID">
            <el-input-number v-model="mute.agent_id" :min="1" :precision="0" placeholder="全部节点"/>
          </el-form-item>
          <el-form-item label="指标或事件名">
            <el-input v-model="mute.kind" maxlength="64" placeholder="全部指标和事件"/>
          </el-form-item>
        </div>
        <el-form-item label="维护原因">
          <el-input v-model="mute.reason" maxlength="512" placeholder="填写变更内容或工单号" aria-label="维护原因"/>
        </el-form-item>
        <template v-if="broadMute">
          <el-checkbox v-model="confirmed">确认对本项目全部告警静默</el-checkbox>
          <p>修改范围、时间或维护原因后，请重新确认。</p>
        </template>
        <div class="actions">
          <el-button type="primary" native-type="submit" :loading="saving" :disabled="!mute.reason.trim() || broadMute && !confirmed">创建静默</el-button>
          <el-button @click="editing = false">取消</el-button>
        </div>
      </el-form>
      <p v-if="!data.silences?.length">暂无生效或计划中的维护期</p>
      <article v-for="item in data.silences" :key="item.id">
        <div>
          <strong>#{{ item.id }} · {{ item.reason }}</strong>
          <p>{{ formatTime(item.starts_at) }} 至 {{ formatTime(item.ends_at) }} · {{ item.created_by_name }}</p>
          <span>{{ item.group_name || '全部组' }} · {{ item.agent_id ? '节点 #' + item.agent_id : '全部节点' }}
            · {{ item.kind || '全部指标' }} · {{ severities[item.severity] || '全部级别' }}</span>
        </div>
        <el-popconfirm v-if="data.admin" title="确认结束这条维护静默？" @confirm="cancel(item.id)">
          <template #reference><el-button link type="danger" :disabled="saving">结束静默</el-button></template>
        </el-popconfirm>
      </article>
    </template>
    <telemetry-status :project="project"/>
    <delivery-log :project="project" @view="$emit('view', $event)"/>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue';
import { ElMessage } from 'element-plus';
import { dutyApi, type Duty, type DutyPolicy, type MuteInput } from '@/manage/api/incident';
import { notifyError } from '@/manage/notify';
import { formatTime } from '@/manage/format';
import DeliveryLog from './DeliveryLog.vue';
import TelemetryStatus from './TelemetryStatus.vue';

const props = defineProps<{ project: number }>();
defineEmits<{ (event: 'view', id: number): void }>();
const data = ref<Duty>();
const policy = ref<DutyPolicy>();
const busy = ref(false);
const saving = ref(false);
const error = ref(false);
const editing = ref(false);
const confirmed = ref(false);
const start = ref(new Date());
const end = ref(new Date());
const severities: Record<string, string> = { info: '提示', warning: '警告', critical: '严重' };
function blank() { return { reason: '', group_name: '', kind: '', severity: '', agent_id: undefined as number | undefined }; }
const mute = ref(blank());
const broadMute = computed(() => !mute.value.agent_id && !mute.value.kind.trim()
  && !mute.value.group_name?.trim() && !mute.value.severity);
// Consent belongs to the exact edit. Clearing a filter may broaden a
// previously scoped action even if the resulting fields match an old form.
watch([mute, start, end, () => props.project], () => {
  confirmed.value = false;
}, { deep: true, flush: 'sync' });
let generation = 0;
let active = true;
async function refresh() {
  const id = props.project;
  if (!id) return;
  generation += 1;
  const request = generation;
  busy.value = true;
  try {
    const result = await dutyApi.policy(id);
    if (request !== generation || result.policy.project_id !== props.project) return;
    data.value = result;
    policy.value = { ...result.policy };
    error.value = false;
  } catch {
    if (request === generation) error.value = true;
  } finally {
    if (request === generation) busy.value = false;
  }
}
function startMute() {
  editing.value = true;
  confirmed.value = false;
  mute.value = blank();
  start.value = new Date();
  end.value = new Date(Date.now() + 3_600_000);
}
async function submit(fn: () => Promise<unknown>, message: string) {
  if (saving.value || !data.value?.admin) return;
  const { project } = props;
  saving.value = true;
  try {
    await fn();
    if (!active || props.project !== project) return;
    editing.value = false;
    ElMessage.success(message);
    await refresh();
  } catch (err) {
    if (active && props.project === project) notifyError(err, '操作失败，请核对权限和策略版本');
  } finally {
    if (active && props.project === project) saving.value = false;
  }
}
function save() {
  if (!policy.value) return;
  const next = { ...policy.value };
  if (next.external_only) next.claim_timeout_sec = 0;
  if (!next.claim_timeout_sec) next.escalation_group = '';
  submit(() => dutyApi.update(props.project, next), '值班策略已保存');
}
function create() {
  if (!editing.value || !mute.value.reason.trim() || (broadMute.value && !confirmed.value)) return;
  if (!Number.isFinite(start.value?.getTime()) || !Number.isFinite(end.value?.getTime())
    || end.value <= start.value || end.value.getTime() <= Date.now()
    || end.value.getTime() - start.value.getTime() > 90 * 86_400_000) {
    ElMessage.warning('请选择有效的维护时间，最长 90 天');
    return;
  }
  const input: MuteInput = { ...mute.value, starts_at: start.value.toISOString(), ends_at: end.value.toISOString() };
  const request = { ...input, confirm_all: broadMute.value && confirmed.value };
  submit(() => dutyApi.mute(props.project, request), '维护静默已创建');
}
function cancel(id: number) {
  submit(() => dutyApi.unmute(props.project, id), '已结束维护静默');
}
watch(() => props.project, () => {
  editing.value = false;
  saving.value = false;
  data.value = undefined;
  policy.value = undefined;
  refresh();
}, { immediate: true });
onUnmounted(() => { active = false; generation += 1; });
</script>
<style scoped lang="less">
.duty-settings { max-width: 1000px; margin: 0 auto; padding: 0 8px 24px; font-size: 14px; }
h3 { font-size: 16px; }
.head, article { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
form { border: 1px solid var(--el-border-color-lighter); border-radius: 8px; padding: 18px; margin: 12px 0; }
p, article { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); column-gap: 20px; }
article { border-top: 1px solid var(--el-border-color-lighter); padding: 12px 0; }
article p { margin: 3px 0; }
.actions { margin-top: 10px; }
@media (max-width: 660px) {
  .duty-settings {
    padding-inline: 0;
    overflow-wrap: anywhere;
  }
  .head, article, .actions {
    flex-wrap: wrap;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .actions .el-button { margin-left: 0; }
  form { padding: 12px; }
  form p { margin: 8px 0; }
  .duty-settings :deep(.el-button) { min-height: 40px; }
  .duty-settings :deep(.el-alert--warning .el-alert__title) {
    color: color-mix(in srgb, var(--el-color-warning) 45%, var(--el-text-color-primary));
  }
  form :deep(.el-checkbox), form :deep(.el-switch) {
    height: auto;
    min-height: 40px;
    max-width: 100%;
    white-space: normal;
  }
  form :deep(.el-switch__label), form :deep(.el-checkbox__label) {
    height: auto;
    min-width: 0;
    line-height: 1.5;
    white-space: normal;
  }
  form :deep(.el-input-number), form :deep(.el-date-editor.el-input) {
    width: 100%;
  }
}
</style>
