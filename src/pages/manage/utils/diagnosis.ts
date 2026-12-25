// 诊断任务展示与校验辅助（issue #11）。
//
// 后端契约来源（与 manage-service internal/app/diagnosis/service.go 同步）：
//   - 状态集：pending / leased / running / succeeded / failed / canceled / unknown
//     （与 internal/repo/db/model/diagnosis.go 一致；终态 = 后端 IsTerminal 口径）；
//   - 创建校验顺序：模板白名单 → 显式审批（approved=true）→ high 风险超管审批，
//     validateDiagnosisCreate 与后端 validateTarget/Create 的拒绝顺序同构，
//     前端先挡一道只为更快反馈，最终以后端判定为准；
//   - 时长：缺省 60s，模板 MaxDurationSec>0 时按模板封顶（后端缺省全局 600s）。
//
// 证据下钻（issue #11 判据 1）：内核事件 artifact_ref 是自由字符串
// （bpfevent 契约允许 "artifact_blk_001" 这类节点侧引用），只有纯数字才对应
// 物料库 id；解析不出来时诚实降级为「引用文本 + 提示」，绝不伪造下载链接。
import type { DiagnosisTemplate } from '@/manage/api';

/** 终态状态（后端 IsTerminal：不再流转，可回看证据/制品）。 */
export const DIAGNOSIS_TERMINAL_STATUSES: readonly string[] = [
  'succeeded',
  'failed',
  'canceled',
  'unknown',
];

export function isTerminalDiagnosisStatus(status: string): boolean {
  return DIAGNOSIS_TERMINAL_STATUSES.includes(status);
}

/** 状态中文文案（与 Task Domain 统一状态集同义）。 */
export const DIAGNOSIS_STATUS_LABEL: Record<string, string> = {
  pending: '待下发',
  leased: '已领取',
  running: '采集中',
  succeeded: '已完成',
  failed: '失败',
  canceled: '已取消',
  unknown: '状态未知',
};

export function diagnosisStatusLabel(status: string): string {
  return DIAGNOSIS_STATUS_LABEL[status] || status;
}

/** 状态 Tag 主题：进行中主色、成功绿、失败红、未知黄、取消灰。
 *
 * 返回值直接喂给 Element Plus 的 el-tag `type`（合法值 primary / success /
 * info / warning / danger）。TDesign 时代的 'default' 在 EP 里是非法值——
 * 标签拿不到样式且每次渲染刷 Vue 警告，已统一为 'info'。 */
export function diagnosisStatusTheme(status: string): 'info' | 'primary' | 'success' | 'danger' | 'warning' {
  if (status === 'succeeded') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'unknown') return 'warning';
  if (status === 'pending' || status === 'leased' || status === 'running') return 'primary';
  return 'info';
}

export const DIAGNOSIS_RISK_LABEL: Record<string, string> = {
  low: '低风险',
  medium: '中风险',
  high: '高风险',
};

export function diagnosisRiskLabel(risk?: string): string {
  return risk ? DIAGNOSIS_RISK_LABEL[risk] || risk : '-';
}

/** 从模板白名单解析条目（模板名大小写不敏感；未命中返回 null）。 */
export function pickDiagnosisTemplate(
  templates: DiagnosisTemplate[],
  name: string,
): DiagnosisTemplate | null {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  return templates.find((item) => String(item.Name).toLowerCase() === key) || null;
}

/**
 * 创建前校验（与后端拒绝顺序同构）：白名单 → 显式审批 → high 风险超管。
 * 返回 null 表示通过；否则返回中文拒绝原因（直接展示给用户）。
 */
export function validateDiagnosisCreate(input: {
  template: string;
  templates: DiagnosisTemplate[];
  approved: boolean;
  isSuperAdmin: boolean;
}): string | null {
  const template = pickDiagnosisTemplate(input.templates, input.template);
  if (!template) return '诊断模板不在白名单内，请重新选择';
  if (!input.approved) return '需要勾选审批确认（approved=true）后才能发起诊断';
  if (template.RiskLevel === 'high' && !input.isSuperAdmin) return '高风险诊断模板需要超级管理员审批';
  return null;
}

