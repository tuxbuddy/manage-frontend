<template>
  <div class="wf-bar">
    <el-button
      v-if="canEdit"
      type="primary"
      @click="
        form = empty();
        editor = true;
      "
      >新建基线</el-button
    >
    <span class="wf-muted">评估只读取主机清单。修复需单独创建计划并审批。</span>
    <span class="wf-spacer" /><el-button :loading="busy" @click="load">刷新</el-button>
  </div>
  <el-table :data="baselines" row-key="id" class="wf-table">
    <el-table-column type="expand"
      ><template #default="{ row }">
        <pre class="wf-code">{{ pretty({ selector: row.selector, rules: row.rules }) }}</pre>
      </template></el-table-column
    >
    <el-table-column label="基线" min-width="164"
      ><template #default="{ row }"
        >#{{ row.id }} · {{ row.name }}
        <div class="wf-muted">{{ row.description }}</div></template
      ></el-table-column
    >
    <el-table-column label="范围" min-width="106"
      ><template #default="{ row }">{{
        row.selector?.agent_ids?.length ? row.selector.agent_ids.length + ' 台' : '按项目规则'
      }}</template></el-table-column
    >
    <el-table-column label="最低等级" width="108"
      ><template #default="{ row }">{{ severity[row.rules?.min_severity] || '—' }}</template></el-table-column
    >
    <el-table-column prop="created_name" label="创建人" min-width="110" />
    <el-table-column v-if="canEdit" label="操作" fixed="right" width="190"
      ><template #default="{ row }">
        <el-button link type="primary" :disabled="busy" @click="assess(row)">评估</el-button>
        <el-button link type="primary" :disabled="busy" @click="emit('create', row)">修复</el-button>
        <el-dropdown trigger="click" :disabled="busy" @command="(cmd: string) => action(cmd, row)">
          <el-button link>更多</el-button>
          <template #dropdown
            ><el-dropdown-menu>
              <el-dropdown-item command="schedule">添加定时评估</el-dropdown-item>
              <el-dropdown-item command="delete" :disabled="schedules.some((s) => s.baseline_id === row.id)"
                >删除基线</el-dropdown-item
              >
            </el-dropdown-menu></template
          >
        </el-dropdown>
      </template></el-table-column
    >
  </el-table>
  <div class="wf-bar">
    <h3>评估记录</h3>
    <span class="wf-muted">最近 100 次</span>
  </div>
  <el-table :data="runs" row-key="id" class="wf-table">
    <el-table-column label="评估 / 基线" min-width="176"
      ><template #default="{ row }">
        #{{ row.id }} · {{ nameOf(row.baseline_id) }}
        <div class="wf-muted">{{ row.trigger }}{{ row.plan_id ? ' · 计划 #' + row.plan_id : '' }}</div>
      </template></el-table-column
    >
    <el-table-column label="状态" width="105"
      ><template #default="{ row }"
        ><el-tag :type="tone(row.status)">{{ states[row.status] || row.status }}</el-tag></template
      ></el-table-column
    >
    <el-table-column label="扫描 / 总数" width="110"
      ><template #default="{ row }">{{ row.agents_scanned }} / {{ row.agents_total }}</template></el-table-column
    >
    <el-table-column prop="agents_noncompliant" label="不合规" width="82" />
    <el-table-column prop="agents_failed" label="失败" width="75" />
    <el-table-column label="时间" min-width="175"
      ><template #default="{ row }">{{ formatTime(row.started_at) }}</template></el-table-column
    >
    <el-table-column label="操作" width="140" fixed="right"
      ><template #default="{ row }">
        <el-button link type="primary" @click="emit('detail', row.id)">详情</el-button>
        <el-button link @click="run(() => patchApi.exportRun(project, row.id))">导出 CSV</el-button>
      </template></el-table-column
    >
  </el-table>
  <h3>定时评估</h3>
  <el-table :data="schedules" row-key="id">
    <el-table-column label="基线" min-width="145"
      ><template #default="{ row }">{{ nameOf(row.baseline_id) }}</template></el-table-column
    >
    <el-table-column label="Cron" min-width="140"
      ><template #default="{ row }">{{ row.cron }} · {{ row.timezone }}</template></el-table-column
    >
    <el-table-column label="异常通知" width="100"
      ><template #default="{ row }">{{ row.notify ? '已启用' : '未启用' }}</template></el-table-column
    >
    <el-table-column label="下次评估（本地）" min-width="165"
      ><template #default="{ row }">{{ formatTime(row.next_run_at) }}</template></el-table-column
    >
    <el-table-column prop="last_result" label="最近结果" min-width="165" show-overflow-tooltip />
    <el-table-column v-if="canEdit" fixed="right" width="76" label="操作"
      ><template #default="{ row }">
        <el-button type="danger" link :disabled="busy" @click="removeSchedule(row)">删除</el-button>
      </template></el-table-column
    >
  </el-table>
  <el-drawer v-model="editor" title="新建评估基线" size="min(580px,100%)" destroy-on-close>
    <el-form label-position="top">
      <el-form-item label="基线名称" required><el-input v-model="form.name" maxlength="128" /></el-form-item>
      <el-form-item label="描述"><el-input v-model="form.description" /></el-form-item>
      <workflow-targets v-model="form.targets" :project="project" />
      <el-form-item label="最低风险等级"
        ><el-select v-model="form.level">
          <el-option v-for="s in levels" :key="s" :label="severity[s]" :value="s" /> </el-select
      ></el-form-item>
      <el-form-item label="包含的 CVE（可选，逗号分隔）"><el-input v-model="form.include" /></el-form-item>
      <el-form-item label="排除的软件包（可选，逗号分隔）"><el-input v-model="form.exclude" /></el-form-item>
    </el-form>
    <template #footer
      ><el-button @click="editor = false">取消</el-button
      ><el-button :loading="busy" :disabled="!form.name.trim() || !form.targets.length" type="primary" @click="save"
        >保存基线</el-button
      ></template
    >
  </el-drawer>
  <el-dialog v-model="timer" title="添加定时评估" width="min(460px,94vw)">
    <el-form label-position="top">
      <el-form-item label="评估基线">{{ nameOf(schedule.baseline_id) }}</el-form-item>
      <el-form-item label="Cron（分 时 日 月 星期）" required><el-input v-model="schedule.cron" /></el-form-item>
      <el-form-item label="Cron 时区" required
        ><el-input v-model="schedule.timezone" maxlength="64" placeholder="Asia/Shanghai"
      /></el-form-item>
      <el-checkbox v-model="schedule.notify">评估异常时通知本项目</el-checkbox>
    </el-form>
    <template #footer
      ><el-button @click="timer = false">取消</el-button
      ><el-button :loading="busy" type="primary" @click="saveSchedule">创建并启用</el-button></template
    >
  </el-dialog>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { patchApi, type PatchBaseline, type PatchAssessmentRun, type PatchSchedule } from '@/manage/api/patch';
