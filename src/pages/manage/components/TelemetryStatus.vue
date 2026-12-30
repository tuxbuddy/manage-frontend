<template>
  <section class="telemetry" data-testid="telemetry-status">
    <div class="head">
      <strong>采集与导出</strong>
      <span v-if="result">{{ result.store.storage }} · OTel {{ states[result.export.state] || '未知' }}</span>
      <span v-else>{{ failed ? '状态获取失败' : '正在查询' }}</span>
      <el-button type="primary" link size="small" @click="revision++">刷新</el-button>
    </div>
    <template v-if="result">
      <div v-if="ingest" class="ingest" data-testid="ingest-memory">
        <p><strong>本副本上报保护</strong> · 容器占用 {{ mib(ingest.active_bytes) }} / {{ mib(ingest.limit_bytes) }}
          · 写入预留 {{ mib(ingest.reserved_bytes) }}
          <span v-if="ingest.go_limit_bytes"> · Go 内存软上限 {{ mib(ingest.go_limit_bytes) }}</span></p>
        <p v-if="ingest.busy" role="status" class="pressure">内存余量不足，批量上报暂时返回 503。请检查积压和容量，保留未确认批次。</p>
        <p>本进程启动以来因内存保护拒收 {{ ingest.refused }} 批
          <span v-if="ingest.last_refused"> · 最近拒收 {{ formatTime(ingest.last_refused) }}</span>
          <span v-if="ingest.refused"> · 请核对采集端补传结果</span></p>
      </div>
      <plugin-upload-panel v-if="result.plugin_uploads" :counts="result.plugin_uploads" />
      <incomplete-writes-panel v-if="result.incomplete_writes" :counts="result.incomplete_writes" />
      <audit-write-panel v-if="result.audit_writes" :counts="result.audit_writes" />
      <agent-traffic-panel v-if="result.agent_traffic" :traffic="result.agent_traffic" />
      <heartbeat-storage-panel v-if="result.heartbeat_storage" :counts="result.heartbeat_storage" />
      <event-watch-panel v-if="result.event_watch" :key="project" :project="project" :status="result.event_watch" />
      <ops-pull-panel v-if="result.ops_pull" :counts="result.ops_pull" />
      <div v-if="replay" class="ingest" data-testid="host-replay">
        <p class="write-header"><strong>主机指标补传</strong><span>本副本启动以来</span></p>
        <div class="write-statistics">
          <span>核对上报 <b>{{ replay.checked_batches_total }}</b> 批</span>
          <span>含重复样本 <b>{{ replay.replayed_batches_total }}</b> 批</span>
          <span>避免重复写入 <b>{{ replay.deduplicated_samples_total }}</b> 条</span>
        </div>
        <p v-if="archive && replay.archive_hits_total != null">
          其中 <b>{{ replay.archive_hits_total }}</b> 批由早期整批回执识别
        </p>
        <p v-if="archive && replay.archive_evictions_total" class="pressure" role="status">
          因容量限制已提前淘汰 {{ replay.archive_evictions_total }} 条回执。重放前请对照原始采样时间核对已有数据。
        </p>
        <p v-if="replay.last_replay">最近匹配 <time :datetime="replay.last_replay">{{ formatTime(replay.last_replay) }}</time></p>
        <details>
          <summary>核对范围与限制</summary>
          <p>只核对有来源和采样时间的主机采集批次，回执有效期 {{ replay.receipt_hours }} 小时。</p>
          <template v-if="archive">
            <p>最近 {{ replay.receipt_limit }} 批支持在原批次后追加新样本。更早的批次须整批重放，保持顺序、标签、时间和值一致。</p>
            <p>每个节点的早期回执分 {{ replay.archive_buckets }} 组，每组最多 {{ replay.archive_per_bucket }} 批。回执过期或提前淘汰后可能重复写入。</p>
          </template>
          <p v-else>每个节点最多保留最近 {{ replay.receipt_limit }} 批的摘要。重放更早的批次可能重复写入。</p>
          <p>发现已提交的整批数据时只写入新增部分。仍需核对缺测时段，重复样本数无法说明缺口已补齐。</p>
          <p v-if="result.store.storage === 'clickhouse'">ClickHouse 和回执库分开提交。若写入结果未知，请同时核对两边记录。</p>
        </details>
      </div>
      <div v-if="histograms" class="ingest" data-testid="histogram-writes">
        <p class="write-header">
          <strong>内核直方图</strong>
          <span>本副本启动以来 · {{ histograms.rollups_enabled ? '已启用分层汇总' : '仅写原始分布' }}</span>
        </p>
        <div class="write-statistics">
          <span>新写入 <b>{{ histograms.accepted_total }}</b> 批</span>
          <span>重复 <b>{{ histograms.duplicate_total }}</b> 批</span>
          <span>写入失败 <b>{{ histograms.failed_total }}</b> 次</span>
        </div>
        <div v-if="histograms.failed_total" class="pressure" role="status">
          <p v-if="histograms.last_failure">
            最近失败 <time :datetime="histograms.last_failure">{{ formatTime(histograms.last_failure) }}</time>
          </p>
          <p>请按节点和采集时间核对补传结果。失败次数包含后续已补传的尝试。</p>
        </div>
        <details>
          <summary>如何核对分布</summary>
          <p>按单个直方图批次计数。相同批次再次送达时不会重复累加。多副本部署请分别核对。</p>
          <p>到监控页核对原始批次和事件总数。缺桶的批次不参与分位计算，长窗口汇总仅供趋势参考。</p>
        </details>
      </div>
      <div v-if="writes" class="ingest" data-testid="ingest-sqlite">
        <p class="write-header"><strong>SQLite 写入</strong><span>本副本当前排队 {{ writes.waiting }} 批</span></p>
        <div class="write-statistics">
          <span>启动以来排队 <b>{{ writes.queued_total }}</b> 批</span>
          <span>遇锁重试 <b>{{ writes.retries_total }}</b> 次</span>
          <span>重试后写入 <b>{{ writes.recovered_total }}</b> 批</span>
          <span>放弃写入 <b>{{ writes.refused_total }}</b> 批</span>
        </div>
        <div v-if="writes.refused_total" class="pressure" role="status">
          <p>排队超时 {{ writes.queue_timeouts_total }} 批，写锁重试耗尽 {{ writes.refused_total - writes.queue_timeouts_total }} 批</p>
          <p v-if="writes.last_refusal">最近一次 <time :datetime="writes.last_refusal">{{ formatTime(writes.last_refusal) }}</time></p>
          <p>请检查长事务和磁盘延迟，核对采集端补传。仅在收到明确拒收标记时整批重发。</p>
        </div>
        <p>按写入批次统计。插件原始数据和派生指标分开计数。</p>
      </div>
      <p v-if="result.export.state === 'unsupported_storage'">已配置导出。ClickHouse 主存储不支持此导出器，当前已停用。</p>
      <p v-else-if="result.export.state === 'disabled'">导出开关已关闭，控制台仍可查看本地证据。</p>
      <p v-else-if="result.export.state === 'invalid_config'">导出地址配置无效，请联系平台管理员。</p>
      <p v-else>本副本最近接收成功 {{ formatTime(result.export.last_accepted) }}
        <span v-if="result.export.last_failure"> 最近异常 {{ formatTime(result.export.last_failure) }}
          · {{ stages[result.export.failure_stage || ''] || '未知环节' }}</span>
      </p>
      <p v-if="stats">本副本启动以来 已接收 {{ stats.metrics }} 条指标、{{ stats.logs }} 条事件
        · 失败批次涉及 {{ stats.failed }} 条 · 丢弃 {{ stats.dropped }} 条 · 未映射 {{ stats.unmapped }} 条
        · 待发 {{ stats.queued }}/{{ stats.capacity }} 批</p>
      <p v-if="result.store.mode === 'ttl'">指标 TTL {{ result.store.retention_hours }} 小时，由 ClickHouse 后台合并清理。</p>
      <p v-else-if="result.store.mode === 'disabled'">原始样本定期清理已关闭。</p>
      <p v-else-if="result.store.mode === 'rollup_guarded'">原始样本保留目标 {{ result.store.raw_hours }} 小时，汇总进度落后时延长。
        5 分钟汇总保留 {{ result.store.rollup_5m_hours }} 小时，小时汇总保留 {{ result.store.rollup_1h_hours }} 小时。</p>
      <p v-else-if="result.store.mode === 'scheduled'">原始样本保留 {{ result.store.raw_hours }} 小时，按小时清理。</p>
      <rollup-worker-panel v-if="result.rollup_worker" :status="result.rollup_worker" />
      <p v-if="last" data-testid="retention-last">本副本最近清理 {{ formatTime(last.ended_at) }} · {{ last.purged }} 行 · {{ last.duration_ms }} ms
        · 截至 {{ formatTime(last.cutoff) }} {{ waitReason }} {{ last.failed ? ' · 清理未完成' : '' }}</p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { dutyApi, type TelemetryStatus } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import AgentTrafficPanel from './AgentTrafficPanel.vue';
