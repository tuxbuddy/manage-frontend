<template>
  <section class="ops-pulls" data-testid="ops-pull-counts" aria-label="本副本运维任务拉取">
    <p class="heading">
      <strong>运维任务拉取</strong>
      <span>本副本启动以来 · 全部项目</span>
    </p>
    <template v-if="valid">
      <div class="totals">
        <span>没有待办 <b>{{ counts.no_pending_total }}</b> 次</span>
        <span>返回任务 <b>{{ counts.with_tasks_total }}</b> 次</span>
        <span>共返回 <b>{{ counts.targets_total }}</b> 个目标</span>
      </div>
      <p v-if="counts.pending_empty_total" data-testid="ops-pull-changed">
        查到待办后有 {{ counts.pending_empty_total }} 次返回空列表。任务可能已取消或由其他请求领取，请核对目标状态与回执。
      </p>
      <p>只统计服务端正常返回的拉取请求。没有待办时，下一次仍会查库。节点是否收到或执行任务，请查看任务回执。</p>
    </template>
    <p v-else role="status">本次拉取统计无法核实，请刷新后重试。</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { OpsPullStatus } from '@/manage/api/incident';

const props = defineProps<{ counts: OpsPullStatus }>();
const valid = computed(() => {
  const value = props.counts;
  const fields = [value.no_pending_total, value.pending_empty_total, value.with_tasks_total, value.targets_total];
  return fields.every((n) => Number.isSafeInteger(n) && n >= 0)
    && value.targets_total >= value.with_tasks_total
    && (value.with_tasks_total > 0 || value.targets_total === 0);
});
</script>

<style lang="less" scoped>
.ops-pulls {
  margin: 8px 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 12px;

  @media (max-width: 480px) {
    padding-inline: 6px;
  }
  line-height: 1.65;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  color: var(--el-text-color-regular);

  p {
    margin: 0;
  }

  .heading,
  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 12px;
    color: var(--el-text-color-regular);
  }

  .heading {
    justify-content: space-between;
  }

  .totals {
    margin: 6px 0;
  }

  strong,
  b {
    color: var(--el-text-color-primary);
  }

  b {
    font-variant-numeric: tabular-nums;
  }
}
</style>
