<template>
  <p v-if="!valid" class="upload-warning" role="status" data-testid="plugin-uploads-invalid">
    插件上报统计不完整，请刷新后核对。
  </p>
  <section v-else class="upload" data-testid="plugin-uploads">
    <p>
      <strong>插件上报</strong> · 本副本启动以来，全部项目
    </p>
    <p>
      带编号首次写入 {{ counts.stored_batches_total }} 批 · 重试命中 {{ counts.replayed_batches_total }} 批
      · 避免重复写入 {{ counts.deduplicated_rows_total }} 行 · 未带编号 {{ counts.unmarked_batches_total }} 批
    </p>
    <div v-if="warning" class="upload-warning" role="status">
      <p v-if="counts.conflicts_total">
        编号冲突 {{ counts.conflicts_total }} 次。请核对节点归属和原始上报内容。
      </p>
      <p v-if="counts.projection_failures_total">
        派生指标写入失败 {{ counts.projection_failures_total }} 次。请先核对已保存的插件原始行，避免整批重新发送。
      </p>
      <p v-if="counts.external_unconfirmed_total">
        跨库结果待核对 {{ counts.external_unconfirmed_total }} 次。请对照 ClickHouse 记录和控制库回执。
      </p>
    </div>
    <details>
      <summary>怎样核对插件重试</summary>
      <p>
        只统计普通插件数据。带编号的上报按节点保留最近 {{ counts.receipt_limit }} 批回执，
        有效期 {{ counts.receipt_seconds }} 秒。容量不足时提前淘汰 {{ counts.evictions_total }} 条。
      </p>
      <p>
        同一编号重试时需保持项目和内容不变。旧 Agent、转发时丢失编号或回执过期后，都可能重复写入。
        核对原始行后，再按采集时间、标签和值检查派生指标。ClickHouse 和控制库分开提交。
      </p>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PluginUploads } from '@/manage/api/incident';

const props = defineProps<{ counts: PluginUploads }>();
const valid = computed(() => {
  const c = props.counts;
  return [
    c.stored_batches_total, c.unmarked_batches_total, c.replayed_batches_total, c.deduplicated_rows_total,
    c.conflicts_total, c.evictions_total, c.external_unconfirmed_total, c.projection_failures_total,
    c.receipt_limit, c.receipt_seconds,
  ].every((n) => Number.isSafeInteger(n) && n >= 0)
    && c.receipt_limit > 0 && c.receipt_seconds > 0
    && c.evictions_total <= c.stored_batches_total
    && c.replayed_batches_total <= c.deduplicated_rows_total
    && (c.replayed_batches_total === 0) === (c.deduplicated_rows_total === 0);
});
const warning = computed(() => props.counts.conflicts_total > 0
  || props.counts.external_unconfirmed_total > 0 || props.counts.projection_failures_total > 0);
</script>

<style scoped lang="less">
.upload {
  margin: 10px 0;
  padding: 10px 12px;
  border-left: 3px solid var(--el-color-primary);
  background: var(--el-fill-color-lighter);
  overflow-wrap: anywhere;
  line-height: 1.65;
}

.upload p {
  margin: 4px 0;
}

.upload summary {
  width: fit-content;
  cursor: pointer;
  color: var(--el-color-primary);
}

.upload-warning {
  padding: 4px 8px;
  background: var(--el-color-warning-light-9);
  color: var(--el-text-color-primary);
  border-left: 3px solid var(--el-color-warning);
}
</style>
