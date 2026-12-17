// 中继管理页实时运行态聚合 / YAML 差异 / 任务状态纯函数（manage-frontend#15）。
//
// 数据来源：既有指标查询接口（relay.* 由 manage-agent#102 上报），不新增后端采集面；
// 只有节点配置开启 telemetry.enabled 时才请求指标，关闭时页面保持 r32 静态拓扑行为。
import type { MetricSample, OpsTask } from '@/manage/api';

export const RELAY_OPEN_RESULTS = [
  'ok',
  'no_route',
  'denied',
  'unreachable',
  'deadline',
  'loop',
  'busy',
  'bad_request',
  'e2e_failed',
] as const;

export const RELAY_RUNTIME_METRICS = [
  'relay.parent_connected',
  'relay.children',
  'relay.streams_active',
  'relay.streams_total',
  'relay.open_total',
  'relay.dial_failures_total',
  'relay.reconnects_total',
] as const;

export interface RelayRuntimeState {
  agentId: number;
  reported: boolean;
  parentConnected?: number;
  children?: number;
  activeStreams?: number;
  streamsTotal?: number;
  dialFailures?: number;
  reconnects?: number;
  openResults: Record<string, number>;
  lastTs?: number;
}

export interface RelayMetricInput {
  metric: string;
  samples: MetricSample[];
}

/** 解析指标 tags：兼容 JSON 对象字符串与 k=v,k2=v2 串（控制面两种形态都可能出现）。 */
export function parseMetricTags(raw: unknown): Record<string, string> {
  if (raw && typeof raw === 'object') {
    const out: Record<string, string> = {};
    Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined && v !== null) out[k] = String(v);
    });
    return out;
  }
  const text = String(raw ?? '').trim();
  if (!text) return {};
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        const out: Record<string, string> = {};
        Object.entries(parsed as Record<string, unknown>).forEach(([k, v]) => {
          if (v !== undefined && v !== null) out[k] = String(v);
        });
        return out;
      }
    } catch {
      // fall through to k=v parsing
    }
  }
  const out: Record<string, string> = {};
  text.split(',').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (key) out[key] = value;
    }
  });
  return out;
}

/** 指标时间戳归一到毫秒：兼容秒级数字、毫秒数字、数字字符串与 RFC3339。 */
export function sampleTsMs(ts: unknown): number {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts > 1e12 ? ts : ts * 1000;
  }
  const text = String(ts ?? '').trim();
  if (!text) return 0;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const num = Number(text);
    return num > 1e12 ? num : num * 1000;
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 从 relay.* 原始样本聚合每个 Agent 的最新运行态（无样本的 Agent 不出现在结果中）。 */
export function summarizeRelayRuntime(inputs: RelayMetricInput[]): Record<number, RelayRuntimeState> {
  const states: Record<number, RelayRuntimeState> = {};
  const latest = new Map<string, { ts: number; value: number }>();
  const latestOpen = new Map<string, { ts: number; value: number }>();

  const ensure = (agentId: number): RelayRuntimeState => {
    if (!states[agentId]) {
      const openResults: Record<string, number> = {};
      RELAY_OPEN_RESULTS.forEach((code) => { openResults[code] = 0; });
      states[agentId] = { agentId, reported: false, openResults };
    }
    return states[agentId];
  };

  inputs.forEach(({ metric, samples }) => {
    if (!Array.isArray(samples)) return;
    samples.forEach((sample) => {
      const agentId = Number(sample?.agent_id);
      const value = Number(sample?.value);
      if (!Number.isFinite(agentId) || !Number.isFinite(value)) return;
      const ts = sampleTsMs(sample?.ts);
      const state = ensure(agentId);
      state.reported = true;
      if (ts > (state.lastTs || 0)) state.lastTs = ts;
      if (ts <= 0) return;
      if (metric === 'relay.open_total') {
        const result = parseMetricTags(sample?.tags).result || '';
        if (!result) return;
        const key = `${agentId}|${result}`;
        const prev = latestOpen.get(key);
        if (!prev || ts > prev.ts) latestOpen.set(key, { ts, value });
        return;
      }
      const key = `${agentId}|${metric}`;
      const prev = latest.get(key);
      if (!prev || ts > prev.ts) latest.set(key, { ts, value });
    });
  });

  latest.forEach(({ value }, key) => {
    const [agentText, metric] = key.split('|');
    const state = states[Number(agentText)];
    if (!state) return;
    switch (metric) {
      case 'relay.parent_connected': state.parentConnected = value; break;
      case 'relay.children': state.children = value; break;
      case 'relay.streams_active': state.activeStreams = value; break;
      case 'relay.streams_total': state.streamsTotal = value; break;
      case 'relay.dial_failures_total': state.dialFailures = value; break;
      case 'relay.reconnects_total': state.reconnects = value; break;
      default: break;
    }
  });

  latestOpen.forEach(({ value }, key) => {
    const [agentText, result] = key.split('|');
    const state = states[Number(agentText)];
    if (!state) return;
    state.openResults[result] = value;
  });

  return states;
}

