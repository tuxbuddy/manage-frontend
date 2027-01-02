<template>
  <div v-if="summary" class="wf-grid">
    <div class="wf-panel">
      未关闭漏洞<strong>{{ summary.open_total }}</strong>
    </div>
    <div class="wf-panel">
      严重漏洞<strong>{{ summary.severity_counts?.CRITICAL || 0 }}</strong>
    </div>
    <div class="wf-panel">
      有修复版本<strong>{{ summary.fixable_total }}</strong>
    </div>
    <div class="wf-panel">
      责任分组<strong
        >{{ summary.owners?.length || 0 }}
        <el-button link type="primary" @click="ownerOpen = true">查看分布</el-button></strong
      >
    </div>
  </div>
  <div class="wf-bar">
    <el-select v-model="sourceKind" :disabled="busy" aria-label="关联类型" style="width: 142px" @change="resetSource">
      <el-option label="项目清单" value="all" /><el-option label="告警编号" value="alert_id" /><el-option
        label="诊断任务编号"
        value="diagnosis_task_id" />
    </el-select>
    <template v-if="sourceKind !== 'all'">
      <el-input v-model="sourceText" :disabled="busy" placeholder="指定编号" @input="clear" @keyup.enter="load" />
      <el-button :disabled="busy || !positiveId(sourceText)" @click="load">查询建议</el-button>
    </template>
    <el-input v-model="term" clearable placeholder="搜索主机、软件包或 CVE" />
    <el-select v-model="level" clearable placeholder="全部等级" style="width: 126px">
      <el-option v-for="s in levels" :key="s" :value="s" :label="severity[s]" />
    </el-select>
    <span class="wf-spacer" />
    <el-button :loading="busy" :disabled="sourceKind !== 'all' && !positiveId(sourceText)" @click="load"
      >刷新</el-button
    >
  </div>
  <el-alert
    v-if="source"
    class="wf-table"
    :closable="false"
    type="info"
    show-icon
    :title="'诊断 #' + source.diagnosis_task_id + ' · 主机 #' + source.agent_id"
    :description="source.note" />
  <el-alert v-else-if="failure" :title="failure" class="wf-table" :closable="false" type="warning" />
  <div class="wf-bar">
    <b>可修复项 · {{ filtered.length }}</b>
    <span v-if="canEdit" class="wf-muted"
      >已选 {{ selected.length }} 项 / {{ new Set(selected.map((t) => t.agent_id)).size }} 台主机</span
    >
    <span class="wf-spacer" />
    <el-button
      v-if="canEdit"
      type="primary"
      :disabled="!selected.length || busy"
      @click="emit('create', { findings: [...selected], source })"
      >创建修复草稿</el-button
    >
  </div>
  <el-table
    :key="generation"
    v-loading="busy"
    :data="filtered.slice((page - 1) * 25, page * 25)"
    row-key="finding_id"
    empty-text="当前范围内没有可修复项"
    @selection-change="handleSelect">
    <el-table-column v-if="canEdit" type="selection" width="44" reserve-selection :selectable="selectable" />
    <el-table-column label="风险" width="84"
      ><template #default="{ row }"
        ><el-tag :type="tone(row.severity.toLowerCase())">{{
          severity[row.severity] || row.severity
        }}</el-tag></template
      ></el-table-column
    >
    <el-table-column label="主机" min-width="155"
      ><template #default="{ row }"
        >{{ row.hostname || row.resource_id }}
        <div class="wf-muted">#{{ row.agent_id }}</div></template
      ></el-table-column
    >
    <el-table-column label="软件包 / 漏洞" min-width="202"
      ><template #default="{ row }"
        ><b>{{ row.package }}</b>
        <div class="wf-muted">{{ row.cve || row.advisory_id }}</div></template
      ></el-table-column
    >
    <el-table-column label="当前版本 → 修复版本" min-width="212"
      ><template #default="{ row }"
        >{{ row.installed_version || '未知' }} → {{ row.fixed_version }}</template
      ></el-table-column
    >
    <el-table-column label="仓库匹配" width="110"
      ><template #default="{ row }">{{
        row.repo_available ? '仓库 #' + row.repo_id : '未匹配'
      }}</template></el-table-column
    >
    <el-table-column label="最近评估" min-width="114"
      ><template #default="{ row }">
        <el-button v-if="row.evidence_id" link type="primary" @click="emit('evidence', row.evidence_id)">{{
          states[row.last_assessment] || '查看证据'
        }}</el-button><span v-else>—</span>
      </template></el-table-column
    >
  </el-table>
  <el-pagination
    v-model:current-page="page"
    small
    layout="total,prev,pager,next"
    :page-size="25"
    :total="filtered.length" />
  <el-drawer v-model="ownerOpen" title="按责任人查看未关闭漏洞" size="min(710px,100%)">
    <el-table :data="summary?.owners || []">
      <el-table-column prop="owner" label="责任人" min-width="126" />
      <el-table-column prop="source" label="来源" min-width="108" />
      <el-table-column prop="agents" label="主机" width="72" />
      <el-table-column prop="open" label="未关闭" width="84" />
      <el-table-column prop="critical" label="严重" width="78" />
      <el-table-column prop="fixable" label="有修复版本" width="114" />
    </el-table>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, onMounted, watch, computed } from 'vue';
