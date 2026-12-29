<template>
  <section class="incident" data-testid="incident-panel">
    <div v-if="!incidentId" class="row">
      <span>这条历史告警尚未关联故障。</span>
      <el-button type="primary" plain size="small" :loading="saving" @click="adopt">建立共享记录</el-button>
    </div>
    <div v-else-if="!detail || !record" class="row">
      <span>{{ failed ? '暂时无法读取故障记录' : '读取故障记录中' }}</span>
      <el-button v-if="failed" link type="primary" @click="load()">重试</el-button>
    </div>
    <template v-else>
      <header class="row">
        <strong>故障 #{{ record.id }}</strong>
        <el-tag size="small" :type="record.status === 'closed' ? 'info' : record.owner_id ? 'primary' : 'warning'">
          {{ record.status === 'merged' ? '已合并' : record.status === 'closed' ? '已结束' : record.owner_id ? '处理中' : '待认领' }}
        </el-tag>
        <span class="owner">{{ record.group_name }} · {{ record.owner_name || '未指派' }}</span>
        <el-button v-if="record.status === 'open' && !record.owner_id" size="small" type="primary"
          :loading="saving" :disabled="busy" @click="submit({ action: 'claim', version: record.version })">认领故障</el-button>
        <el-button link type="primary" @click="copy">复制交接链接</el-button>
        <el-button link type="primary" :loading="busy" :disabled="saving" @click="load()">刷新记录</el-button>
      </header>
      <div v-if="manualLink" class="row">
        <el-input :model-value="manualLink" readonly aria-label="交接链接" @focus="selectLink"/>
        <span>当前浏览器无法自动复制，请选中链接复制。</span>
      </div>
      <p v-if="record.claim_by">认领截止 {{ formatTime(record.claim_by) }}</p>
      <el-alert v-if="record.status === 'merged' && record.merged_into" type="info" :closable="false">
        <el-button type="primary" link @click="$emit('follow', record.merged_into)">查看合并后的故障 #{{ record.merged_into }}</el-button>
      </el-alert>
      <el-alert v-if="failed" type="warning" :closable="false" title="以下为上次读取的记录，请刷新。"/>
      <button type="button" class="expand" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起处置面板' : '展开处置与交接' }} · {{ detail.alerts.length }} 条告警
        · {{ candidates.length }} 个候选关联故障 · {{ dutySource[record.assignment_source] }}
      </button>
      <div v-if="expanded" class="workspace">
        <div v-if="record.status === 'open'" class="actions">
          <el-button size="small" @click="begin('note')">添加处置记录</el-button>
          <template v-if="detail.can_manage">
            <el-button size="small" @click="begin('handoff')">更新交接</el-button>
            <el-button size="small" @click="begin('assign')">指派成员</el-button>
            <el-button size="small" @click="begin('transfer')">转给其他组</el-button>
            <el-button size="small" @click="begin('close')">结束故障</el-button>
          </template>
          <span v-else>负责人或项目管理员可更新交接、转派和结束故障。</span>
        </div>
        <el-button v-else-if="record.status === 'closed' && (detail.can_manage || !record.owner_id)"
          size="small" @click="begin('reopen')">重开故障</el-button>
        <el-form v-if="form" class="editor" label-position="top" :disabled="saving || busy"
          @submit.prevent="submit(form)">
          <strong data-testid="incident-edit-target">{{ dutyVerbs[form.action] }} · 故障 #{{ record.id }}</strong>
          <div v-if="conflict" role="status" class="draft-notice" data-testid="handoff-conflict">
            <strong>故障记录已变更，草稿尚未提交。</strong>
            <template v-if="canContinue">
              <template v-if="form.action === 'handoff'">
                <p><b>最新影响范围</b> {{ record.impact || '未填写' }}</p>
                <p><b>草稿影响范围</b> {{ form.impact || '未填写' }}</p>
                <p><b>最新下一步</b> {{ record.next_step || '未填写' }}</p>
                <p><b>草稿下一步</b> {{ form.next_step || '未填写' }}</p>
              </template>
              <p>请先核对第 {{ record.version }} 版，再决定是否沿用草稿。沿用后仍需确认提交。</p>
              <el-button size="small" :disabled="failed" @click="continueEditing">已核对，沿用草稿</el-button>
            </template>
            <p v-else>当前状态或权限不允许直接提交，请保留所需内容并重新选择操作。</p>
          </div>
          <template v-if="form.action === 'handoff'">
            <el-form-item label="影响范围">
              <el-input v-model="form.impact" aria-label="影响范围" placeholder="已确认与待核实的范围"/>
            </el-form-item>
            <el-form-item label="下一步">
              <el-input v-model="form.next_step" aria-label="下一步" placeholder="下一位值班人应核对什么"/>
            </el-form-item>
            <span v-if="handoffLimit" role="status" class="field-error" data-testid="handoff-limit">{{ handoffLimit }}</span>
          </template>
          <template v-else>
            <el-select v-if="form.action === 'assign'" v-model="form.owner_id" placeholder="选择项目成员" filterable>
              <el-option v-for="m in members" :key="m.user_id" :value="m.user_id"
                :label="(m.display_name || m.username) + ' · #' + m.user_id"/>
            </el-select>
            <el-select v-if="form.action === 'transfer'" v-model="form.group_name" placeholder="选择责任组">
              <el-option v-for="g in groups" :key="g" :value="g" :label="g" :disabled="g === record.group_name"/>
            </el-select>
            <p v-if="form.action === 'merge'">将 #{{ form.related_id }} 的全部 {{ mergeCount }} 条告警合入本记录。请先核实资源关系。</p>
            <p v-if="form.action === 'split'">告警 #{{ form.alert_id }} 将保留原始证据并建立新故障。</p>
            <p v-if="form.action === 'close' || form.action === 'reopen'">只改变故障处理状态，告警信号和复测结论保持原样。</p>
            <el-input v-model="form.note" type="textarea" aria-label="处置说明"
              :placeholder="['assign', 'transfer'].includes(form.action) ? '交接说明（可选）' : '请填写依据或处置动作'"/>
            <span v-if="noteLength > 1024" role="status" class="field-error" data-testid="note-limit">
              处置说明不超过 1024 字，当前 {{ noteLength }} 字。请缩短后再提交。
            </span>
          </template>
          <div class="actions">
            <el-button native-type="submit" size="small" type="primary" :disabled="!valid" :loading="saving">
              确认{{ dutyVerbs[form.action] }}
            </el-button>
            <el-button size="small" @click="reset">取消</el-button>
          </div>
        </el-form>
        <h4>原始告警</h4>
        <div v-for="a in detail.alerts" :key="a.id" class="row sub" data-testid="member-alert">
          <span class="owner">#{{ a.id }} · {{ a.rule_name || a.kind }} · {{ stateLabel(a) }} · {{ a.target_value || a.resource_id }}</span>
          <el-button v-if="a.id !== alert?.id" link type="primary" @click="$emit('view', a.id)">查看证据</el-button>
          <el-button v-if="detail.can_manage && detail.alerts.length > 1 && record.status === 'open'" link type="primary"
            @click="begin('split', a)">拆分</el-button>
        </div>
        <template v-if="candidates.length">
          <h4>候选关联</h4>
          <p>同项目、同节点、同资源，触发时间前后 10 分钟。每个未结束故障展示最近触发的匹配告警，最多 30 个故障。合并前请核实共同原因。</p>
          <div v-for="a in candidates" :key="a.incident_id" class="row sub" data-testid="candidate-incident">
            <span class="owner">
              <b class="peer-title">故障 #{{ a.incident_id }} · 告警 #{{ a.id }}</b>
              {{ a.rule_name || a.kind }} · {{ a.target_value || a.resource_id }}
              <small>触发于 {{ formatTime(a.fired_at) }}</small>
            </span>
            <div class="actions peer-actions">
              <el-button link type="primary" @click="$emit('view', a.id)">核对告警</el-button>
              <el-button v-if="a.incident_id && detail.can_manage" link type="primary"
                :disabled="busy || saving || failed" @click="begin('merge', a)">合并故障 #{{ a.incident_id }}</el-button>
            </div>
          </div>
        </template>
        <h4>处置时间线</h4>
        <incident-timeline :detail="detail" @access-denied="loseAccess"/>
        <delivery-log v-if="alert" :project="project" :alert="alert.id" :revision="record.version"/>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { formatTime } from '@/manage/format';
