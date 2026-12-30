<template>
  <section class="sql-traffic" data-testid="agent-traffic" aria-label="本副本采集请求">
    <p class="traffic-header">
      <strong>本副本采集请求</strong>
      <span>数据库连接使用 {{ traffic.in_use }} / {{ traffic.open_limit }}</span>
    </p>
    <div class="lanes">
      <div v-for="lane in lanes" :key="lane.name">
        <b>{{ lane.name }}</b>
        <span>处理中 {{ lane.data.active }} / {{ lane.data.limit }}</span>
        <span :class="{ pending: lane.data.waiting > 0 }">排队 {{ lane.data.waiting }}</span>
      </div>
    </div>
    <p v-if="waiting" role="status" class="notice">
      有 {{ waiting }} 个请求正在等待处理。刷新后若仍有排队，先检查数据库长事务和写入耗时。
    </p>
    <p v-if="heartbeatRefusals" class="notice" data-testid="heartbeat-refusals">
      本副本启动以来拒绝心跳 {{ heartbeatRefusals }} 次。<template v-if="traffic.heartbeat.last_refusal">最近一次
        <time :datetime="traffic.heartbeat.last_refusal">{{ formatTime(traffic.heartbeat.last_refusal) }}</time>。</template>
      计数覆盖本副本，无法定位具体节点。请核对节点心跳与采样时间，以及各副本的排队情况。
    </p>
    <details>
      <summary>启动以来拒绝 {{ rejected }} 个请求 · 查看等待与拒绝记录</summary>
      <p>数据库已打开 {{ traffic.open }} 个连接，累计等待 {{ traffic.pool_waits_total }} 次，共 {{ traffic.pool_wait_ms_total }} 毫秒。连接等待包含本副本的其他业务。</p>
      <p>排队预算为 {{ traffic.queue_timeout_ms }} 毫秒。排队时不占数据库连接。恢复执行时可能已经超过预算，此时仍会拒绝请求。</p>
      <p>分段耗时自本副本启动起累计。等待结束含放行、超时和取消，队满不计等待。处理结束含失败请求。</p>
      <dl v-for="lane in lanes" :key="lane.name">
        <dt>{{ lane.name }}</dt>
        <dd>
          队列上限 {{ lane.data.queue_limit }}，累计排队 {{ lane.data.queued_total }}，随后进入处理 {{ lane.data.resumed_total }}，
          超时 {{ lane.data.timeouts_total }}，队满 {{ lane.data.full_total }}，取消 {{ lane.data.canceled_total }}
        </dd>
        <dd v-if="lane.timing">
          <template v-if="lane.timing.wait_finished_total">
            等待满 500 毫秒 {{ lane.timing.wait_ge_500ms_total }} / {{ lane.timing.wait_finished_total }} 次，
            最长等待 {{ lane.timing.wait_max_ms }} 毫秒
          </template>
          <template v-else>尚无结束的等待</template>
          <span v-if="lane.timing.deadline_after_acquire_total" class="overdue">
            拿到名额时已超时 {{ lane.timing.deadline_after_acquire_total }} 次，已计入超时。
          </span>
          <span v-if="lane.timing.handler_finished_total" class="handling">
            处理满 500 毫秒 {{ lane.timing.handler_ge_500ms_total }} / {{ lane.timing.handler_finished_total }} 次，
            最长处理 {{ lane.timing.handler_max_ms }} 毫秒
          </span>
          <span v-else class="handling">尚无结束的处理</span>
        </dd>
        <dd v-else-if="lane.data.timing == null">本次响应未提供分段耗时。</dd>
        <dd v-else>分段耗时无法核对，请刷新后复查。</dd>
        <dd v-if="lane.data.last_refusal">
          最近拒绝 <time :datetime="lane.data.last_refusal">{{ formatTime(lane.data.last_refusal) }}</time>
        </dd>
      </dl>
      <p v-if="traffic.upload.timeouts_total || traffic.upload.full_total">
        请核对采集端的补传记录和原始采样时间。进入处理程序后仍可能写入失败。
      </p>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { AgentTraffic, AgentTrafficLane } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';

const props = defineProps<{ traffic: AgentTraffic }>();
function validTime(count: number, slow: number, maximum: number) {
  return [count, slow, maximum].every((n) => Number.isSafeInteger(n) && n >= 0)
    && slow <= count && (count > 0 || maximum === 0) && (slow > 0) === (maximum >= 500);
}

function verifiedTiming(lane: AgentTrafficLane) {
  const t = lane.timing;
  if (!t) return;
  const count = t.wait_finished_total;
  const expired = t.deadline_after_acquire_total;
  if (
    !validTime(count, t.wait_ge_500ms_total, t.wait_max_ms)
    || !validTime(t.handler_finished_total, t.handler_ge_500ms_total, t.handler_max_ms)
    || count !== lane.queued_total - lane.waiting
    || count !== lane.resumed_total + lane.timeouts_total + lane.canceled_total
    || !Number.isSafeInteger(expired) || expired < 0 || expired > lane.timeouts_total
  ) return;
  return t;
}

const lanes = computed(() => [
  { name: '指标与插件上报', data: props.traffic.upload },
  { name: '节点心跳', data: props.traffic.heartbeat },
  { name: '运维任务拉取', data: props.traffic.task_pull },
].map((lane) => ({ ...lane, timing: verifiedTiming(lane.data) })));
const heartbeatRefusals = computed(() => props.traffic.heartbeat.timeouts_total + props.traffic.heartbeat.full_total);
const waiting = computed(() => lanes.value.reduce((n, { data }) => n + data.waiting, 0));
const rejected = computed(() => lanes.value.reduce((n, { data }) => n + data.timeouts_total + data.full_total, 0));
</script>

<style scoped lang="less">
.sql-traffic {
  border-top: 1px solid var(--el-border-color-light);
  margin-top: 8px;
  padding-top: 8px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  line-height: 1.6;
}
.traffic-header { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 0; }
.lanes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr));
  gap: 6px 12px;
  margin: 6px 0;
}
.lanes > div { display: flex; flex-wrap: wrap; gap: 0 10px; }
.lanes b { width: 100%; }
.overdue, .handling { display: block; }
strong, b, dt { color: var(--el-text-color-primary); }
dt, b, .pending { font-weight: 600; }
summary { cursor: pointer; width: fit-content; }
p, dl { margin: 6px 0 0; }
dd { margin: 0; }
.notice { padding-inline-start: 8px; border-inline-start: 3px solid var(--el-color-warning); }
</style>
