<template>
  <section class="heartbeat-storage" data-testid="heartbeat-storage" aria-label="本副本心跳写入">
    <p class="headline">
      <strong>本副本心跳写入</strong>
      <span v-if="verified">启动以来处理 {{ counts.completed_total }} 次</span>
    </p>
    <p v-if="!verified" class="notice" role="status" data-testid="heartbeat-invalid">
      心跳统计不完整，无法核对写入结果。请刷新后再试。
    </p>
    <template v-else>
      <p class="totals">
        <span>已写入 {{ counts.written_total }}</span>
        <span>复用快照 {{ counts.reused_total }}</span>
        <strong :class="{ attention: counts.unconfirmed_total }">未确认 {{ counts.unconfirmed_total }}</strong>
      </p>
      <p v-if="counts.unconfirmed_total" role="status" class="notice" data-testid="heartbeat-unconfirmed">
        最近一次未确认发生在
        <time :datetime="counts.last_unconfirmed_at">{{ formatTime(counts.last_unconfirmed_at) }}</time>。
        当时的写入结果不确定，请核对数据库错误、节点最近心跳和后续重试。
      </p>
      <details>
        <summary>查看其他处理结果与统计范围</summary>
        <ul>
          <li>已有更晚心跳 {{ counts.superseded_total }} 次</li>
          <li>同一时刻已存相同值 {{ counts.equivalent_total }} 次</li>
          <li>节点已禁用或不存在 {{ counts.rejected_total }} 次</li>
        </ul>
        <p>已写入 {{ counts.written_total }} 次，其中 {{ counts.direct_total }} 次由 PostgreSQL 直接返回写入行，省去一次快照查询。</p>
        <p>统计本副本全部项目进入存储处理的心跳次数。重复快照可以在有效期内复用。鉴权失败、排队超时等提前拒绝的请求未计入。副本重启后重新计数。</p>
      </details>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HeartbeatStorage } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';

const props = defineProps<{ counts: HeartbeatStorage }>();
const verified = computed(() => {
  const v = props.counts;
  const results = [
    v.written_total, v.reused_total, v.superseded_total, v.equivalent_total,
    v.rejected_total, v.unconfirmed_total,
  ];
  if (![...results, v.completed_total, v.direct_total].every((n) => Number.isSafeInteger(n) && n >= 0)
    || v.direct_total > v.written_total || results.reduce((sum, n) => sum + n, 0) !== v.completed_total) {
    return false;
  }
  if (!v.unconfirmed_total) return v.last_unconfirmed_at === undefined;
  const at = v.last_unconfirmed_at;
  return typeof at === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(at)
    && Number.isFinite(Date.parse(at)) && new Date(at).toISOString().slice(0, 19) === at.slice(0, 19);
});
</script>

<style scoped lang="less">
.heartbeat-storage {
  min-width: 0;
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid var(--el-border-color-light);
  font-variant-numeric: tabular-nums;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.headline, .totals { display: flex; flex-wrap: wrap; gap: 2px 14px; }
p, ul, details { margin: 6px 0 0; }
.headline { margin: 0; }
strong { color: var(--el-text-color-primary); }
.attention { color: var(--el-color-warning-dark-2); }
summary { cursor: pointer; width: fit-content; }
ul { padding-inline-start: 20px; }
.notice { padding-inline-start: 8px; border-inline-start: 3px solid var(--el-color-warning); }
</style>
