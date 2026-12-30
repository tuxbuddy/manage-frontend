import type { AgentRuntimeStatus } from '@/manage/api/instances';

interface QueueFields {
  storage: 'disk' | 'memory';
  limit_entries: number;
  used_entries: number;
  used_bytes: number;
  limit_bytes?: number;
  retain_sec?: number;
  degraded: boolean;
  watermark: boolean;
  dropped_total: number;
  evicted_total: number;
  replayed_total?: number;
  oldest_at?: number;
  last_ack_at?: number;
}

function count(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

function timestamp(n: unknown): n is number {
  return count(n) && n > 0 && n <= 253402300799;
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function queueFields(value: unknown): value is QueueFields {
  if (!record(value) || !count(value.limit_entries) || value.limit_entries === 0
    || !count(value.used_entries) || !count(value.used_bytes)
    || typeof value.degraded !== 'boolean' || typeof value.watermark !== 'boolean'
    || !count(value.dropped_total) || !count(value.evicted_total)
    || (value.replayed_total !== undefined && !count(value.replayed_total))
    || (value.last_ack_at !== undefined && !timestamp(value.last_ack_at))) return false;
  if (value.used_entries > 0 ? !timestamp(value.oldest_at) : value.oldest_at !== undefined) return false;
  if (value.storage === 'memory') return value.used_bytes === 0;
  return value.storage === 'disk' && count(value.limit_bytes) && value.limit_bytes > 0
    && count(value.retain_sec) && value.retain_sec > 0;
}

interface LastUpload {
  at: number;
  samples: number;
  outcome: 'acknowledged' | 'refused' | 'unknown';
}

function validUpload(value: unknown, lastAck?: number): value is LastUpload {
  if (!record(value) || !count(value.samples) || !value.samples || value.samples > 1000 || !timestamp(value.at)) return false;
  if (value.outcome === 'acknowledged') return lastAck === value.at;
  return (value.outcome === 'refused' || value.outcome === 'unknown')
    && (lastAck === undefined || value.at >= lastAck);
}

export interface HostQueueSnapshot {
  heartbeat: number;
  offline: boolean;
  age: number;
  queue?: QueueFields;
  upload?: LastUpload;
  invalidUpload?: boolean;
}

// Omitted blocks are normal for older or disabled collectors. An ambiguous,
// partial or out-of-scope block cannot establish a zero or a healthy state.
export function readHostQueue(
  status: AgentRuntimeStatus, projectId: number, agentId: number,
): HostQueueSnapshot | undefined {
  if (!status || status.agent_id !== agentId || (status.project_id !== undefined && status.project_id !== projectId)) {
    throw new Error('Mismatched agent or project');
  }
  const stamp = status.project_id === projectId && timestamp(status.last_heartbeat_at)
    && count(status.heartbeat_age_sec) && ['online', 'offline'].includes(status.online)
    ? { heartbeat: status.last_heartbeat_at, age: status.heartbeat_age_sec, offline: status.online === 'offline' }
    : undefined;
  const stats = status.persistence_stats;
  if (stats === undefined) return stamp;
  if (!Array.isArray(stats)) throw new Error('Invalid persistence block');
  const found = stats.filter((entry) => record(entry) && entry.mechanism === 'host_metrics');
  if (!found.length) return stamp;
  const [queue] = found;
  if (!stamp || found.length !== 1 || !queueFields(queue)) throw new Error('Unverified host queue');
  // Older agents omit the per-request outcome. A malformed extension must
  // not hide independently validated queue depth or imply success.
  if (!('last_upload' in queue)) return { ...stamp, queue };
  const upload = queue.last_upload;
  if (!validUpload(upload, queue.last_ack_at)) return { ...stamp, queue, invalidUpload: true };
  return { ...stamp, queue, upload };
}
