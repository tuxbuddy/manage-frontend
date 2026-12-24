<template>
  <!-- 告警详情 · 关联诊断下钻（manage-frontend#29 只读一期）：
       仅凭 alert.diagnosis_task_id 精确取任务详情（复用任务详情 ID 查询，
       禁止按相似主机名/最近时间猜任务，也不遍历全项目任务拼关联）。
       无关联 / 自动诊断受抑 / 无权限 / 任务不存在分别给出原因（服务端
       回执原文透传，不吞不猜）；取不到详情时抽屉内的证据快照原样保留，
       本组件只读，不产生任何写入。 -->
  <div class="alert-diagnosis">
    <h4 class="alert-diagnosis__title">关联诊断</h4>
    <template v-if="taskId > 0">
      <div v-loading="loading">
        <el-alert v-if="error" type="warning" :closable="false" :title="error"/>
        <template v-else-if="task">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="任务">
              <code class="alert-diagnosis__code">#{{ task.id }}</code>
            </el-descriptions-item>
            <el-descriptions-item label="状态">
              <el-tag :type="diagnosisStatusTheme(task.status)" light size="small">
                {{ diagnosisStatusLabel(task.status) }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="模板">{{ task.template }}</el-descriptions-item>
            <el-descriptions-item label="资源">{{ task.resource_id || `节点 #${task.agent_id}` }}</el-descriptions-item>
            <el-descriptions-item label="发起时间">{{ formatTime(task.created_at) }}</el-descriptions-item>
            <el-descriptions-item label="完成时间">
              {{ task.finished_at ? formatTime(task.finished_at) : '-' }}
            </el-descriptions-item>
            <el-descriptions-item v-if="task.summary" label="摘要" :span="2">{{ task.summary }}</el-descriptions-item>
            <el-descriptions-item v-if="task.message" label="说明" :span="2">{{ task.message }}</el-descriptions-item>
          </el-descriptions>
          <pre v-if="evidenceText" class="alert-diagnosis__pre">{{ evidenceText }}</pre>
          <div v-if="task.artifact" class="alert-diagnosis__artifact">
            <span class="alert-diagnosis__artifact-meta">
              证据制品 #{{ task.artifact.artifact_id }} · {{ formatBytes(task.artifact.bytes) }} ·
              下载保障 {{ task.artifact.ttl_hours }}h（过期后不可下载）
            </span>
            <el-link underline="never" type="primary" @click="downloadArtifact">下载制品</el-link>
          </div>
        </template>
      </div>
    </template>
    <p v-else class="alert-diagnosis__tip">{{ absentReason }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { formatBytes, formatTime } from '@/manage/format';
import { diagnosisApi, downloadFile, type AlertInstance, type DiagnosisTask } from '@/manage/api';
import {
  diagnosisEvidenceText,
  diagnosisStatusLabel,
  diagnosisStatusTheme,
} from '@/pages/manage/utils/diagnosis';

const props = defineProps<{ alert: AlertInstance }>();

const task = ref<DiagnosisTask | null>(null);
const loading = ref(false);
const error = ref('');

const taskId = computed(() => Number(props.alert.diagnosis_task_id || 0));
const evidenceText = computed(() => diagnosisEvidenceText(task.value?.evidence));

/** 无关联时的归因：受抑原因在抽屉上方已有专行展示，这里只给入口级结论。 */
const absentReason = computed(() =>
  props.alert.suppressed_reason
    ? `未关联诊断任务：自动诊断受抑（${props.alert.suppressed_reason}）`
    : '未关联诊断任务（diagnosis_task_id=0）：该告警未联动触发诊断',
);

// 卸载后（切告警/退出抽屉）丢弃迟到响应：只读面板同样不把旧任务串进新告警。
let alive = true;
onUnmounted(() => {
  alive = false;
});

onMounted(async () => {
  if (taskId.value <= 0) return;
  loading.value = true;
  try {
    const data = await diagnosisApi.get(taskId.value);
    if (!alive) return;
    task.value = data.task || null;
    if (!task.value) error.value = `诊断任务 #${taskId.value} 详情为空`;
  } catch (e: any) {
    if (!alive) return;
    // 无权限与任务不存在分别给原因：not found 加人话前缀，其余（含权限拒绝）
    // 以服务端回执原文透传，不在前端编造判定。
    const raw = String(e?.message || '');
    error.value = /not found/i.test(raw)
      ? `诊断任务 #${taskId.value} 不存在或已被清理`
      : `诊断任务加载失败：${raw || '未知错误'}`;
  } finally {
    if (alive) loading.value = false;
  }
});

async function downloadArtifact() {
  const current = task.value;
  if (!current?.artifact) return;
  try {
    const path =
      current.artifact.download_path || `/api/v1/artifacts/${current.artifact.artifact_id}/download`;
    // 走带鉴权的 downloadFile（<a href> 直链会丢凭据）。
    await downloadFile(path, `diagnosis-task-${current.id}-artifact-${current.artifact.artifact_id}`);
  } catch (e) {
    notifyError(e, '下载诊断制品失败');
  }
}
</script>

<style lang="less" scoped>
.alert-diagnosis {
  margin-top: 4px;
}

.alert-diagnosis__title {
  margin: 14px 0 8px;
  font-size: 14px;
  font-weight: 600;
}

.alert-diagnosis__code {
  font-family: monospace;
  font-size: 12px;
}

.alert-diagnosis__pre {
  margin: 10px 0 0;
  padding: 10px;
  max-height: 220px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: 6px;
}

.alert-diagnosis__artifact {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
}

.alert-diagnosis__artifact-meta {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.alert-diagnosis__tip {
  margin: 0;
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
</style>