import { useAction, states, tone, formatTime, pretty } from './shared';
import { severity, levels } from './patchInputs';
import WorkflowTargets from './WorkflowTargets.vue';

const props = defineProps<{ project: number; canEdit: boolean }>();
const emit = defineEmits<{ create: [baseline: PatchBaseline]; detail: [id: number] }>();
const { busy, run, confirm } = useAction();
const baselines = ref<PatchBaseline[]>([]);
const schedules = ref<PatchSchedule[]>([]);
const runs = ref<PatchAssessmentRun[]>([]);
const editor = ref(false);
const timer = ref(false);
const empty = () => ({ name: '', description: '', targets: [] as number[], level: 'HIGH', include: '', exclude: '' });
const form = ref(empty());
const schedule = ref({ baseline_id: 0, cron: '0 2 * * *', timezone: 'UTC', notify: false });
function nameOf(id: number) {
  return baselines.value.find((b) => b.id === id)?.name || `#${id}`;
}
async function reload() {
  const p = props.project;
  const [a, b, c] = await Promise.all([patchApi.baselines(p), patchApi.schedules(p), patchApi.runs(p, { limit: 100 })]);
  baselines.value = a.list || [];
  schedules.value = b.list || [];
  runs.value = c.list || [];
}
function load() {
  return run(reload);
}
function words(text: string) {
  return [...new Set(text.split(/[,，\s]+/).filter(Boolean))];
}
function save() {
  return run(async () => {
    const f = form.value;
    await patchApi.createBaseline(props.project, {
      name: f.name,
      description: f.description,
      selector: { agent_ids: f.targets },
      rules: { min_severity: f.level, include_cves: words(f.include), exclude_packages: words(f.exclude) },
    });
    editor.value = false;
    await reload();
  });
}
function assess(b: PatchBaseline) {
  return run(async () => {
    const response = await patchApi.assess(props.project, b.id);
    emit('detail', response.run.id);
    await reload();
  });
}
function action(cmd: string, b: PatchBaseline) {
  if (cmd === 'schedule') {
    schedule.value = { baseline_id: b.id, cron: '0 2 * * *', timezone: 'UTC', notify: false };
    timer.value = true;
  } else if (cmd === 'delete')
    run(async () => {
      await confirm(b.name, '删除评估基线', '删除');
      await patchApi.deleteBaseline(props.project, b.id);
      await reload();
    });
}
function saveSchedule() {
  return run(async () => {
    await patchApi.schedule(props.project, { ...schedule.value });
    timer.value = false;
    await reload();
  });
}
function removeSchedule(s: PatchSchedule) {
  return run(async () => {
    await confirm(`${nameOf(s.baseline_id)} · ${s.cron}`, '删除定时评估', '删除');
    await patchApi.deleteSchedule(props.project, s.id);
    await reload();
  });
}
onMounted(load);
</script>
