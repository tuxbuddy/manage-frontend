<template>
  <div class="wf-bar">
    <el-button v-if="canEdit" type="primary" @click="openSchedule">新建定时作业</el-button>
    <el-button
      v-if="canEdit"
      @click="
        targets = [];
        groupName = '';
        groupOpen = true;
      "
      >保存主机组</el-button
    >
    <span class="wf-spacer" />
    <el-button :loading="busy" @click="load">刷新</el-button>
  </div>
  <el-alert
    title="Cron 按指定时区触发，维护窗口使用 UTC。作业创建后默认暂停，需要一次性审批时不会自动执行。"
    type="info"
    :closable="false"
    show-icon />
  <el-table :data="schedules" row-key="id" class="wf-table">
    <el-table-column label="作业 / 模板版本" min-width="170">
      <template #default="{ row }"
        >{{ row.name }}
        <div class="wf-muted">
          {{ templates.find((t) => t.id === row.playbook_id)?.name || '#' + row.playbook_id }} v{{
            row.playbook_version
          }}
        </div></template
      >
    </el-table-column>
    <el-table-column label="主机组" min-width="116"
      ><template #default="{ row }">{{
        groups.find((g) => g.id === row.target_selector_id)?.name || '#' + row.target_selector_id
      }}</template></el-table-column
    >
    <el-table-column label="Cron / 窗口（UTC）" min-width="160"
      ><template #default="{ row }"
        >{{ row.cron }} · {{ row.timezone }}
        <div v-if="row.notify" class="wf-muted">
          {{
            row.alert_next_attempt
              ? '通知待投递'
              : row.alert_status === 'firing'
                ? '告警中'
                : row.alert_status === 'resolved'
                  ? '告警已解除'
                  : '已启用告警'
          }}
        </div>
        <div class="wf-muted">
          {{ row.window_start ? row.window_start + ' – ' + row.window_end : '不限时段' }}
        </div></template
      ></el-table-column
    >
    <el-table-column label="状态" width="90"
      ><template #default="{ row }"
        ><el-tag :type="row.enabled ? 'success' : 'info'">{{ row.enabled ? '启用' : '暂停' }}</el-tag></template
      ></el-table-column
    >
    <el-table-column prop="last_result" label="最近结果" min-width="160" show-overflow-tooltip />
    <el-table-column label="下次执行（本地）" min-width="175"
      ><template #default="{ row }">{{ row.enabled ? formatTime(row.next_run_at) : '—' }}</template></el-table-column
    >
    <el-table-column v-if="canEdit" label="操作" fixed="right" width="124"
      ><template #default="{ row }">
        <el-button link type="primary" :disabled="busy" @click="operate(row, 'toggle')">{{
          row.enabled ? '暂停' : '启用'
        }}</el-button>
        <el-button link type="danger" :disabled="busy" @click="operate(row, 'delete')">删除</el-button>
      </template></el-table-column
    >
  </el-table>
  <h3>已保存的主机组</h3>
  <el-table :data="groups" row-key="id">
    <el-table-column prop="name" label="名称" min-width="155" />
    <el-table-column prop="last_resolved_count" label="最近匹配台数" width="132" />
    <el-table-column label="引用作业" min-width="150"
      ><template #default="{ row }">{{
        usingGroup(row.id)
          .map((t) => t.name)
          .join('、') || '—'
      }}</template></el-table-column
    >
    <el-table-column v-if="canEdit" label="操作" fixed="right" width="86"
      ><template #default="{ row }"
        ><el-button type="danger" link :disabled="busy || !!usingGroup(row.id).length" @click="removeGroup(row)"
          >删除</el-button
        ></template
      ></el-table-column
    >
  </el-table>
  <el-dialog v-model="groupOpen" title="保存主机组" width="min(510px,94vw)" destroy-on-close>
    <el-form label-position="top">
      <el-form-item label="主机组名称" required><el-input v-model="groupName" maxlength="128" /></el-form-item>
      <workflow-targets v-model="targets" :project="project" />
    </el-form>
    <template #footer
      ><el-button @click="groupOpen = false">取消</el-button
      ><el-button type="primary" :loading="busy" :disabled="!groupName.trim() || !targets.length" @click="saveGroup"
        >保存</el-button
      ></template
    >
  </el-dialog>
  <el-drawer v-model="scheduleOpen" title="新建定时作业" size="min(580px,100%)" destroy-on-close>
    <el-form label-position="top">
      <el-form-item label="名称" required><el-input v-model="form.name" maxlength="128" /></el-form-item>
      <el-form-item label="模板（固定当前版本）" required
        ><el-select v-model="form.playbook_id" filterable
          ><el-option
            v-for="t in templates"
            :key="t.id"
            :value="t.id"
            :label="t.name + ' · v' + t.current_version + ' · ' + t.risk_level" /></el-select
      ></el-form-item>
      <el-form-item label="主机组" required
        ><el-select v-model="form.target_selector_id" filterable
          ><el-option
            v-for="g in groups"
            :key="g.id"
            :value="g.id"
            :label="g.name + ' · ' + g.last_resolved_count + ' 台'" /></el-select
      ></el-form-item>
      <el-form-item label="Cron（分 时 日 月 星期）" required><el-input v-model="form.cron" /></el-form-item>
      <el-form-item label="Cron 时区" required
        ><el-input v-model="form.timezone" maxlength="64" placeholder="Asia/Shanghai"
      /></el-form-item>
      <el-checkbox v-model="form.notify">执行失败或结果未知时发出项目告警，成功后解除</el-checkbox>
      <div class="wf-grid">
        <el-form-item label="窗口开始（UTC）"
          ><el-input v-model="form.window_start" placeholder="HH:MM"
        /></el-form-item>
        <el-form-item label="窗口结束（UTC）"><el-input v-model="form.window_end" placeholder="HH:MM" /></el-form-item>
      </div>
      <el-form-item label="上次执行尚未结束时"
        ><el-select v-model="form.concurrency_policy">
          <el-option value="skip" label="跳过本次" /><el-option value="queue" label="排队等待" /><el-option
            value="cancel_running"
            label="取消上次执行" /> </el-select
      ></el-form-item>
    </el-form>
    <template #footer
      ><el-button @click="scheduleOpen = false">取消</el-button
      ><el-button
        type="primary"
        :disabled="!form.name || !form.target_selector_id || !form.playbook_id"
        :loading="busy"
        @click="save"
        >创建为暂停状态</el-button
      ></template
    >
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { jobApi, type JobPlaybook, type JobSchedule, type JobSelector } from '@/manage/api/jobs';
import { formatTime, useAction } from './shared';
import WorkflowTargets from './WorkflowTargets.vue';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ project: number; canEdit: boolean; templates: JobPlaybook[] }>();
const { busy, run, confirm } = useAction();
const schedules = ref<JobSchedule[]>([]);
const groups = ref<JobSelector[]>([]);
const groupOpen = ref(false);
const scheduleOpen = ref(false);
const groupName = ref('');
const targets = ref<number[]>([]);
const empty = () => ({
  name: '',
  playbook_id: undefined as number | undefined,
  target_selector_id: undefined as number | undefined,
  cron: '0 2 * * *',
  timezone: 'UTC',
  notify: false,
  enabled: false,
  window_start: '',
  window_end: '',
  concurrency_policy: 'skip',
});
const form = ref(empty());
function openSchedule() {
  form.value = empty();
  scheduleOpen.value = true;
}
function usingGroup(id: number) {
  return schedules.value.filter((t) => t.target_selector_id === id);
}
async function reload() {
  const [a, b] = await Promise.all([jobApi.schedules(props.project), jobApi.selectors(props.project)]);
  schedules.value = a.list || [];
  groups.value = b.list || [];
}
function load() {
  return run(reload);
}
function saveGroup() {
  return run(async () => {
    await jobApi.createSelector(props.project, { name: groupName.value, selector: { agent_ids: targets.value } });
    groupOpen.value = false;
    await reload();
  });
}
function removeGroup(row: JobSelector) {
  return run(async () => {
    await confirm(row.name, '删除主机组', '删除');
    await jobApi.deleteSelector(props.project, row.id);
    await reload();
  });
}
function save() {
  return run(async () => {
    const template = props.templates.find((t) => t.id === form.value.playbook_id);
    if (!template) throw new Error('请选择模板');
    await jobApi.createSchedule(props.project, { ...form.value, playbook_version: template.current_version });
    scheduleOpen.value = false;
    await reload();
  });
}
function operate(row: JobSchedule, op: 'toggle' | 'delete') {
  return run(async () => {
    const toggle = row.enabled ? '暂停定时作业' : '启用定时作业';
    const title = op === 'delete' ? '删除定时作业' : toggle;
    await confirm(`${row.name} · ${row.cron} ${row.timezone}`, title, '确认');
    if (op === 'delete') await jobApi.deleteSchedule(props.project, row.id);
    else await jobApi.toggleSchedule(props.project, row.id, !row.enabled);
    await reload();
  });
}
onMounted(load);
</script>