// ==================== 高危审批凭证（manage-service#48） ====================

/**
 * 后端稳定拒绝 reason 码 → 中文说明（与 approval.go 的 Reason* 常量一致）。
 * 未知 reason 原样透出英文，不编造文案。
 */
export const DIAGNOSIS_APPROVAL_REJECT_LABEL: Record<string, string> = {
  missing: '高危诊断必须携带一次性审批凭证（布尔位对高危无效）',
  params_mismatch: '审批凭证绑定的执行参数与本次创建不一致（换参数被拒）',
  consumed: '审批凭证已被使用（一次性凭证不可重放）',
  expired: '审批凭证已过期（缺省 10 分钟，请重新发起审批）',
  not_found: '审批凭证不存在',
  target_mismatch: '审批凭证的目标节点/模板与本次创建不符',
  action_mismatch: '审批凭证的动作类型不符',
};

/**
 * 从后端错误文案提取审批拒绝 reason 码。
 * 后端回执形如 "approval rejected: params_mismatch: execution params differ…"
 * （approval.RejectedError.Error() → apperrors.Forbidden → envelope message）。
 * 提取不到返回 null（非审批拒绝的普通错误）。
 */
export function diagnosisApprovalRejectReason(message?: string): string | null {
  const match = /approval rejected:\s*([a-z_]+)/.exec(String(message || ''));
  return match ? match[1] : null;
}

/**
 * 审批拒绝的展示文案：reason 码 + 中文说明 + 后端原文（如实透出，
 * 不吞 detail——用户要能看懂「为什么被拒」，排障要能贴原文）。
 */
export function diagnosisApprovalRejectText(message?: string): string {
  const raw = String(message || '').trim();
  const reason = diagnosisApprovalRejectReason(raw);
  if (!reason) return raw;
  const label = DIAGNOSIS_APPROVAL_REJECT_LABEL[reason];
  return label ? `${label}（${reason}）：${raw}` : raw;
}

/** 时长归一：请求值非法回落模板缺省/60s，并按模板 MaxDurationSec 封顶。 */
export function normalizeDiagnosisDuration(
  template: DiagnosisTemplate | null,
  requested: number,
): number {
  const fallback = template && template.DefaultDurationSec > 0 ? template.DefaultDurationSec : 60;
  let duration = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : fallback;
  const max = template && template.MaxDurationSec > 0 ? template.MaxDurationSec : 600;
  if (duration > max) duration = max;
  return duration;
}

/** 内核事件 artifact_ref 的解析结果。 */
export type ArtifactRefResolution =
  | { kind: 'download'; artifactId: number }
  | { kind: 'ref-only'; ref: string };

/**
 * artifact_ref → 制品下载解析：纯数字视为物料库 id（可走 /artifacts/:id/download），
 * 其余是节点侧引用标识（如 artifact_blk_001），没有直接下载通道——如实返回 ref-only。
 */
export function resolveKernelArtifactRef(ref?: string): ArtifactRefResolution | null {
  const raw = String(ref || '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return { kind: 'download', artifactId: Number(raw) };
  return { kind: 'ref-only', ref: raw };
}

/** payload_json 结构化行（证据对象下钻视图）。 */
export interface StructuredPayloadRow {
  key: string;
  value: string;
}

/** 载荷字段展示值：字符串原样，null/缺省显示 -，其余 JSON 序列化。 */
function payloadDisplayValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '-';
  return JSON.stringify(value);
}

/**
 * payload_json → 顶层键值对：对象逐字段展示（嵌套值 JSON.stringify），
 * 非对象或解析失败返回 null（调用方回退原始 JSON 文本，不吞数据）。
 */
export function structuredPayloadRows(payload?: string): StructuredPayloadRow[] | null {
  const raw = String(payload || '').trim();
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return Object.entries(parsed as Record<string, unknown>).map(([key, value]) => ({
    key,
    value: payloadDisplayValue(value),
  }));
}

/** 诊断任务 evidence（后端自由 JSON 字符串）→ 可渲染文本；解析失败按原文返回。 */
export function diagnosisEvidenceText(evidence?: string): string {
  const raw = String(evidence || '').trim();
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
