// ==================== 处理效果验证（verification-tasks） ====================
//
// 对接 manage-service internal/transport/http/parity/verification.go：
//   POST   /api/v1/projects/:project_id/verification-tasks         创建（显式动作，唯一写入点）
//   GET    /api/v1/verification-tasks/:task_id                     详情（轮询/复访按 ID）
//   POST   /api/v1/verification-tasks/:task_id/cancel              取消
//   POST   /api/v1/verification-tasks/:task_id/retry               重试（终态失败类）
//
// 契约与 internal/app/verify 的 View/Evidence/Selector/Threshold/Summary
// 逐字段对齐（manage-frontend#29；窗口语义见 ms#117：verify_at =
// baseline_at + verify_after_sec，判定完成 = verify_at + verify_window_sec，
// 前后窗不复用样本、边界点只归属一个窗口）。
import { get, post } from './client';
import type { PageData } from './types';

/** 指标选择器：metric 面支持 avg/max/min/p50/p95/p99，bpf 面仅分位数。 */
export interface VerifySelector {
  target_label?: string;
  target_value?: string;
  source: 'metric' | 'bpf';
  name: string;
  agg: string;
}

/** 单指标阈值：修复后相对修复前的改善要求（min_pct ∈ (0, 100]）。 */
export interface VerifyThreshold {
  selector: string;
  direction: 'decrease' | 'increase';
  min_pct: number;
}

/** 窗口实际采样范围（半开 [from, to)，ms#117 证据字段）。 */
export interface VerifyWindow {
  from: string;
  to: string;
}

/** 窗口聚合摘要（count 是「样本量」展示口径）。 */
export interface VerifySummary {
  first_unix?: number;
  last_unix?: number;
  incomplete?: boolean;
  count: number;
  avg: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
  p99: number;
}

/** 单指标前后对比与判定：pass / fail / inconclusive（缺数据或 before=0）。 */
export interface VerifyMetricEvidence {
  target_label?: string;
  target_value?: string;
  selector: string;
  before: VerifySummary;
  after: VerifySummary;
  /** 负基线使用绝对值作分母，旧记录可能缺失。 */
  delta_basis?: string;
  delta_pct: number;
  threshold: number;
  direction: string;
  verdict: 'pass' | 'fail' | 'inconclusive';
  reason?: string;
}

/** 结构化验证证据（总判定引用 evidence_id，100% 可追溯）。 */
export interface VerifyEvidence {
  evidence_id: string;
  generated_at: string;
  verdict: 'succeeded' | 'failed' | 'inconclusive';
  baseline_window: VerifyWindow;
  verify_window: VerifyWindow;
  metrics: VerifyMetricEvidence[];
}

/** 验证任务视图（GET /verification-tasks/:id 的 task 字段，对齐 verify.View）。 */
export interface VerificationTask {
  /** 完整选择器键对应的采集端分位数。旧服务不返回。 */
  reported_quantiles?: Record<string, string>;
  archived?: boolean;
  action?: string;
  operator_id?: number;
  canceled_by_name?: string;
  canceled_by_id?: number;
  attempt_started_at?: string;
  baseline?: Record<string, VerifySummary>;
  id: number;
  project_id: number;
  agent_id: number;
  resource_id: string;
  case_ref?: string;
  diagnosis_task_id?: number;
  /** pending → succeeded / failed / inconclusive / canceled（含失败重试中）。 */
  status: string;
  baseline_window_sec: number;
  verify_window_sec: number;
  verify_after_sec: number;
  selectors: VerifySelector[];
  thresholds: VerifyThreshold[];
  /** 基线采样完成时刻；出现即提示「基线已采集」。 */
  baseline_at?: string;
  /** 验证窗起点锚 = 基线时刻 + verify_after_sec。 */
  verify_at?: string;
  evidence_id?: string;
  evidence?: VerifyEvidence;
  /** 非空时核对历史证据，不直接采信原判定。 */
  review_reason?: string;
  message?: string;
  attempt_id: number;
  operator_name: string;
  created_at: string;
  updated_at: string;
  finished_at?: string;
}

export interface VerifySampleDifference {
  saved: VerifySummary;
  current: VerifySummary;
  changed: boolean;
  fields: (keyof VerifySummary)[];
}

export interface VerifySampleComparison {
  project_id: number;
  task_id: number;
  attempt_id: number;
  evidence_id: string;
  archived: boolean;
  checked_at: string;
  changed: boolean;
  baseline_window: VerifyWindow;
  verify_window: VerifyWindow;
  metrics: {
    selector: string;
    before: VerifySampleDifference;
    after: VerifySampleDifference;
  }[];
}

export interface CreateVerificationInput {
  action?: string;
  agent_id: number;
  case_ref?: string;
  diagnosis_task_id?: number;
  baseline_window_sec: number;
  verify_window_sec: number;
  verify_after_sec: number;
  selectors: VerifySelector[];
  thresholds: VerifyThreshold[];
}

/** 终态集合（轮询停止条件；与服务端 isVerifyTerminal 同口径）。 */
export const VERIFY_TERMINAL_STATUSES = new Set([
  'succeeded',
  'failed',
  'inconclusive',
  'canceled',
]);

export const verifyApi = {
  create: (projectId: number, input: CreateVerificationInput) =>
    post<{ task: VerificationTask }>(`/api/v1/projects/${projectId}/verification-tasks`, input),
  get: (taskId: number) => get<{ task: VerificationTask }>(`/api/v1/verification-tasks/${taskId}`),
  compareSamples: (project: number, task: number, attempt: number, evidence: string, signal: AbortSignal) =>
    get<{ comparison: VerifySampleComparison }>(
      `/api/v1/projects/${project}/verification-tasks/${task}/sample-comparison`,
      { attempt_id: attempt, evidence_id: evidence }, signal,
    ),
  history: (alert: number, page: number) =>
    get<PageData<VerificationTask>>(`/api/v1/alerts/${alert}/verifications`, { page, page_size: 10 }),
  cancel: (taskId: number, attempt?: number, message?: string) =>
    post<{ task: VerificationTask }>(`/api/v1/verification-tasks/${taskId}/cancel`, { attempt_id: attempt, message }),
  retry: (taskId: number, attempt?: number, action?: string) =>
    post<{ task: VerificationTask }>(`/api/v1/verification-tasks/${taskId}/retry`, { attempt_id: attempt, action }),
};