import { manageApi, type AlertInstance, type ProjectMember } from '@/manage/api';
import { dutyApi, type DutyAction, type IncidentDetail } from '@/manage/api/incident';
import { notifyError } from '@/manage/notify';
import { dutySource, dutyVerbs, incidentCandidates, matchesMergeSource, readAccessDenied } from '../utils/incident';
import { stateLabel } from '../utils/alert-signal';
import DeliveryLog from './DeliveryLog.vue';
import IncidentTimeline from './IncidentTimeline.vue';

const props = defineProps<{ project: number; incidentId: number; alert?: AlertInstance; open?: boolean }>();
const emit = defineEmits<{
  (event: 'changed', alert?: number): void;
  (event: 'view', id: number): void;
  (event: 'follow', id: number): void;
  (event: 'access-denied'): void;
}>();
const router = useRouter();
const detail = ref<IncidentDetail>();
const record = computed(() => detail.value?.incident);
const candidates = computed(() => incidentCandidates(detail.value, props.alert?.id));
const expanded = ref(!!props.open);
const manualLink = ref('');
const busy = ref(false);
const saving = ref(false);
const failed = ref(false);
const members = ref<ProjectMember[]>([]);
const groups = ref<string[]>([]);
const form = ref<DutyAction>();
const mergeCount = ref(0);
let request = 0;
let editing = 0;
let alive = true;
const permitted = computed(() => {
  const current = record.value;
  const action = form.value?.action;
  if (!current || !action) return false;
  if (action === 'reopen') return current.status === 'closed' && (detail.value?.can_manage || !current.owner_id);
  return current.status === 'open' && (action === 'note' || detail.value?.can_manage);
});
const conflict = computed(() => !!form.value && (!permitted.value || form.value.version !== record.value?.version));
const canContinue = computed(() => permitted.value && (form.value?.action === 'handoff' || form.value?.action === 'note'));
function continueEditing() {
  if (!form.value || !record.value || !canContinue.value || failed.value || busy.value || saving.value) return;
  form.value.version = record.value.version;
}
// Match the service's strings.TrimSpace and rune counts. HTML maxlength
// counts UTF-16 units and silently truncates pasted text before validation.
function dutyText(text?: string) {
  if (!text) return '';
  let start = 0;
  let end = text.length;
  const space = /\p{White_Space}/u;
  while (start < end && space.test(text[start])) start += 1;
  while (end > start && space.test(text[end - 1])) end -= 1;
  return text.slice(start, end);
}
const noteLength = computed(() => Array.from(dutyText(form.value?.note)).length);
const impactText = computed(() => dutyText(form.value?.impact));
const nextText = computed(() => dutyText(form.value?.next_step));
const handoffLimit = computed(() => {
  if (form.value?.action !== 'handoff') return '';
  const control = /\p{Cc}/u;
  if (control.test(impactText.value) || control.test(nextText.value)) return '请删除交接内容中的制表符等控制字符。';
  const impact = Array.from(impactText.value).length;
  const next = Array.from(nextText.value).length;
  if (impact > 512 || next > 512) return '影响范围和下一步各不超过 512 字。';
  // The service stores both trimmed values with " → " in the 1024-character event.
  if (impact + next > 1021) return '两项合计不超过 1021 字，请缩短后再提交。';
  return '';
});
const valid = computed(() => {
  const action = form.value;
  if (!action || !record.value || conflict.value || failed.value || noteLength.value > 1024) return false;
  switch (action.action) {
  case 'assign': return !!action.owner_id;
  case 'transfer': return !!action.group_name && action.group_name !== record.value.group_name;
  case 'handoff': return !!nextText.value && !!impactText.value && !handoffLimit.value;
  case 'merge': return !!action.related_version && noteLength.value > 0;
  default: return noteLength.value > 0;
  }
});
function reset() {
  editing += 1;
  form.value = undefined;
}
function loseAccess() {
  request += 1;
  detail.value = undefined;
  busy.value = false;
  failed.value = true;
  manualLink.value = '';
  reset();
  emit('access-denied');
}
async function load(background = false) {
  if (background && (busy.value || saving.value)) return;
  request += 1;
  const token = request;
  if (!props.incidentId) return;
  busy.value = !background;
  try {
    const v = await dutyApi.detail(props.project, props.incidentId, props.alert?.id);
    if (token !== request) return;
    if (v.incident.id !== props.incidentId || v.incident.project_id !== props.project) {
      failed.value = true;
      return;
    }
    detail.value = v;
    failed.value = false;
  } catch (error) {
    if (token !== request) return;
    failed.value = true;
    if (readAccessDenied(error)) loseAccess();
  } finally {
    if (token === request) busy.value = false;
  }
}
watch(() => [props.project, props.incidentId, props.alert?.id], (current, previous) => {
  // A refreshed alert object can refer to the same incident. Keep the editor
  // mounted and let the version check protect writes across concurrent reads.
  if (previous && current.every((id, i) => id === previous[i])) {
    load(true);
    return;
  }
  detail.value = undefined;
  failed.value = false;
  busy.value = false;
  manualLink.value = '';
  reset();
  load();
}, { immediate: true });
onUnmounted(() => { alive = false; request += 1; reset(); });