import { useRoute } from 'vue-router';
import { patchApi, remediationApi, type PatchFinding, type RiskSummary, type Suggestion } from '@/manage/api/patch';
import { useAction, tone, states } from './shared';
import { levels, severity, positiveId, type DraftInput } from './patchInputs';

const props = defineProps<{ project: number; canEdit: boolean }>();
const emit = defineEmits<{ create: [input: DraftInput]; evidence: [id: string] }>();
const { query } = useRoute();
const sourceKind = ref(query.diagnosis_task_id ? 'diagnosis_task_id' : 'all');
if (query.alert_id) sourceKind.value = 'alert_id';
const sourceText = ref(String(query.alert_id || query.diagnosis_task_id || ''));
const { busy, run } = useAction();
const metrics = useAction();
const term = ref('');
const level = ref('');
const page = ref(1);
const generation = ref(0);
const summary = ref<RiskSummary>();
const source = ref<Suggestion>();
const ownerOpen = ref(false);
const rows = ref<PatchFinding[]>([]);
const selected = ref<PatchFinding[]>([]);
const failure = ref('');
const filtered = computed(() =>
  rows.value.filter(
    (t) =>
      (!level.value || t.severity === level.value) &&
      [t.resource_id, t.hostname, t.advisory_id, t.package, t.cve]
        .join(' ')
        .toLowerCase()
        .includes(term.value.trim().toLowerCase()),
  ),
);
function handleSelect(value: PatchFinding[]) {
  selected.value = value;
}
function selectable(item: PatchFinding) {
  return !!item.resource_id && levels.includes(item.severity);
}
function resetSelection() {
  page.value = 1;
  generation.value += 1;
  selected.value = [];
}
watch([term, level], resetSelection);
function clear() {
  source.value = undefined;
  failure.value = '';
  rows.value = [];
  resetSelection();
}
function load() {
  metrics.run(async () => {
    summary.value = (await patchApi.risks(props.project)).summary;
  });
  return run(async () => {
    clear();
    try {
      if (sourceKind.value === 'all') rows.value = (await remediationApi.backlog(props.project)).backlog.items || [];
      else {
        const id = positiveId(sourceText.value);
        if (!id) throw new Error('请输入有效编号');
        source.value = (await remediationApi.suggestions(props.project, { [sourceKind.value]: id })).suggestion;
        rows.value = source.value.items || [];
      }
    } catch (e) {
      failure.value = '无法加载指定范围。请核对项目、主机和诊断状态。';
      throw e;
    }
  });
}
function resetSource() {
  clear();
  sourceText.value = '';
  if (sourceKind.value === 'all') load();
}
onMounted(load);
</script>
