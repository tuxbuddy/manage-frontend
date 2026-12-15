// 系统瓶颈分布 / 最热主机的纯计算层（epic #17 §十 层 2）。
//
// 口径单一事实源：
//   - 资源占用分档（正常/偏高/高危）同时供瓶颈分布与 KPI 徽标使用，
//     避免两处阈值不一致；
//   - 窗口内无采样的资源不产出「0 台主机」的假分档行，由页面展示空态；
//   - 主机去重与排行计数按 agent_id，不按主机名（克隆机/重名主机不会互相吞掉）。
export type ResourceLevel = 'ok' | 'warn' | 'danger';

/** 占用类指标分档阈值：≥90 高危、≥70 偏高（与页面 KPI 徽标同源）。 */
export const USAGE_WARN_THRESHOLD = 70;
export const USAGE_DANGER_THRESHOLD = 90;

export const RESOURCE_LEVEL_LABEL: Record<ResourceLevel, string> = {
  ok: '正常',
  warn: '偏高',
  danger: '高危',
};

export const RESOURCE_LEVEL_THEME: Record<ResourceLevel, 'success' | 'warning' | 'danger'> = {
  ok: 'success',
  warn: 'warning',
  danger: 'danger',
};

/** 占用率类指标：*_usage / cpu_usage。非占用类指标不分档，避免把速率/容量当百分比。 */
export function isUsageMetric(metric: string): boolean {
  return metric.endsWith('_usage') || metric === 'cpu_usage';
}

export function metricLevel(metric: string, value: number): ResourceLevel {
  if (!isUsageMetric(metric) || !Number.isFinite(value)) return 'ok';
  if (value >= USAGE_DANGER_THRESHOLD) return 'danger';
  if (value >= USAGE_WARN_THRESHOLD) return 'warn';
  return 'ok';
}

export interface BottleneckHost {
  agentId: number;
  host: string;
  value: number;
}

export interface BottleneckRow {
  metric: string;
  label: string;
  ok: number;
  warn: number;
  danger: number;
  /** 窗口内有采样的主机数（不是项目节点总数）。 */
  total: number;
  /** 偏高及以上主机，按窗口最高占用倒序；单主机模式始终保留当前主机，即使正常档。 */
  top: BottleneckHost[];
  /** 偏高及以上但未在 top 中展开的主机数（全项目模式最多展示 3 台）。 */
  topHidden: number;
}

export interface HotHostSample {
  agent_id: number;
  value: number;
}

export interface HotHostMetricInput {
  metric: string;
  label: string;
  samples: HotHostSample[];
}

export interface AgentIdentity {
  id: number;
  hostname?: string;
  ip?: string;
}

export interface HotHostsSummary {
  hotHosts: Record<string, { host: string; value: number }>;
  rows: BottleneckRow[];
  /** 至少一个资源偏高及以上的唯一主机数（按 agent_id 去重，右侧锚点计数）。 */
  flagged: number;
  /** 窗口内完全没有采样、未产出分档行的资源名称。 */
  noDataLabels: string[];
}

const DEFAULT_TOP_LIMIT = 3;

export function summarizeHotHosts(
  inputs: HotHostMetricInput[],
  agents: AgentIdentity[],
  options: { singleHost: boolean; topLimit?: number },
): HotHostsSummary {
  const topLimit = Math.max(1, options.topLimit ?? DEFAULT_TOP_LIMIT);
  const agentById = new Map(agents.map((agent) => [agent.id, agent]));
  const hotHosts: HotHostsSummary['hotHosts'] = {};
  const rows: BottleneckRow[] = [];
  const noDataLabels: string[] = [];
  const flagged = new Set<number>();

  inputs.forEach(({ metric, label, samples }) => {
    const byAgent = new Map<number, number>();
    samples.forEach((sample) => {
      const value = Number(sample.value);
      if (!Number.isFinite(value)) return;
      const current = byAgent.get(sample.agent_id);
      if (current === undefined || value > current) byAgent.set(sample.agent_id, value);
    });
    if (byAgent.size === 0) {
      // 无采样不产出分档行，否则页面会渲染成「0 台主机」的假正常。
      noDataLabels.push(label);
      return;
    }

    const perHost: BottleneckHost[] = Array.from(byAgent.entries())
      .map(([agentId, value]) => {
        const agent = agentById.get(agentId);
        return {
          agentId,
          host: agent ? agent.hostname || agent.ip || `#${agentId}` : `#${agentId}`,
          value,
        };
      })
      .sort((a, b) => b.value - a.value || a.agentId - b.agentId);

    const best = perHost[0];
    hotHosts[metric] = { host: best.host, value: best.value };

    const row: BottleneckRow = {
      metric,
      label,
      ok: 0,
      warn: 0,
      danger: 0,
      total: perHost.length,
      top: [],
      topHidden: 0,
    };
    perHost.forEach((host) => {
      const level = metricLevel(metric, host.value);
      row[level] += 1;
      if (level !== 'ok') flagged.add(host.agentId);
    });

    if (options.singleHost) {
      // 单主机模式直接展示该主机峰值，正常档也要能读到具体数值。
      row.top = [best];
    } else {
      const flaggedHosts = perHost.filter((host) => metricLevel(metric, host.value) !== 'ok');
      row.top = flaggedHosts.slice(0, topLimit);
      row.topHidden = Math.max(0, flaggedHosts.length - row.top.length);
    }
    rows.push(row);
  });

  return { hotHosts, rows, flagged: flagged.size, noDataLabels };
}