import AuditWritePanel from './AuditWritePanel.vue';
import EventWatchPanel from './EventWatchPanel.vue';
import HeartbeatStoragePanel from './HeartbeatStoragePanel.vue';
import IncompleteWritesPanel from './IncompleteWritesPanel.vue';
import OpsPullPanel from './OpsPullPanel.vue';
import PluginUploadPanel from './PluginUploadPanel.vue';
import RollupWorkerPanel from './RollupWorkerPanel.vue';

const props = defineProps<{ project: number }>();
const result = ref<TelemetryStatus>();
const failed = ref(false);
const revision = ref(0);
const ingest = computed(() => result.value?.ingest);
const replay = computed(() => result.value?.host_replay);
const archive = computed(() => (replay.value?.archive_buckets ?? 0) > 0 && (replay.value?.archive_per_bucket ?? 0) > 0);
const histograms = computed(() => result.value?.histogram_writes);
const writes = computed(() => result.value?.store.storage === 'sqlite' ? result.value.sqlite_writes : undefined);
function mib(bytes: number | undefined) {
  if (bytes === undefined) return '暂无读数';
  if (bytes > 0 && bytes < 1048576) return '<1 MiB';
  return `${Math.round(bytes / 1048576)} MiB`;
}
const stats = computed(() => result.value?.export.stats);
const last = computed(() => result.value?.store.last);
const waitReason = computed(() => {
  if (!last.value?.held_back) return '';
  const steps = last.value.waiting_for_steps || [];
  const names = [];
  if (steps.includes(300)) names.push('5 分钟');
  if (steps.includes(3600)) names.push('1 小时');
  return names.length ? ` · 等待 ${names.join('、')}汇总` : ' · 等待汇总';
});
const states: Record<string, string> = {
  disabled: '未启用', invalid_config: '配置无效', unsupported_storage: '存储不支持',
  ready: '等待新样本', starting: '初始化中', exporting: '已收到成功回执', not_started: '未启动',
  degraded: '异常', stopped: '已停止',
};
const stages: Record<string, string> = {
  read: '读取样本', encode: '编码', post: '发送或接收异常', metadata: '资源信息', cursor: '初始化游标', queue: '队列已满',
};
watch(() => [props.project, revision.value], async (_, __, cleanup) => {
  let live = true;
  cleanup(() => { live = false; });
  result.value = undefined;
  failed.value = false;
  if (!props.project) return;
  try {
    const data = await dutyApi.telemetry(props.project);
    if (live) result.value = data;
  } catch {
    if (live) failed.value = true;
  }
}, { immediate: true });
</script>
<style scoped lang="less">
.telemetry {
  min-width: 0;
  padding: 12px 16px;
  margin: 14px 0;
  font-size: 12px;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;
  background: var(--el-fill-color-lighter);
  border-radius: 8px;
}
@media (max-width: 480px) {
  .telemetry { padding-inline: 8px; }
}
.head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.ingest { margin-top: 8px; padding: 4px 0 8px; border-block: 1px solid var(--el-border-color-light); }
.ingest + .ingest { border-top: 0; margin-top: 0; }
.ingest details { margin-top: 6px; }
.ingest summary { cursor: pointer; line-height: 1.6; width: fit-content; }
.ingest time { display: inline-block; font-variant-numeric: tabular-nums; }
.pressure {
  margin-top: 8px;
  color: var(--el-text-color-primary);
  border-inline-start: 3px solid var(--el-color-warning);
  padding-inline-start: 10px;
  overflow-wrap: anywhere;
}
.pressure p { margin-top: 2px; }
.write-header { display: flex; flex-wrap: wrap; gap: 4px 14px; }
.write-header strong, .write-statistics b { color: var(--el-text-color-primary); }
.write-statistics {
  margin-top: 6px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr));
  gap: 4px 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.head strong { font-size: 14px; color: var(--el-text-color-primary); }
.head span { margin-right: auto; }
p { margin: 6px 0 0; line-height: 1.6; }
</style>