async function begin(action: DutyAction['action'], alert?: AlertInstance) {
  const i = record.value;
  if (!i || saving.value) return;
  reset();
  const token = editing;
  const input: DutyAction = { action, version: i.version };
  try {
    if (action === 'split') input.alert_id = alert?.id;
    if (action === 'handoff') { input.impact = i.impact; input.next_step = i.next_step; }
    if (action === 'assign') {
      const data = await manageApi.listMembers(props.project);
      if (token !== editing) return;
      members.value = data.list;
    }
    if (action === 'transfer') {
      const data = await dutyApi.policy(props.project);
      if (token !== editing) return;
      groups.value = data.groups;
    }
    if (action === 'merge' && alert?.incident_id) {
      const source = await dutyApi.detail(props.project, alert.incident_id, alert.id);
      if (token !== editing) return;
      if (!matchesMergeSource(alert, source)) {
        ElMessage.warning('候选故障已结束或告警归属已变化，正在刷新候选关联');
        await load();
        return;
      }
      if (source.incident.owner_id && !source.can_manage) {
        ElMessage.warning('候选故障已有其他负责人，请联系对方核实');
        return;
      }
      input.related_id = source.incident.id;
      input.related_version = source.incident.version;
      mergeCount.value = source.alerts.length;
    }
    if (token === editing) form.value = input;
  } catch (err) {
    if (token === editing) notifyError(err, '无法读取处置所需信息');
  }
}
async function submit(input: DutyAction) {
  if (saving.value || busy.value || !record.value) return;
  if (input.action !== 'claim' && !valid.value) return;
  const id = props.incidentId;
  request += 1;
  saving.value = true;
  try {
    const result = await dutyApi.act(props.project, id, input);
    if (!alive || id !== props.incidentId || result.project_id !== props.project) return;
    reset();
    ElMessage.success(`已${dutyVerbs[input.action]} · 故障 #${result.id}`);
    if (input.action === 'split' && input.alert_id === props.alert?.id) {
      emit('changed', input.alert_id);
    } else {
      await load();
      if (alive) emit('changed');
    }
  } catch (err) {
    if (alive && id === props.incidentId) {
      notifyError(err, '处置失败，请核对最新记录');
      await load();
    }
  } finally {
    if (alive) saving.value = false;
  }
}
async function adopt() {
  if (!props.alert || saving.value) return;
  const { id } = props.alert;
  saving.value = true;
  try {
    const result = await dutyApi.adopt(id);
    if (alive && props.alert.id === id && result.project_id === props.project) emit('changed', id);
  } catch (err) {
    if (alive) notifyError(err, '建立故障记录失败');
  } finally {
    if (alive) saving.value = false;
  }
}
function selectLink(event: FocusEvent) { (event.target as HTMLInputElement)?.select(); }
async function copy() {
  const target = router.resolve({ path: '/manage/alerts', query: {
    project_id: props.project, alert_id: props.alert?.id, incident_id: props.incidentId,
  } });
  const link = new URL(target.href, window.location.href).href;
  try {
    await navigator.clipboard.writeText(link);
    if (alive) ElMessage.success('已复制，仅拥有项目权限的人可查看');
  } catch {
    if (alive) manualLink.value = link;
  }
}
</script>

