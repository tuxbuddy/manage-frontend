/**
 * 告警规则行 → 更新载荷（issue #20）。
 *
 * 服务端 UpdateRule 是全量字段语义（manage-service internal/app/alert/service.go
 * validateRule + 全字段 fields 更新）：载荷没带的字段按零值写回。因此把一行
 * 规则转成可提交载荷时，必须带上全部可编辑字段——启停开关（toggleRule）不
 * 走表单，靠这里保证 template / evidence_kind / diagnosis_duration_sec 不被
 * 一次启停抹掉。
 */
import type { AlertRule, AlertRuleInput } from '@/manage/api';

// Only this endpoint's explicit non-commit response allows a manual retry.
// A timeout or a generic 5xx may follow a successful commit.
export function ruleCreationProblem(error: unknown): 'refused' | 'unknown' | null {
  const { status, bizCode } = (error ?? {}) as { status?: number; bizCode?: number };
  if (status === 503 && bizCode === 1012) return 'refused';
  if (typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 499) return null;
  return 'unknown';
}

/** 规则行 → 全量更新载荷：包含 row 的全部可编辑字段（含三个高级联动字段）。 */
export default function ruleToInput(row: AlertRule): AlertRuleInput {
  const input: AlertRuleInput = {
    name: row.name,
    source: row.source,
    kind: row.kind,
    threshold: row.threshold,
    duration_sec: row.duration_sec,
    cooldown_sec: row.cooldown_sec,
    auto_diagnose: row.auto_diagnose,
    enabled: row.enabled,
  };
  if (row.source === 'metric') {
    if (row.group_by) input.group_by = row.group_by;
    input.severity = row.severity || 'warning';
    input.comparator = row.comparator || 'above';
  } else if (row.source === 'event') {
    input.severity = row.severity || '';
  } else if (row.source === 'histogram') {
    input.quantile = row.quantile || 'p99';
  }
  // 高级字段原样携带（清空必须显式提交空值才有意义）。
  if (row.template) input.template = row.template;
  if (row.evidence_kind) input.evidence_kind = row.evidence_kind;
  if (row.diagnosis_duration_sec) input.diagnosis_duration_sec = row.diagnosis_duration_sec;
  return input;
}
