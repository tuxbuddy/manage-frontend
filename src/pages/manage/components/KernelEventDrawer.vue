<template>
  <!-- 内核事件详情抽屉（issue #5/#6 共用）：完整契约字段 + labels + 原始载荷。
       observed_at 与 ingested_at 分开展示——补发场景下两者可能相差很远。 -->
  <t-drawer
    :visible="visible"
    :header="event ? `内核事件 · ${kernelKindLabel(event.kind)}` : '内核事件详情'"
    size="620px"
    :footer="false"
    @visible-change="onVisibleChange"
  >
    <template v-if="event">
      <t-descriptions :column="2" border size="small">
        <t-descriptions-item label="事件类型">
          <t-space size="4px">
            <t-tag :theme="severityTagTheme(event.severity)" variant="light" size="small">
              {{ KERNEL_SEVERITY_LABEL[event.severity] || event.severity }}
            </t-tag>
            <code class="event-drawer__code">{{ event.kind }}</code>
          </t-space>
        </t-descriptions-item>
        <t-descriptions-item label="质量">
          <t-tooltip :content="KERNEL_QUALITY_HINT[event.quality] || ''" :disabled="!KERNEL_QUALITY_HINT[event.quality]">
            <t-tag :theme="qualityTagTheme(event.quality)" variant="light" size="small">
              {{ KERNEL_QUALITY_LABEL[event.quality] || event.quality }}
            </t-tag>
          </t-tooltip>
        </t-descriptions-item>
        <t-descriptions-item label="节点">#{{ event.agent_id }}</t-descriptions-item>
        <t-descriptions-item label="资源">{{ event.resource_id || '-' }}</t-descriptions-item>
        <t-descriptions-item label="数值">{{ valueText }}</t-descriptions-item>
        <t-descriptions-item label="上报组件">{{ event.plugin ? `${event.plugin}${event.version ? ` ${event.version}` : ''}` : '-' }}</t-descriptions-item>
        <t-descriptions-item label="发生时间（observed_at）">{{ formatTime(event.observed_at) }}</t-descriptions-item>
        <t-descriptions-item label="入库时间（ingested_at）">{{ formatTime(event.ingested_at) }}</t-descriptions-item>
        <t-descriptions-item label="来源">{{ event.source || '-' }}</t-descriptions-item>
        <t-descriptions-item label="制品引用">{{ event.artifact_ref || '-' }}</t-descriptions-item>
        <t-descriptions-item label="事件 ID（幂等去重键）" :span="2">
          <code class="event-drawer__code">{{ event.event_id }}</code>
        </t-descriptions-item>
        <t-descriptions-item v-if="event.reason" label="质量原因" :span="2">{{ event.reason }}</t-descriptions-item>
      </t-descriptions>

      <div class="event-drawer__section">标签（labels）</div>
      <div v-if="labelEntries.length" class="event-drawer__labels">
        <code v-for="entry in labelEntries" :key="entry.key" class="event-drawer__label-chip">
          {{ entry.key }}={{ entry.value }}
        </code>
      </div>
      <div v-else class="event-drawer__empty">无标签</div>

      <div class="event-drawer__section">原始载荷（payload_json）</div>
      <pre class="event-drawer__payload">{{ payloadText }}</pre>
    </template>
  </t-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { BPFKernelEvent } from '@/manage/api';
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

const props = defineProps<{
  visible: boolean;
  event: BPFKernelEvent | null;
}>();

const emit = defineEmits<{ (e: 'update:visible', value: boolean): void }>();

function onVisibleChange(value: boolean) {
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

const valueText = computed(() => {
  const event = props.event;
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

.event-drawer__payload {
  max-height: 320px;
  padding: 10px;
  margin: 0;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  background: var(--td-gray-color-1);
  border-radius: 4px;
}
</style>
