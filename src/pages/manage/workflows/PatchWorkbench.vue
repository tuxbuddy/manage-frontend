<template>
  <el-tabs v-model="tab">
    <el-tab-pane label="待修复清单" name="backlog">
      <patch-backlog v-if="tab === 'backlog'" v-bind="scope" @create="draft = $event" @evidence="viewEvidence" />
    </el-tab-pane>
    <el-tab-pane label="修复计划" name="plans">
      <div class="wf-bar">
        <el-button v-if="canEdit" type="primary" @click="draft = {}">按基线创建计划</el-button>
        <el-select v-model="status" clearable placeholder="所有状态" :disabled="busy" @change="changeStatus">
          <el-option
            v-for="v in ['draft', 'running', 'unknown', 'pending_reboot', 'partial', 'failed', 'succeeded', 'canceled']"
            :key="v"
            :value="v"
            :label="states[v]" />
        </el-select>
        <span class="wf-spacer" /><el-button :loading="busy" @click="load">刷新</el-button>
      </div>
      <el-table v-loading="busy" :data="plans" row-key="id" empty-text="当前筛选下没有修复计划">
        <el-table-column label="计划" min-width="186"
          ><template #default="{ row }">
            <el-button link type="primary" @click="planId = row.id">#{{ row.id }} · {{ row.name }}</el-button>
            <div class="wf-muted">
              {{ row.origin === 'remediation' ? '漏洞清单' : '基线 #' + row.baseline_id }} · {{ row.created_name }}
            </div>
          </template></el-table-column
        >
        <el-table-column label="状态" width="114"
          ><template #default="{ row }"
            ><el-tag :type="tone(row.status)">{{ states[row.status] || row.status }}</el-tag></template
          ></el-table-column
        >
        <el-table-column label="复核" min-width="116"
          ><template #default="{ row }">
            <el-button v-if="row.verification_run_id" link type="primary" @click="runId = row.verification_run_id"
              >评估 #{{ row.verification_run_id }}</el-button
            >
            <span v-else>{{ row.verify_pending ? '等待复核' : '—' }}</span>
          </template></el-table-column
        >
        <el-table-column label="案例" min-width="110"
          ><template #default="{ row }">{{
            row.case_id ? '已归档' : row.case_attempts ? '等待重试' : '—'
          }}</template></el-table-column
        >
        <el-table-column prop="message" label="最近结果" min-width="145" show-overflow-tooltip />
        <el-table-column label="创建时间" min-width="175"
          ><template #default="{ row }">{{ formatTime(row.created_at) }}</template></el-table-column
        >
        <el-table-column fixed="right" label="操作" width="76"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="planId = row.id">详情</el-button></template
          ></el-table-column
        >
      </el-table>
      <el-pagination
        v-model:current-page="page"
        :total="total"
        :page-size="20"
        :disabled="busy"
        layout="total, prev, pager, next"
        small
        @current-change="load" />
    </el-tab-pane>
    <el-tab-pane label="基线与评估" name="baselines">
      <patch-baselines
        v-if="tab === 'baselines'"
        v-bind="scope"
        @create="draft = { baseline: $event }"
        @detail="runId = $event" />
    </el-tab-pane>
    <el-tab-pane label="补丁目录" name="catalog">
      <patch-catalog v-if="tab === 'catalog'" v-bind="scope" />
    </el-tab-pane>
    <el-tab-pane label="处置证据" name="evidence">
      <evidence-list v-if="tab === 'evidence'" :project="project" @view="viewEvidence" />
    </el-tab-pane>
  </el-tabs>
  <plan-draft
    v-if="canEdit && draft"
    :project="project"
    :initial="draft"
    @close="draft = undefined"
    @created="created" />
  <plan-review
    v-if="planId"
    :key="planId"
    v-bind="scope"
    :plan-id="planId"
    @close="closePlan"
    @created="created"
    @detail="runId = $event"
    @evidence="viewEvidence" />
  <assessment-detail
    v-if="runId"
    :key="runId"
    :project="project"
    :run-id="runId"
    @close="runId = 0"
    @evidence="viewEvidence" />
  <el-drawer
    v-if="evidenceId"
    :model-value="true"
    title="处置证据"
    size="min(580px,100%)"
    append-to-body
    @close="evidenceId = ''">
    <div class="wf-muted wf-wrap">{{ evidenceId }}</div>
    <pre v-if="evidence" class="wf-code">{{ pretty(evidence) }}</pre>
    <el-empty v-else-if="!reader.busy.value" description="未找到当前项目下可读的证据" />
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { patchApi, evidenceApi, type PatchPlan } from '@/manage/api/patch';
import { states, tone, formatTime, useAction, pretty } from './shared';
import { type DraftInput, positiveId } from './patchInputs';
import PlanReview from './PlanReview.vue';
import PlanDraft from './PlanDraft.vue';
import AssessmentDetail from './AssessmentDetail.vue';
import EvidenceList from './EvidenceList.vue';
import PatchBacklog from './PatchBacklog.vue';
import PatchBaselines from './PatchBaselines.vue';
import PatchCatalog from './PatchCatalog.vue';

const scope = defineProps<{ project: number; canEdit: boolean }>();
const route = useRoute();
const draft = ref<DraftInput>();
const planId = ref(positiveId(route.query.plan_id));
const runId = ref(0);
const tab = ref(route.query.evidence_id ? 'evidence' : 'backlog');
if (planId.value) tab.value = 'plans';
const { busy, run } = useAction();
const plans = ref<PatchPlan[]>([]);
const total = ref(0);
const page = ref(1);
const status = ref('');
const reader = useAction();
const evidence = ref<Record<string, unknown>>();
const evidenceId = ref('');
function viewEvidence(id: string) {
  return reader.run(async () => {
    evidence.value = undefined;
    evidenceId.value = id;
    evidence.value = (await evidenceApi.get(scope.project, id)).evidence;
  });
}
async function load() {
  const data = { page: page.value, page_size: 20, status: status.value };
  if (busy.value) return;
  await run(async () => {
    const response = await patchApi.plans(scope.project, data);
    plans.value = response.list || [];
    total.value = response.total;
  });
  if (page.value !== data.page || status.value !== data.status) load();
}
function changeStatus() {
  page.value = 1;
  load();
}
function closePlan() {
  planId.value = 0;
  load();
}
function created(id: number) {
  draft.value = undefined;
  status.value = '';
  page.value = 1;
  tab.value = 'plans';
  planId.value = id;
  load();
}
watch(tab, (v) => {
  if (v === 'plans') load();
});
onMounted(() => {
  if (tab.value === 'plans') load();
  if (typeof route.query.evidence_id === 'string') viewEvidence(route.query.evidence_id);
});
</script>