export type DiffLineType = 'same' | 'add' | 'del';
export interface DiffLine {
  type: DiffLineType;
  text: string;
}

/** 行级 LCS 差异：同一行相同保留，新增/删除分别标记 add/del（用于当前 YAML vs 最近成功下发 YAML）。 */
export function diffLines(before: string, after: string): DiffLine[] {
  const split = (text: string): string[] => {
    const normalized = String(text || '').replace(/\r\n/g, '\n');
    if (!normalized) return [];
    const lines = normalized.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines;
  };
  const a = split(before);
  const b = split(after);
  const n = a.length;
  const m = b.length;
  // dp[i][j] = LCS length of a[i:], b[j:]
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < n) { out.push({ type: 'del', text: a[i] }); i += 1; }
  while (j < m) { out.push({ type: 'add', text: b[j] }); j += 1; }
  return out;
}

export function isYamlDifferent(before: string, after: string): boolean {
  return diffLines(before, after).some((line) => line.type !== 'same');
}

export const TASK_TERMINAL_STATUSES = new Set(['success', 'failed', 'partial_success', 'timeout', 'canceled']);

export function isTerminalTaskStatus(status: string): boolean {
  return TASK_TERMINAL_STATUSES.has(String(status || '').toLowerCase());
}

/** 提取下发任务失败原因：优先任务级 reason，否则取第一个失败 target 的 message。 */
export function taskFailureReason(task?: OpsTask | null): string {
  if (!task) return '';
  if (task.reason) return String(task.reason);
  const failed = (task.targets || []).find((target) => target.status && target.status !== 'success');
  return failed?.message ? String(failed.message) : '';
}

/** 取任务下发载荷中的 relay 配置 YAML（plugin_action configure）。 */
export function relayTaskConfig(task?: OpsTask | null): string {
  const payload = (task?.payload || {}) as Record<string, unknown>;
  if (payload.plugin !== 'relay' || payload.action !== 'configure') return '';
  return typeof payload.config === 'string' ? payload.config : '';
}

/** 从任务列表里挑出最近一条成功的 relay configure 任务。 */
export function latestSuccessfulRelayTask(tasks: OpsTask[]): OpsTask | null {
  const list = (tasks || []).filter((task) => {
    if (String(task.status).toLowerCase() !== 'success') return false;
    return Boolean(relayTaskConfig(task));
  });
  if (!list.length) return null;
  return list.sort((a, b) => Number(b.id) - Number(a.id))[0];
}

/** 计算最近成功下发 YAML 与当前 YAML 的差异摘要。 */
export function summarizeYamlDiff(current: string, applied: string): { status: 'same' | 'different' | 'none'; lines: DiffLine[]; added: number; removed: number } {
  if (!applied) return { status: 'none', lines: [], added: 0, removed: 0 };
  const lines = diffLines(applied, current);
  const added = lines.filter((line) => line.type === 'add').length;
  const removed = lines.filter((line) => line.type === 'del').length;
  return { status: added || removed ? 'different' : 'same', lines, added, removed };
}
