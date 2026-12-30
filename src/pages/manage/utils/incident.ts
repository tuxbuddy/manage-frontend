import type { IncidentDetail, Plot, PlotPoint } from '@/manage/api/incident';
import type { AlertInstance } from '@/manage/api/alerts';
import type { VerificationTask } from '@/manage/api/verify';

export function readAccessDenied(error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  return status === 401 || status === 403;
}

export function positiveId(v: unknown): number {
  if (typeof v !== 'string' && typeof v !== 'number') return 0;
  const n = Number(v);
  return /^[1-9]\d*$/.test(String(v)) && Number.isSafeInteger(n) ? n : 0;
}

// Preserve the server's fired_at / id ordering, including sub-millisecond ties.
// During a rolling upgrade an older replica can still return several alerts
// for the same incident. Never offer the same merge twice.
export function incidentCandidates(detail?: IncidentDetail, alertId?: number): AlertInstance[] {
  if (detail?.incident.status !== 'open') return [];
  const { id, project_id: project } = detail.incident;
  const anchor = alertId ? detail.alerts.find(a => a.id === alertId) : detail.alerts[0];
  if (!anchor?.resource_id || !positiveId(anchor.agent_id) || anchor.incident_id !== id || anchor.project_id !== project) return [];
  const seen = new Set<number>([id]);
  return (detail.candidates ?? []).filter(row => {
    const peer = positiveId(row.incident_id);
    if (!peer || !positiveId(row.id) || seen.has(peer) || row.project_id !== project
      || row.agent_id !== anchor.agent_id || row.resource_id !== anchor.resource_id) return false;
    seen.add(peer);
    return true;
  });
}

export function matchesMergeSource(row: AlertInstance, source: IncidentDetail): boolean {
  const { incident, alerts } = source;
  return incident.status === 'open' && !!positiveId(row.incident_id) && incident.id === row.incident_id
    && incident.project_id === row.project_id && !!positiveId(incident.version)
    && alerts.some(a => a.id === row.id && a.incident_id === incident.id && a.project_id === incident.project_id
      && a.agent_id === row.agent_id && a.resource_id === row.resource_id);
}

export function relatesToAlert(a: AlertInstance, task: VerificationTask) {
  return task.project_id === a.project_id && task.agent_id === a.agent_id
    && task.resource_id === a.resource_id && task.case_ref === `alert:${a.id}`;
}

// Keep holes as real breaks. Replacing a gap with zero would suggest recovery.
export function drawPlot(row: Plot) {
  const values = row.points.filter((p): p is PlotPoint => !!p && Number.isFinite(p.value));
  const min = Math.min(0, ...values.map(p => p.value));
  const max = Math.max(row.unit === '%' ? 100 : 0, ...values.map(p => p.value));
  const dots: Array<{ x: number; y: number; slot: number }> = [];
  const parts: string[] = [];
  row.points.forEach((p, slot) => {
    if (!p || !Number.isFinite(p.value)) return;
    const x = slot * 20 + 10;
    const y = 42 - ((p.value - min) * 38) / (max - min || 1);
    const join = dots.length && dots[dots.length - 1].slot === slot - 1;
    parts.push(`${join ? 'L' : 'M'}${x} ${y}`);
    dots.push({ x, y, slot });
  });
  return { ...row, dots, path: parts.join(' '), min, max };
}

export const dutyVerbs: Record<string, string> = {
  opened: '建立故障', policy: '策略更新', claim: '认领', assign: '指派', transfer: '转组', escalate: '超时转派',
  note: '处置记录', handoff: '交接', close: '结束故障', reopen: '重开故障',
  merged_into: '已并入', merge: '合并', split: '拆分', split_from: '拆分自',
  ack: '确认告警', firing: '触发告警', resolved: '信号恢复', closed: '人工关闭告警',
};
export const dutySource: Record<string, string> = {
  project: '项目默认', ambiguous: '归属不唯一，已回退', ark: 'Ark 归属', external: '外部值班',
  manual: '人工转组', timeout: '超时转派',
};

export function caseQuery(a: AlertInstance) {
  return { project_id: a.project_id, alert_id: a.id, incident_id: a.incident_id || undefined };
}


export const verifyLabels: Record<string, string> = {
  pending: '基线采集中', running: '验证采样中', succeeded: '已改善',
  failed: '未改善', inconclusive: '证据不足', canceled: '已取消',
};
