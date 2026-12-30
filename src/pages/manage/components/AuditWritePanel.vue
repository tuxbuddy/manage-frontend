<template>
  <section class="audit-writes" data-testid="audit-writes" aria-label="本副本审计写入">
    <p class="heading">
      <strong>审计写入</strong>
      <span>本副本启动以来 · 全部项目</span>
    </p>
    <p v-if="!valid" role="status">本次审计统计无法核实，请刷新后重试。</p>
    <p v-else-if="!counts.submitted_total">暂无审计写入</p>
    <template v-else>
      <div class="totals">
        <span>提交 <b>{{ counts.submitted_total }}</b> 条</span>
        <span>已确认 <b>{{ counts.confirmed_total }}</b> 条</span>
        <span>待确认 <b>{{ counts.pending }}</b> 条</span>
        <span>队列 {{ counts.queue_depth }} / {{ counts.queue_capacity }}</span>
      </div>
      <p v-if="counts.retry_pending" class="waiting" data-testid="audit-retrying" role="status">
        <b>重试中 {{ counts.retry_pending }} 条</b>，已计入待确认。请检查数据库连接并稍后刷新，进程退出后无法继续重试。
      </p>
      <div v-if="counts.unconfirmed_total || counts.http_dropped_total" class="check" data-testid="audit-check" role="status">
        <strong>需要核对历史记录</strong>
        <p v-if="counts.http_dropped_total">
          HTTP 队列满丢弃 {{ counts.http_dropped_total }} 条
          <span v-if="counts.last_drop_at"> · 最近丢弃 <time :datetime="counts.last_drop_at">{{ formatTime(counts.last_drop_at) }}</time></span>
        </p>
        <p v-if="counts.unconfirmed_total">
          已结束处理，仍未确认 {{ counts.unconfirmed_total }} 条<span v-if="counts.retry_overflow_total">，其中 {{ counts.retry_overflow_total }} 条未取得重试名额</span>
          <span v-if="counts.last_unconfirmed_at"> · 最近发生 <time :datetime="counts.last_unconfirmed_at">{{ formatTime(counts.last_unconfirmed_at) }}</time></span>
        </p>
        <p>请按时间和请求编号核对操作日志。未收到写入确认的记录可能已经入库，无需重做业务操作。</p>
      </div>
      <template v-if="counts.write_errors_total">
        <p>首次写入失败 {{ counts.deferred_total }} 条 · 已补回 {{ counts.recovered_total }} 条，计入已确认。</p>
        <p>写入失败 {{ counts.write_errors_total }} 次，按尝试计，单次可能包含多条记录。
          <span v-if="counts.last_error_at">最近失败{{ reason }} <time :datetime="counts.last_error_at">{{ formatTime(counts.last_error_at) }}</time></span>
        </p>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { AuditWriteStatus } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';

const props = defineProps<{ counts: AuditWriteStatus }>();
const reasons = {
  canceled: '请求取消',
  timeout: '写入超时',
  internal: '服务异常',
  data: '数据约束',
  database: '数据库异常',
};
const reason = computed(() => {
  const code = props.counts.last_error_kind;
  return code && Object.prototype.hasOwnProperty.call(reasons, code) ? `（${reasons[code]}）` : '';
});
const valid = computed(() => {
  const s = props.counts;
  const totals = [
    s.submitted_total, s.confirmed_total, s.pending, s.queue_depth, s.queue_capacity,
    s.http_dropped_total, s.write_errors_total, s.deferred_total, s.retry_pending,
    s.recovered_total, s.unconfirmed_total, s.retry_overflow_total,
  ];
  const times = [s.last_drop_at, s.last_error_at, s.last_unconfirmed_at];
  return totals.every((n) => Number.isSafeInteger(n) && n >= 0)
    && times.every((at) => at === undefined || (typeof at === 'string' && Number.isFinite(Date.parse(at))))
    && s.queue_capacity > 0 && s.queue_depth <= s.queue_capacity
    && s.queue_depth + s.retry_pending <= s.pending
    && s.recovered_total <= s.confirmed_total
    && s.retry_overflow_total <= s.unconfirmed_total
    && (s.deferred_total > 0) === (s.write_errors_total > 0)
    && s.submitted_total === s.confirmed_total + s.pending + s.unconfirmed_total + s.http_dropped_total
    && s.deferred_total === s.retry_pending + s.recovered_total + s.unconfirmed_total;
});
</script>

<style lang="less" scoped>
.audit-writes {
  margin: 8px 0;
  padding: 10px 12px;
  min-width: 0;
  overflow-wrap: anywhere;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.65;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-regular);

  @media (max-width: 480px) {
    padding-inline: 6px;
  }

  p {
    margin: 0;
  }

  .heading,
  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 12px;
  }

  .heading {
    justify-content: space-between;
  }

  strong,
  b {
    color: var(--el-text-color-primary);
  }

  .check,
  .waiting {
    margin-block: 6px;
    padding: 6px 8px;
    border-inline-start: 3px solid var(--el-color-warning);
    background: var(--el-color-warning-light-9);
  }

  .check {
    border-color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }
}
</style>
