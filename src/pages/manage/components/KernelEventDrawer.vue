<template>
  <!-- 内核事件详情抽屉（issue #5/#6 共用；issue #11 下钻）：完整契约字段 + labels +
       证据对象（payload_json 结构化视图 + 制品下载）+ 按需诊断入口。
       observed_at 与 ingested_at 分开展示——补发场景下两者可能相差很远。 -->
  <el-drawer
    :model-value="visible"
    :title="event ? `内核事件 · ${kernelKindLabel(event.kind)}` : '内核事件详情'"
    size="620px"
    
    @update:model-value="onVisibleChange">
    <template v-if="event">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="事件类型">
          <el-space :size="4">
            <el-tag :type="severityTagTheme(event.severity)" effect="light" size="small">
              {{ KERNEL_SEVERITY_LABEL[event.severity] || event.severity }}
            </el-tag>
            <code class="event-drawer__code">{{ event.kind }}</code>
          </el-space>
        </el-descriptions-item>
        <el-descriptions-item label="质量">
          <el-tooltip :content="KERNEL_QUALITY_HINT[event.quality] || ''" :disabled="!KERNEL_QUALITY_HINT[event.quality]">
            <el-tag :type="qualityTagTheme(event.quality)" effect="light" size="small">
              {{ KERNEL_QUALITY_LABEL[event.quality] || event.quality }}
            </el-tag>
          </el-tooltip>
        </el-descriptions-item>
        <el-descriptions-item label="节点">#{{ event.agent_id }}</el-descriptions-item>
        <el-descriptions-item label="资源">{{ event.resource_id || '-' }}</el-descriptions-item>
        <el-descriptions-item label="数值">{{ valueText }}</el-descriptions-item>
        <el-descriptions-item label="上报组件">{{ event.plugin ? `${event.plugin}${event.version ? ` ${event.version}` : ''}` : '-' }}</el-descriptions-item>
        <el-descriptions-item label="发生时间（observed_at）">{{ formatTime(event.observed_at) }}</el-descriptions-item>
        <el-descriptions-item label="入库时间（ingested_at）">{{ formatTime(event.ingested_at) }}</el-descriptions-item>
        <el-descriptions-item label="来源">{{ event.source || '-' }}</el-descriptions-item>
        <el-descriptions-item label="制品引用">
          <!-- 证据下钻（issue #11）：纯数字 artifact_ref 对应物料库 id，走带鉴权下载；
               其余是节点侧引用标识（bpfevent 契约允许自由字符串），如实降级为文本+提示。 -->
          <el-link
            v-if="artifactResolution?.kind === 'download'"
            type="primary"
            underline="never"
            @click="downloadArtifact">
            下载制品 #{{ artifactResolution.artifactId }}
          </el-link>
          <el-tooltip
            v-else-if="artifactResolution"
            content="节点侧引用标识（非物料库编号），暂无直接下载通道">
            <code class="event-drawer__code">{{ artifactResolution.ref }}</code>
          </el-tooltip>
          <span v-else>-</span>
        </el-descriptions-item>
        <el-descriptions-item label="事件 ID（幂等去重键）" :span="2">
          <el-tooltip
            content="后端未提供独立 evidence_id 字段，以幂等事件 ID 作为本事件的证据引用（诚实降级）">
            <code class="event-drawer__code">{{ event.event_id }}</code>
          </el-tooltip>
        </el-descriptions-item>
        <el-descriptions-item v-if="event.reason" label="质量原因" :span="2">{{ event.reason }}</el-descriptions-item>
      </el-descriptions>

      <div class="event-drawer__section">标签（labels）</div>
      <div v-if="labelEntries.length" class="event-drawer__labels">
        <code v-for="entry in labelEntries" :key="entry.key" class="event-drawer__label-chip">
          {{ entry.key }}={{ entry.value }}
        </code>
      </div>
      <div v-else class="event-drawer__empty">无标签</div>

      <!-- 证据对象下钻（issue #11 判据 1）：payload_json 顶层键值结构化展示，
           原始 JSON 保留可展开查看，解析失败时直接回落原文（不吞数据）。 -->
      <div class="event-drawer__section">证据对象（payload_json）</div>
      <div v-if="payloadRows" class="event-drawer__evidence">
        <div v-for="row in payloadRows" :key="row.key" class="event-drawer__evidence-row">
          <code class="event-drawer__evidence-key">{{ row.key }}</code>
          <span class="event-drawer__evidence-value">{{ row.value }}</span>
        </div>
        <el-link underline="never" type="primary" class="event-drawer__raw-toggle" @click="rawVisible = !rawVisible">
          {{ rawVisible ? '隐藏原始 JSON' : '查看原始 JSON' }}
        </el-link>
        <pre v-if="rawVisible" class="event-drawer__payload">{{ payloadText }}</pre>
      </div>
      <pre v-else class="event-drawer__payload">{{ payloadText }}</pre>

      <!-- 按需诊断入口（issue #11）：接 manage-service#9 诊断任务 API，
           目标节点取本事件 agent_id，完成后在同一对话框回看证据与制品。 -->
      <div class="event-drawer__section">按需诊断</div>
      <div class="event-drawer__diag">
        <span class="event-drawer__diag-hint">
          基于该节点选择白名单模板发起限时诊断（默认 60s，需显式审批），完成后在此回看证据与制品。
        </span>
        <el-tooltip :content="projectId ? '选择模板并确认审批后发起诊断' : '缺少项目作用域，无法发起诊断'" :disabled="!!projectId">
          <span>
            <el-button size="small" plain type="primary" :disabled="!projectId" @click="diagVisible = true">
              <template #icon><MIcon name="precise-monitor"/></template>
              发起诊断
            </el-button>
          </span>
        </el-tooltip>
      </div>

      <diagnosis-dialog
        :visible="diagVisible"
        :agent-id="event.agent_id"
        :project-id="projectId"
        @update:visible="diagVisible = $event"
      />
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { downloadFile, type BPFKernelEvent } from '@/manage/api';
import { notifyError } from '@/manage/notify';
import { formatTime } from '@/manage/format';
import {
  KERNEL_QUALITY_HINT,
  KERNEL_QUALITY_LABEL,
  KERNEL_SEVERITY_LABEL,
  kernelKindLabel,
  parseJSONObject,
  qualityTagTheme,
  severityTagTheme,
} from '@/pages/manage/utils/kernel-events';
import {
  resolveKernelArtifactRef,
  structuredPayloadRows,
} from '@/pages/manage/utils/diagnosis';
import DiagnosisDialog from '@/pages/manage/components/DiagnosisDialog.vue';

