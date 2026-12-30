<template>
  <section class="host-queue" data-testid="host-queue" aria-label="主机指标上报">
    <header>
      <strong>主机指标上报</strong>
      <span v-if="snapshot" class="stamp">心跳快照 · {{ formatTime(snapshot.heartbeat) }} · 查询时距上次心跳 {{ snapshot.age }} 秒（按留存时间）</span>
      <el-button :loading="loading" type="primary" link size="small" @click="refresh++">刷新队列</el-button>
    </header>
    <div role="status" aria-live="polite">
      <p v-if="loading">正在读取节点心跳…</p>
      <p v-else-if="failed" class="notice">无法核实该节点的队列状态，请检查项目权限或重新选择节点。</p>
      <p v-else-if="snapshot?.offline" class="notice" data-testid="host-offline">
        控制面判为离线，当前积压未知。请核对最近采样、节点状态和心跳拒绝记录，再判断主机是否停机。
      </p>
      <p v-if="!loading && !failed && !queue">
        心跳未提供主机指标队列。<template v-if="!snapshot?.offline">当前积压未知。</template>
        Agent 刚启动时，请在下次心跳后刷新。若仍缺少队列信息，请检查 Agent 版本和指标采集开关。
      </p>
      <template v-if="snapshot && queue">
        <div class="facts">
          <div>
            <span>{{ snapshot.offline ? '上次快照 · ' : '' }}{{ disk ? '磁盘队列' : '内存队列' }} · 待确认</span>
            <strong data-testid="host-pending">{{ queue.used_entries }} / {{ queue.limit_entries }} 条</strong>
            <span v-if="disk">{{ formatBytes(queue.used_bytes) }} / {{ formatBytes(queue.limit_bytes) }} · 保留 {{ formatDuration(queue.retain_sec) }}</span>
          </div>
          <div>
            <span>最早待确认</span>
            <strong>{{ queue.oldest_at ? formatTime(queue.oldest_at) : '无待确认样本' }}</strong>
            <span>最近确认 {{ queue.last_ack_at ? formatTime(queue.last_ack_at) : '本次启动后暂无' }}</span>
          </div>
          <div>
            <span>Agent 本次启动以来</span>
            <strong data-testid="host-replayed">补传确认 {{ queue.replayed_total ?? 0 }} 条</strong>
            <span :class="{ notice: queue.dropped_total || queue.evicted_total }">
              丢弃 {{ queue.dropped_total }} 条 · 淘汰 {{ queue.evicted_total }} 条
            </span>
          </div>
        </div>
        <div v-if="snapshot.upload" class="last-upload" data-testid="host-last-upload">
          <div class="upload-summary">
            <span>{{ snapshot.offline ? '上次快照 · ' : '' }}最近一次上报</span>
            <strong :class="{ notice: snapshot.upload.outcome !== 'acknowledged' }">
              {{ uploadLabels[snapshot.upload.outcome] }}
            </strong>
            <span class="upload-time">{{ formatTime(snapshot.upload.at) }} · {{ snapshot.upload.samples }} 条</span>
          </div>
          <p v-if="snapshot.upload.outcome === 'refused'">本次请求未写入。此前请求是否写入，需按采样时间核对。</p>
          <p v-else-if="snapshot.upload.outcome === 'unknown'">未收到有效确认，请按采样时间核对服务端实收记录。</p>
          <p v-else-if="queue.used_entries">仍有 {{ queue.used_entries }} 条待确认。</p>
        </div>
        <p v-else-if="snapshot.invalidUpload" class="notice" data-testid="host-upload-invalid">
          无法核实最近一次上报的结果，请按采样时间核对。队列数量来自心跳快照。
        </p>
        <p v-if="queue.degraded" class="notice" data-testid="host-degraded">
          {{ snapshot.offline ? '上次快照中' : '' }}队列已降级，部分样本可能只在内存中。检查数据目录权限和磁盘空间，确认补传后再重启。
        </p>
        <p v-else-if="!disk" class="notice">仅内存暂存，重启会丢失未确认样本。</p>
        <p v-if="queue.watermark" class="notice" data-testid="host-watermark">{{ snapshot.offline ? '上次快照' : '' }}已达容量告警水位，请检查上报链路和控制面写入。</p>
        <p v-if="queue.dropped_total || queue.evicted_total" class="notice">有样本已移出队列，请按采样时间核对服务端实收记录。</p>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { instanceApi } from '@/manage/api/instances';
import { formatBytes, formatDuration, formatTime } from '@/manage/format';
import { readHostQueue, type HostQueueSnapshot } from '../utils/host-metric-queue';

const props = defineProps<{ projectId: number; agentId: number; revision: number }>();
const uploadLabels = { acknowledged: '已确认', refused: '明确拒收', unknown: '结果未知' };
const refresh = ref(0);
const loading = ref(false);
const failed = ref(false);
const snapshot = ref<HostQueueSnapshot>();
const queue = computed(() => snapshot.value?.queue);
const disk = computed(() => queue.value?.storage === 'disk');

watch(() => [props.projectId, props.agentId, props.revision, refresh.value], async (_, __, cleanup) => {
  let live = true;
  cleanup(() => { live = false; });
  snapshot.value = undefined;
  failed.value = false;
  const { projectId, agentId } = props;
  loading.value = Boolean(projectId && agentId);
  if (!loading.value) return;
  try {
    const data = await instanceApi.runtimeStatus(agentId);
    if (live) snapshot.value = readHostQueue(data, projectId, agentId);
  } catch {
    if (live) failed.value = true;
  } finally {
    if (live) loading.value = false;
  }
}, { immediate: true });
</script>

<style lang="less" scoped>
.host-queue {
  min-width: 0;
  padding: 14px 16px;
  margin-bottom: 14px;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;

  header {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
  }

  header strong {
    margin-right: auto;
    color: var(--el-text-color-primary);
    font-size: 14px;
  }

  p {
    margin: 6px 0 0;
  }

  .stamp,
  .facts span {
    font-size: 12px;
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 226px), 1fr));
    gap: 10px;
    padding-top: 8px;
    margin-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .facts strong {
    display: block;
    color: var(--el-text-color-primary);
    font-size: 15px;
    font-variant-numeric: tabular-nums;
  }

  .last-upload {
    margin: 10px 0 0;
    padding-top: 10px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .upload-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    align-items: baseline;
  }

  .upload-summary strong {
    font-weight: 600;
    white-space: nowrap;
  }

  .upload-time {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .last-upload p {
    margin: 3px 0 0;
  }

  .notice {
    color: color-mix(in srgb, var(--el-color-warning) 48%, var(--el-text-color-primary));
    font-weight: 500;
  }
}
</style>
