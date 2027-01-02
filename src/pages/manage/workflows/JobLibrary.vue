<template>
  <div class="wf-bar">
    <el-button v-if="canEdit" type="primary" @click="edit()">新建{{ title }}</el-button>
    <el-input v-model="term" clearable :placeholder="'搜索' + title + '名称或描述'" />
    <span class="wf-spacer" />
    <el-button @click="emit('refresh')">刷新</el-button>
  </div>
  <el-table v-loading="busy" :data="rows.slice((page - 1) * 20, page * 20)" row-key="id">
    <el-table-column label="名称" min-width="166"
      ><template #default="{ row }"
        ><el-button type="primary" link @click="edit(row.id)">{{ row.name }}</el-button></template
      ></el-table-column
    >
    <el-table-column v-if="script" label="解释器" prop="interpreter" width="110" />
    <el-table-column label="风险" width="82"
      ><template #default="{ row }"
        ><el-tag :type="tone(row.risk_level)">{{ row.risk_level }}</el-tag></template
      ></el-table-column
    >
    <el-table-column label="版本" width="82"
      ><template #default="{ row }">v{{ row.current_version }}</template></el-table-column
    >
    <el-table-column prop="description" label="描述" min-width="146" show-overflow-tooltip />
    <el-table-column label="更新时间" min-width="174"
      ><template #default="{ row }">{{ formatTime(row.updated_at) }}</template></el-table-column
    >
    <el-table-column fixed="right" label="操作" :width="canEdit ? 135 : 74">
      <template #default="{ row }">
        <el-button link @click="edit(row.id)">详情</el-button>
        <el-button v-if="canEdit" link type="primary" @click="launch(row.id, row.current_version)">执行</el-button>
      </template>
    </el-table-column>
  </el-table>
  <el-pagination
    v-model:current-page="page"
    :total="rows.length"
    :page-size="20"
    layout="total,prev,pager,next"
    small />
  <el-drawer
    v-model="open"
    destroy-on-close
    :title="(id ? '查看与发布' : '新建') + title"
    size="min(760px,100%)"
    :close-on-click-modal="false">
    <el-form label-position="top" :disabled="!canEdit || busy">
      <div class="wf-grid">
        <el-form-item label="名称" required
          ><el-input v-model="form.name" :disabled="!!id" maxlength="128"
        /></el-form-item>
        <el-form-item label="声明风险"
          ><el-select v-model="form.risk_level">
            <el-option v-for="v in ['L0', 'L1', 'L2', 'L3']" :key="v" :value="v" :label="v" /> </el-select
        ></el-form-item>
        <template v-if="script">
          <el-form-item label="解释器"
            ><el-select v-model="form.interpreter">
              <el-option v-for="v in ['bash', 'sh', 'python3', 'perl']" :key="v" :value="v" :label="v" /> </el-select
          ></el-form-item>
          <el-form-item label="超时（秒）"
            ><el-input-number v-model="form.default_timeout_sec" :precision="0" :min="1" :max="7200"
          /></el-form-item>
        </template>
      </div>
      <el-form-item label="描述"><el-input v-model="form.description" /></el-form-item>
      <template v-if="script">
        <el-form-item label="脚本内容" required
          ><el-input
            v-model="form.content"
            type="textarea"
            :rows="7"
            placeholder="输入要发布的脚本内容"
            class="wf-code-input"
            spellcheck="false"
        /></el-form-item>
        <el-form-item label="参数声明（JSON 数组）"
          ><el-input v-model="schema" type="textarea" :rows="3" class="wf-code-input"
        /></el-form-item>
        <p class="wf-muted">
          参数以 JB_ 加大写名称传入环境。示例 <code>{{ example }}</code>。请勿填写密钥。
        </p>
      </template>
      <job-steps v-else v-model="steps" :scripts="scripts" />
    </el-form>
    <el-collapse v-if="script && id">
      <el-collapse-item title="已发布版本与渲染预演" name="versions">
        <el-form label-position="top">
          <el-form-item label="已发布版本">
            <el-select v-model="selected" @change="rendered = ''">
              <el-option
                v-for="v in versions"
                :key="v.version"
                :label="'v' + v.version + ' · ' + formatTime(v.published_at) + ' · ' + v.interpreter"
                :value="v.version" />
            </el-select>
          </el-form-item>
          <pre class="wf-code">{{ versions.find((v) => v.version === selected)?.content }}</pre>
          <el-form-item label="试填参数（JSON 对象）"
            ><el-input v-model="params" type="textarea" @input="rendered = ''"
          /></el-form-item>
          <el-button :loading="busy" @click="render">渲染预演</el-button>
          <el-button v-if="canEdit" type="primary" plain @click="launch(id, selected, params)">使用该版本</el-button>
          <pre v-if="rendered" class="wf-code">{{ rendered }}</pre>
        </el-form>
      </el-collapse-item>
    </el-collapse>
    <template #footer>
      <el-button @click="open = false">关闭</el-button>
      <el-button v-if="canEdit && !script && id" :disabled="busy" @click="validate">校验模板</el-button>
      <el-button v-if="canEdit" type="primary" :loading="busy" @click="save">{{
        id ? '发布新版本' : '创建并发布'
      }}</el-button>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { ElMessage } from 'element-plus';
