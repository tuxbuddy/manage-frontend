<template>
  <p v-if="!verified" role="status" data-testid="incomplete-writes-invalid" class="mismatch">
    写入异常统计不完整，请刷新后核对。
  </p>
  <section v-else-if="counts.total" class="mismatch" role="status" data-testid="incomplete-writes">
    <p><strong>写入数量异常 {{ counts.total }} 次</strong> · 本副本启动以来，全部项目</p>
    <p>最近发现 <time :datetime="counts.last_detected_at">{{ formatTime(counts.last_detected_at) }}</time></p>
    <ul>
      <li v-for="item in categories" :key="item.name" :data-part="item.key">{{ item.name }} {{ item.value }}</li>
    </ul>
    <details>
      <summary>怎样核对补传</summary>
      <p>数据库报告的行数与预期不符，或找不到对应的历史记录。一次上报可能涉及多次写入，异常次数无法换算成丢失的样本数。</p>
      <p>先按节点和采集时间核对原始数据、回执与采集端队列。仅在收到明确拒收标记后直接重发。提交结果未知时，先确认已有数据。</p>
      <p>插件原始数据和派生指标分开写入。核对直方图时还要检查桶是否完整。</p>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { IncompleteWrites } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import validReplicaCounts from '../utils/replica-counts';

const props = defineProps<{ counts: IncompleteWrites }>();
const categories = computed(() => [
  { name: '指标', key: 'metrics', value: props.counts.metric_batches_total },
  { name: '插件', key: 'plugins', value: props.counts.plugin_batches_total },
  { name: '回执', key: 'receipts', value: props.counts.receipts_total },
  { name: '直方图', key: 'histograms', value: props.counts.histograms_total },
  { name: '内核事件', key: 'events', value: props.counts.kernel_events_total },
]);
const verified = computed(() => validReplicaCounts(
  props.counts.total, categories.value.map((part) => part.value), props.counts.total, props.counts.last_detected_at,
));
</script>

<style scoped lang="less">
.mismatch {
  min-width: 0;
  padding: 8px 12px;
  margin: 10px 0;
  border-inline-start: 3px solid var(--el-color-warning);
  background: var(--el-color-warning-light-9);
  color: var(--el-text-color-primary);
  line-height: 1.6;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
p { margin: 0; }
strong { color: var(--el-color-warning-dark-2); }
ul { display: flex; flex-wrap: wrap; gap: 2px 16px; padding: 0; margin: 6px 0; list-style: none; }
summary { width: fit-content; max-width: 100%; cursor: pointer; }
details p { margin-top: 6px; }
</style>