<style scoped lang="less">
.incident { font-size: 13px; margin-bottom: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.row, .actions { display: flex; gap: 8px 12px; flex-wrap: wrap; align-items: center; }
.row strong { font-size: 15px; }
.owner { flex: 1; min-width: 115px; }
.el-button + .el-button { margin-left: 0; }
.expand { color: var(--el-color-primary); font: inherit; padding: 0; background: none; border: none; cursor: pointer; margin-top: 6px; text-align: left; }
.workspace { padding: 12px 16px; border: 1px solid var(--el-border-color-lighter); border-radius: 8px; margin: 10px 0; }
.sub { padding: 6px 0; border-bottom: 1px solid var(--el-border-color-extra-light); }
h4 { font-size: 14px; margin: 16px 0 6px; }
p, small { color: var(--el-text-color-secondary); margin: 6px 0; }
small { display: block; }
.editor { background: var(--el-fill-color-lighter); padding: 14px; border-radius: 8px; display: grid; gap: 10px; margin-top: 12px; }
.editor .el-form-item { margin-bottom: 0; }
.field-error { color: var(--el-color-danger-dark-2); }
.draft-notice {
  border-inline-start: 3px solid var(--el-color-warning);
  padding: 6px 10px;
  background: var(--el-bg-color);
  min-width: 0;
}
.draft-notice p { color: var(--el-text-color-regular); white-space: pre-wrap; }
.draft-notice b { margin-inline-end: 6px; }
.peer-title { display: block; color: var(--el-text-color-primary); margin-bottom: 2px; }
@media (max-width: 540px) {
  .sub { gap: 0 12px; padding-block: 10px; }
  .sub .owner { flex-basis: 100%; min-width: 0; }
  .peer-actions { gap: 6px 18px; }
  .peer-actions .el-button { min-height: 32px; white-space: normal; }
}
</style>
