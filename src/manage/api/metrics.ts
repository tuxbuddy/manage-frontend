// ==================== 指标 ====================
//
// issue #1 从 api.ts 拆出：插件原始指标样本查询（明细/指标名/节点最新值）。
// 聚合与元数据契约见 aggregates.ts（metricMetaApi）。
import { get } from './client';

export interface MetricSample {
  id: number;
  agent_id: number;
  metric: string;
  value: number;
  tags: string;
  ts: number;
}

// 原始样本与节点快照使用 RFC3339，聚合接口和部分旧服务使用 Unix 秒。
// 日期只在接口边界解析一次，页面上不把缺测或错误的来源当成有效读数。
type WireSample = Omit<MetricSample, 'ts'> & { ts: number | string };

function decodeSamples(rows: WireSample[] | null, agentId?: number, metric?: string) {
  const list: MetricSample[] = [];
  let rejected = 0;
  (rows || []).forEach((row) => {
    const ts = typeof row?.ts === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(row.ts)
      ? Math.floor(Date.parse(row.ts) / 1000)
      : row?.ts;
    if (!row || typeof ts !== 'number' || !Number.isSafeInteger(ts) || ts <= 0 || ts > 253402300799
      || !Number.isSafeInteger(row.agent_id) || row.agent_id <= 0 || (agentId && agentId !== row.agent_id)
      || typeof row.metric !== 'string' || !row.metric.trim() || (metric && metric !== row.metric)
      || !Number.isFinite(row.value)) {
      rejected += 1;
      return;
    }
    list.push({ ...row, tags: row.tags || '', ts });
  });
  return { list, rejected };
}

export const metricApi = {
  query: (projectId: number, params: { agent_id?: number; metric?: string; from?: number; to?: number; limit?: number }) =>
    get<{ list: WireSample[] }>(`/api/v1/projects/${projectId}/metrics`, params as Record<string, unknown>)
      .then(({ list }) => decodeSamples(list, params.agent_id, params.metric)),
  names: (projectId: number) => get<{ list: string[] }>(`/api/v1/projects/${projectId}/metrics/names`),
  latest: (agentId: number) => get<{ list: WireSample[] }>(`/api/v1/agents/${agentId}/metrics/latest`).then(({ list }) => decodeSamples(list, agentId)),
};
