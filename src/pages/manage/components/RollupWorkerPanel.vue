<template>
  <section class="worker" data-testid="rollup-worker" aria-label="指标汇总">
    <div class="heading">
      <strong>指标汇总 · 本副本</strong>
      <span v-if="valid" :class="{ caution: warning }" data-testid="rollup-role">{{ role }}</span>
    </div>
    <p v-if="!valid" class="caution" role="status">无法核实汇总状态，请刷新后核对服务版本与租约。</p>
    <template v-else-if="status.mode === 'lease' || status.mode === 'per_replica'">
      <p v-if="status.mode === 'per_replica'" class="caution">协调已关闭。多副本部署时各副本都会巡检，请检查配置。</p>
      <p v-else-if="!status.active">其他副本可能正在执行。请核对租约与各副本记录，确认集群汇总进度。</p>
      <div class="counts" data-testid="rollup-counts">
        <span>启动以来完成 <b>{{ status.completed_total }}</b> 次</span>
        <span>失败 <b>{{ status.failed_total }}</b> 次</span>
        <span>中断 <b>{{ status.interrupted_total }}</b> 次</span>
      </div>
      <template v-if="status.last">
        <p class="result" data-testid="rollup-last">
          <span>最近一次巡检<span :class="{ caution: status.last.outcome !== 'completed' }">{{ outcomes[status.last.outcome] }}</span></span>
          <time :datetime="status.last.ended_at">{{ formatTime(status.last.ended_at) }}</time>
          <span>耗时 {{ status.last.duration_ms }} ms</span>
        </p>
        <p v-if="status.last.failed_stages?.length" class="caution" data-testid="rollup-failure">
          未完成的步骤有{{ status.last.failed_stages.map((id) => stages.get(id)).join('、') }}。请核对汇总游标与数据库日志。
        </p>
        <p v-if="status.last.outcome === 'interrupted'">请检查任务接管情况。当前汇总范围需按游标核对。</p>
        <p v-else-if="status.last.outcome === 'completed'">巡检已完成。历史数据覆盖范围仍需按时间窗核对。</p>
      </template>
      <p v-else>本副本尚无巡检结果。</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { RollupWorkerStatus } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';

const props = defineProps<{ status: RollupWorkerStatus }>();
const outcomes = { completed: '完成', failed: '失败', interrupted: '中断' };
const stages = new Map([
  ['aggregate_300', '5 分钟汇总'], ['aggregate_3600', '小时汇总'],
  ['purge_300', '5 分钟汇总清理'], ['purge_3600', '小时汇总清理'],
]);
function count(n: unknown) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}
const valid = computed(() => {
  const s = props.status;
  if (!s || !['lease', 'per_replica', 'starting', 'stopped', 'clickhouse'].includes(s.mode)
    || typeof s.active !== 'boolean' || typeof s.running !== 'boolean'
    || (s.running && !s.active) || (s.active && !['lease', 'per_replica'].includes(s.mode))) return false;
  if (![s.completed_total, s.failed_total, s.interrupted_total].every(count)) return false;
  const last = s.last;
  if (last === undefined) return !s.completed_total && !s.failed_total && !s.interrupted_total;
  if (!last || typeof last.ended_at !== 'string' || !Number.isFinite(Date.parse(last.ended_at)) || !count(last.duration_ms)) return false;
  const errors = last.failed_stages === undefined ? [] : last.failed_stages;
  if (!Array.isArray(errors) || new Set(errors).size !== errors.length || !errors.every((id) => stages.has(id))) return false;
  if (last.outcome === 'completed') return s.completed_total > 0 && !errors.length;
  if (last.outcome === 'failed') return s.failed_total > 0 && errors.length > 0;
  return last.outcome === 'interrupted' && s.interrupted_total > 0;
});
const role = computed(() => {
  const s = props.status;
  if (s.mode === 'starting') return '等待启动';
  if (s.mode === 'stopped') return '巡检已停止';
  if (s.mode === 'clickhouse') return 'ClickHouse 处理长时间窗';
  const state = s.running ? '正在巡检' : s.active ? '等待下次巡检' : '当前未执行';
  return (s.mode === 'lease' ? '租约协调' : '各副本独立执行') + ' · ' + state;
});
const warning = computed(() => ['stopped', 'per_replica'].includes(props.status.mode));
</script>

<style lang="less" scoped>
.worker {
  min-width: 0;
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 8px;
  color: var(--el-text-color-regular);
  background: var(--el-bg-color);
  font-size: 12px;
  line-height: 1.65;
  overflow-wrap: anywhere;

  .heading,
  .counts {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 16px;
  }

  .heading {
    justify-content: space-between;
  }

  .counts {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
    font-variant-numeric: tabular-nums;
  }

  strong,
  b {
    font-size: 14px;
    color: var(--el-text-color-primary);
  }

  .result {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 12px;
    font-variant-numeric: tabular-nums;

    time {
      min-width: 0;
      white-space: normal;
      word-break: keep-all;
    }
  }

  @media (max-width: 480px) {
    padding-inline: 6px;

    strong {
      font-size: 13px;
    }
  }

  p {
    margin: 6px 0 0;
  }

  .caution {
    color: color-mix(in srgb, var(--el-color-warning) 48%, var(--el-text-color-primary));
    font-weight: 600;
  }
}
</style>
