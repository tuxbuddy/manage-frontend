import type { PatchBaseline, PatchFinding, Suggestion, PatchPolicy } from '@/manage/api/patch';

export const severity: Record<string, string> = { CRITICAL: '严重', HIGH: '高危', MEDIUM: '中危', LOW: '低危' };
export const levels = Object.keys(severity);
export function positiveId(raw: unknown) {
  if (typeof raw !== 'number' && typeof raw !== 'string') return 0;
  if (typeof raw === 'string' && !/^[0-9]+$/.test(raw.trim())) return 0;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}
export type DraftInput = { baseline?: PatchBaseline; findings?: PatchFinding[]; source?: Suggestion };
export function selectedPayload(initial: DraftInput, name: string, policy: PatchPolicy, key: string) {
  const items = initial.findings || [];
  if (!items.length || items.some((t) => !t.finding_id || !t.agent_id || !levels.includes(t.severity.toUpperCase())))
    throw new Error('需要选择具有明确风险等级的漏洞');
  const ids = [...new Set(items.map((t) => t.agent_id))];
  if (items.length > 1000 || ids.length > 500) throw new Error('每份计划最多选择 500 台主机和 1000 条漏洞');
  if (new Set(items.map((t) => t.finding_id)).size !== items.length) throw new Error('同一漏洞不能重复选择');
  const { source } = initial;
  if (
    source &&
    (ids.length !== 1 ||
      source.agent_id !== ids[0] ||
      items.some(
        (t) =>
          t.resource_id !== source.resource_id ||
          !source.items.some((i) => i.finding_id === t.finding_id && i.agent_id === t.agent_id),
      ))
  )
    throw new Error('选择的漏洞与诊断范围不符');
  const refs = new Set([
    ...(source?.suggested_plan.evidence_refs || []),
    ...items.flatMap((t) => (t.evidence_id && t.evidence_quality === 'valid' ? [t.evidence_id] : [])),
  ]);
  if (refs.size > 50) throw new Error('关联证据超过 50 条，请分批处理');
  return {
    name,
    policy,
    idempotency_key: key,
    diagnosis_task_id: source?.diagnosis_task_id,
    alert_id: source?.suggested_plan.alert_id,
    evidence_refs: [...refs],
    agent_ids: ids,
    finding_ids: items.map((t) => t.finding_id),
    min_severity: levels[Math.max(...items.map((t) => levels.indexOf(t.severity.toUpperCase())))],
  };
}
