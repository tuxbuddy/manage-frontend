<template>
  <p class="evidence-time" data-testid="verification-snapshot-time">
    <span v-if="timestamp !== '-'">证据生成于 <time :datetime="at">{{ timestamp }}</time>（本地时间）。</span>
    <span v-else>证据生成时间未记录。</span>
    结论按取证时已有的样本计算。补传可能改变同一窗口的统计值，原结论会保留。如有出入，请核对样本并发起新一轮复测。
  </p>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { formatTime } from '@/manage/format';

const props = defineProps<{ at?: string }>();
const timestamp = computed(() => formatTime(props.at));
</script>

<style scoped>
.evidence-time { margin: 6px 0 10px; font-size: 12px; color: var(--el-text-color-regular); line-height: 1.65; }
.evidence-time time { font-variant-numeric: tabular-nums; }
</style>
