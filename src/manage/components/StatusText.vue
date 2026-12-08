<template>
  <!-- 复刻原版 Agent 状态着色文本（非 tag）：初始化 #0052d9 / 在线 #008858 / 离线 #d54941。 -->
  <span class="manage-status-text" :style="{ color }">{{ text }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { AGENT_STATUS, type AgentStatusKey } from '@/manage/terms';

const props = defineProps({
  // 1=初始化 2=在线 3=离线
  status: { type: Number, required: true },
});

const text = computed(() => AGENT_STATUS[props.status as AgentStatusKey]?.text ?? '-');
const color = computed(() => AGENT_STATUS[props.status as AgentStatusKey]?.color ?? 'inherit');
</script>

<style lang="less" scoped>
.manage-status-text {
  font-size: 14px;
}
</style>