import {
  jobApi,
  type JobScript,
  type JobScriptVersion,
  type JobPlaybook,
  type JobExecutionInput,
} from '@/manage/api/jobs';
import { formatTime, pretty, useAction, tone, parseFields } from './shared';
import JobSteps from './JobSteps.vue';
import { type StepDraft, newStep, serializeSteps } from './jobSteps';

const props = defineProps<{
  project: number;
  canEdit: boolean;
  scripts: JobScript[];
  templates: JobPlaybook[];
  kind: 'script' | 'playbook';
}>();
const emit = defineEmits<{ start: [data: JobExecutionInput]; refresh: [] }>();
const script = props.kind === 'script';
const title = script ? '脚本' : '模板';
const term = ref('');
const page = ref(1);
watch(term, () => {
  page.value = 1;
});
const rows = computed(() =>
  (script ? props.scripts : props.templates).filter((x) =>
    [x.name, x.description].join(' ').toLowerCase().includes(term.value.trim().toLowerCase()),
  ),
);
const { busy, run, confirm } = useAction();
const open = ref(false);
const id = ref(0);
const example = '[{"name":"region","type":"string","required":true}]';
const empty = () => ({
  name: '',
  description: '',
  risk_level: 'L0',
  interpreter: 'bash',
  default_timeout_sec: 300,
  content: '',
});
const form = ref(empty());
const schema = ref('[]');
const steps = ref<StepDraft[]>([]);
const versions = ref<JobScriptVersion[]>([]);
const selected = ref(1);
const params = ref('{}');
const rendered = ref('');
function edit(key = 0) {
  return run(async () => {
    id.value = key;
    form.value = empty();
    schema.value = '[]';
    steps.value = [newStep()];
    versions.value = [];
    params.value = '{}';
    rendered.value = '';
    if (key && script) {
      const { script: s } = await jobApi.getScript(props.project, key);
      versions.value = s.versions || [];
      const latest = versions.value.find((v) => v.version === s.current_version);
      if (!latest) throw new Error('未找到当前发布版本');
      selected.value = latest.version;
      form.value = {
        name: s.name,
        description: s.description,
        interpreter: latest.interpreter,
        risk_level: s.risk_level,
        content: latest.content,
        default_timeout_sec: latest.default_timeout_sec,
      };
      schema.value = pretty(s.params || []);
    } else if (key) {
      const { playbook: p } = await jobApi.getPlaybook(props.project, key);
      form.value = { ...empty(), name: p.name, description: p.description, risk_level: p.risk_level };
      if (props.canEdit && p.steps?.some((s) => !p.step_params?.[s.id]))
        throw new Error('模板参数未完整加载，请刷新后再试');
      steps.value = p.steps.map((s) => ({ ...s, params: pretty(p.step_params?.[s.id] || {}), key: String(s.id) }));
    }
    open.value = true;
  });
}
function launch(key: number, v: number, values = '{}') {
  return run(async () => {
    const data: JobExecutionInput = {
      job_type: props.kind,
      version: v,
      params: parseFields(values),
      script_id: script ? key : undefined,
      playbook_id: script ? undefined : key,
    };
    open.value = false;
    emit('start', data);
  });
}
function render() {
  return run(async () => {
    rendered.value = pretty(
      (
        await jobApi.renderScript(props.project, id.value, {
          version: selected.value,
          params: parseFields(params.value),
        })
      ).render,
    );
  });
}
function templateData() {
  const { name, description, risk_level } = form.value;
  return { name, description, risk_level, steps: serializeSteps(steps.value) };
}
function validate() {
  return run(async () => {
    const data = await jobApi.validatePlaybook(props.project, id.value, templateData());
    ElMessage.success(`步骤校验通过，最低风险等级为 ${data.risk_level}`);
  });
}
function save() {
  return run(async () => {
    if (!form.value.name.trim()) throw new Error('请填写名称');
    const p = props.project;
    if (id.value) await confirm('将发布新版本，已固定到旧版本的作业不受影响。', '发布新版本', '发布');
    if (script) {
      const fields = JSON.parse(schema.value.trim() || '[]');
      if (!Array.isArray(fields)) throw new Error('参数声明需要使用 JSON 数组');
      const data = { ...form.value, param_schema: fields };
      if (id.value) await jobApi.publishScriptVersion(p, id.value, data);
      else await jobApi.createScript(p, data);
    } else if (id.value) await jobApi.publishPlaybook(p, id.value, templateData());
    else await jobApi.createPlaybook(p, templateData());
    open.value = false;
    ElMessage.success(`${title}已发布`);
    emit('refresh');
  });
}
</script>