const props = defineProps<{
  visible: boolean;
  event: BPFKernelEvent | null;
  /** 项目作用域（诊断创建按项目隔离；由页面从 useProjectScope 传入）。 */
  projectId?: number;
}>();

const emit = defineEmits<{ (e: 'update:visible', value: boolean): void }>();

// 按需诊断对话框（目标节点 = 本事件 agent_id）。
const diagVisible = ref(false);

function onVisibleChange(value: boolean) {
  // 抽屉关闭时一并收起诊断对话框，避免下次打开残留旧任务态。
  if (!value) diagVisible.value = false;
  emit('update:visible', value);
}

// labels 是 JSON 字符串，逐对展示；解析失败按「无标签」处理。
const labelEntries = computed(() => {
  const parsed = parseJSONObject(props.event?.labels);
  if (!parsed) return [];
  return Object.entries(parsed).map(([key, value]) => ({
    key,
    value: typeof value === 'string' ? value : JSON.stringify(value),
  }));
});

const payloadText = computed(() => {
  const parsed = parseJSONObject(props.event?.payload_json);
  if (!parsed) return props.event?.payload_json || '（无载荷）';
  return JSON.stringify(parsed, null, 2);
});

// 证据对象结构化视图：顶层键值对；解析失败回落原始文本（见模板分支）。
const payloadRows = computed(() => structuredPayloadRows(props.event?.payload_json));
const rawVisible = ref(false);

// 制品引用解析：纯数字 → 物料库下载；其余 → 节点侧引用（诚实降级）。
const artifactResolution = computed(() => resolveKernelArtifactRef(props.event?.artifact_ref));

async function downloadArtifact() {
  const resolution = artifactResolution.value;
  if (resolution?.kind !== 'download') return;
  try {
    await downloadFile(`/api/v1/artifacts/${resolution.artifactId}/download`, `artifact-${resolution.artifactId}`);
  } catch (error) {
    notifyError(error, '下载制品失败');
  }
}

// 按需诊断对话框状态见脚本顶部（diagVisible）。

const valueText = computed(() => {
  const { event } = props;
  if (!event || !Number.isFinite(event.value) || event.value === 0) return '-';
  return `${event.value} ${event.unit}`.trim();
});
</script>

<style lang="less" scoped>
.event-drawer__code {
  font-size: 12px;
  word-break: break-all;
}

.event-drawer__section {
  margin: 14px 0 6px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  font-weight: 600;
}

.event-drawer__labels {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.event-drawer__label-chip {
  padding: 1px 8px;
  font-size: 12px;
  background: var(--td-gray-color-1);
  border-radius: 3px;
}

.event-drawer__empty {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.event-drawer__evidence {
  padding: 8px 10px;
  background: var(--td-gray-color-1);
  border-radius: 4px;
}

.event-drawer__evidence-row {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding: 2px 0;
  font-size: 12px;
  line-height: 1.6;
}

.event-drawer__evidence-key {
  flex-shrink: 0;
  max-width: 45%;
  overflow: hidden;
  color: var(--td-text-color-secondary);
  word-break: break-all;
  text-overflow: ellipsis;
}

.event-drawer__evidence-value {
  min-width: 0;
  word-break: break-all;
}

.event-drawer__raw-toggle {
  margin-top: 6px;
  font-size: 12px;
}

.event-drawer__payload {
  max-height: 320px;
  padding: 10px;
  margin: 8px 0 0;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  background: var(--td-gray-color-1);
  border-radius: 4px;
}

.event-drawer__diag {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  background: var(--td-gray-color-1);
  border-radius: 4px;
}

.event-drawer__diag-hint {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
</style>
