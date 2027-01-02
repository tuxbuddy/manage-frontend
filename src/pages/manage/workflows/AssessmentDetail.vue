<template>
  <el-drawer
    :model-value="true"
    :title="'评估详情 · #' + runId"
    size="min(850px,100%)"
    append-to-body
    @close="emit('close')">
    <div class="wf-bar">
      <span v-if="report">基线 #{{ report.baseline_id }} · {{ formatTime(report.started_at) }}</span>
      <span class="wf-spacer" />
      <el-button :disabled="busy" @click="run(() => patchApi.exportRun(project, runId))">导出 CSV</el-button>
      <el-button :loading="busy" @click="load">刷新</el-button>
    </div>
    <template v-if="report">
      <div class="wf-grid">
        <div class="wf-panel">
          已扫描 / 总数<strong>{{ report.agents_scanned }} / {{ report.agents_total }}</strong>
        </div>
        <div class="wf-panel">
          不合规<strong>{{ report.agents_noncompliant }}</strong>
        </div>
        <div class="wf-panel">
          失败<strong>{{ report.agents_failed }}</strong>
        </div>
      </div>
      <el-alert v-if="report.message" :title="report.message" type="info" :closable="false" />
      <el-table :data="assessments.slice((page - 1) * 30, page * 30)" row-key="id" class="wf-table">
        <el-table-column label="主机" min-width="152"
          ><template #default="{ row }">{{
            row.hostname || row.resource_id || '#' + row.agent_id
          }}</template></el-table-column
        >
        <el-table-column label="合规状态" width="106"
          ><template #default="{ row }"
            ><el-tag :type="tone(row.compliance_status)">{{
              states[row.compliance_status] || row.compliance_status
            }}</el-tag></template
          ></el-table-column
        >
        <el-table-column prop="missing_count" label="缺失" width="66" />
        <el-table-column prop="critical_count" label="严重" width="66" />
        <el-table-column prop="evidence_reason" label="说明" min-width="110" />
        <el-table-column fixed="right" label="操作" width="138"
          ><template #default="{ row }">
            <el-button type="primary" link :disabled="busy" @click="inspect(row)">版本明细</el-button>
            <el-button v-if="row.evidence_id" link @click="emit('evidence', row.evidence_id)">证据</el-button>
          </template></el-table-column
        >
      </el-table>
      <el-pagination
        v-model:current-page="page"
        small
        hide-on-single-page
        layout="total,prev,pager,next"
        :total="assessments.length"
        :page-size="30"
        @current-change="current = undefined" />
      <template v-if="current">
        <h3>{{ current.hostname || current.resource_id }} · 版本明细</h3>
        <el-table :data="items" row-key="id" empty-text="没有匹配的补丁明细">
          <el-table-column prop="package_name" label="软件包" min-width="130" />
          <el-table-column prop="installed_version" label="已安装" min-width="136" />
          <el-table-column prop="required_version" label="要求版本" min-width="136" />
          <el-table-column label="结果" width="94"
            ><template #default="{ row }"
              ><el-tag :type="tone(row.status)">{{ states[row.status] || row.status }}</el-tag></template
            ></el-table-column
          >
          <el-table-column prop="reason" label="原因" min-width="156" />
        </el-table>
      </template>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { patchApi, type PatchAssessment, type PatchAssessmentRun, type PatchItem } from '@/manage/api/patch';
import { states, tone, useAction, formatTime } from './shared';

const props = defineProps<{ project: number; runId: number }>();
const emit = defineEmits<{ close: []; evidence: [id: string] }>();
const { busy, run } = useAction();
const report = ref<PatchAssessmentRun>();
const assessments = ref<PatchAssessment[]>([]);
const current = ref<PatchAssessment>();
const items = ref<PatchItem[]>([]);
const page = ref(1);
function load() {
  return run(async () => {
    const data = await patchApi.runDetail(props.project, props.runId);
    report.value = data.detail.run;
    assessments.value = data.detail.assessments || [];
    current.value = undefined;
  });
}
function inspect(row: PatchAssessment) {
  return run(async () => {
    current.value = undefined;
    items.value = (await patchApi.assessmentItems(props.project, props.runId, row.id)).list || [];
    current.value = row;
  });
}
onMounted(load);
</script>
