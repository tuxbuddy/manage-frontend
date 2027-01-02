// ==================== 补丁管理（Patch Center） ====================
//
// 对接 manage-service internal/transport/http/parity/patch.go：
//   - 补丁目录（从漏洞发现同步 / 手工登记）
//   - 补丁基线与评估
//   - 治理计划（审批 → 执行 → 对账）
import { del, get, post, downloadFile } from './client';

export interface PatchCatalogEntry {
  id: number;
  project_id: number;
  advisory_id: string;
  title: string;
  kind: string;
  severity: string;
  package_name: string;
  fixed_version: string;
  arch: string;
  distro: string;
  reboot_required: boolean;
  source: string;
  created_at: string;
}

export interface PatchSchedule {
  id: number;
  baseline_id: number;
  cron: string;
  timezone: string;
  enabled: boolean;
  notify: boolean;
  last_result: string;
  next_run_at?: string;
}
export interface PatchFinding {
  finding_id: number;
  agent_id: number;
  resource_id: string;
  hostname: string;
  advisory_id: string;
  cve?: string;
  package: string;
  severity: string;
  installed_version?: string;
  fixed_version: string;
  repo_available: boolean;
  repo_id?: number;
  last_assessment?: string;
  evidence_id?: string;
  evidence_quality?: string;
  priority: number;
}
export interface Suggestion {
  diagnosis_task_id: number;
  agent_id: number;
  resource_id: string;
  items: PatchFinding[];
  suggested_plan: {
    name: string;
    diagnosis_task_id?: number;
    alert_id?: number;
    agent_ids?: number[];
    evidence_refs?: string[];
  };
  note?: string;
}
export interface RiskSummary {
  open_total: number;
  severity_counts: Record<string, number>;
  fixable_total: number;
  owners: { owner: string; source: string; agents: number; critical: number; open: number; fixable: number }[];
}
export interface PatchItem {
  id: number;
  package_name: string;
  installed_version: string;
  required_version: string;
  satisfied: boolean;
  status: string;
  reason: string;
  advisory_id: string;
}
export interface PatchPolicy {
  batch_size: number;
  max_failures: number;
  window_start: string;
  window_end: string;
}
export interface PatchBaseline {
  selector?: { agent_ids?: number[]; all?: boolean; cluster_ids?: number[] };
  rules?: { min_severity: string; include_cves?: string[]; exclude_packages?: string[] };
  id: number;
  project_id: number;
  name: string;
  description: string;
  created_name: string;
  created_at: string;
  updated_at: string;
}

export interface PatchAssessmentRun {
  plan_id?: number;
  id: number;
  project_id: number;
  baseline_id: number;
  trigger: string;
  status: string;
  agents_total: number;
  agents_scanned: number;
  agents_failed: number;
  agents_noncompliant: number;
  evidence_id: string;
  message: string;
  started_at: string;
  finished_at?: string;
}

export interface PatchAssessment {
  evidence_reason?: string;
  evidence_quality?: string;
  resource_id?: string;
  pending_reboot_count?: number;
  id: number;
  run_id: number;
  agent_id: number;
  hostname: string;
  compliance_status: string;
  missing_count: number;
  critical_count: number;
  evidence_id: string;
  evaluated_at: string;
}

export interface PatchPlan {
  retry_of?: number;
  case_id?: string;
  case_attempts?: number;
  case_next_attempt?: string;
  verification_run_id?: number;
  reviewer_id?: number;
  operator_id?: number;
  reboot_reviewer_id?: number;
  reboot_operator_id?: number;
  cancel_requested?: boolean;
  revision?: number;
  id: number;
  project_id: number;
  name: string;
  baseline_id: number;
  status: string;
  target_hash: string;
  patches_hash: string;
  message: string;
  created_name: string;
  created_at: string;
  started_at?: string;
  finished_at?: string;
  targets?: PatchPlanTarget[];
  policy?: PatchPolicy;
  risk?: Record<string, unknown>;
  origin?: string;
  evidence_refs?: string[];
  verify_pending?: boolean;
}

export interface PatchPlanTarget {
  failed_receipt_at?: string;
  capabilities?: { 'patch.assess': boolean; 'patch.apply': boolean; reboot: boolean; 'file.distribute': boolean };
  family: string;
  arch: string;
  wave: number;
  needs_reboot: boolean;
  verification_id?: string;
  verified_at?: string;
  packages?: {
    package: string;
    installed_version?: string;
    fixed_version: string;
    severity: string;
    reboot_required?: boolean;
    finding_ids?: number[];
    cve?: string;
  }[];
  proof?: {
    before?: Record<string, string>;
    after?: Record<string, string>;
    inventory?: Record<string, string>;
    boot_changed?: boolean;
    observed_at?: string;
  };
  id: number;
  plan_id: number;
  agent_id: number;
  hostname: string;
  stage: string;
  resource_id?: string;
  ops_task_id: number;
  reboot_status: string;
  reboot_ops_task_id: number;
  rebooted_at?: string;
  message: string;
  started_at?: string;
  finished_at?: string;
}

export interface PatchCredential {
  token: string;
  action: string;
  params_hash: string;
  expires_at: string;
}

export const patchApi = {
  catalog: (
    projectId: number,
    params: { severity?: string; keyword?: string; page?: number; page_size?: number } = {},
  ) => get<{ list: PatchCatalogEntry[]; total: number }>(`/api/v1/projects/${projectId}/patch-catalog`, params),
  syncCatalog: (projectId: number) => post<{ synced: number }>(`/api/v1/projects/${projectId}/patch-catalog/sync`, {}),
  createCatalogEntry: (projectId: number, data: Record<string, unknown>) =>
    post<{ patch: PatchCatalogEntry }>(`/api/v1/projects/${projectId}/patch-catalog`, data),
  baselines: (projectId: number) => get<{ list: PatchBaseline[] }>(`/api/v1/projects/${projectId}/patch-baselines`),
  createBaseline: (projectId: number, data: Record<string, unknown>) =>
    post<{ baseline: PatchBaseline }>(`/api/v1/projects/${projectId}/patch-baselines`, data),
  deleteBaseline: (projectId: number, baselineId: number) =>
    del<{ deleted: boolean }>(`/api/v1/projects/${projectId}/patch-baselines/${baselineId}`),
  assess: (projectId: number, baselineId: number) =>
    post<{ run: PatchAssessmentRun }>(`/api/v1/projects/${projectId}/patch-baselines/${baselineId}/assess`, {}),
  runs: (projectId: number, params: { baseline_id?: number; limit?: number } = {}) =>
    get<{ list: PatchAssessmentRun[] }>(`/api/v1/projects/${projectId}/patch-assessments`, params),
  runDetail: (projectId: number, runId: number) =>
    get<{ detail: { run: PatchAssessmentRun; assessments: PatchAssessment[] } }>(
      `/api/v1/projects/${projectId}/patch-assessments/${runId}`,
    ),
  plans: (projectId: number, params: { status?: string; page?: number; page_size?: number } = {}) =>
    get<{ list: PatchPlan[]; total: number }>(`/api/v1/projects/${projectId}/patch-plans`, params),
  createPlan: (projectId: number, data: Record<string, unknown>) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans`, data),
  getPlan: (projectId: number, planId: number) =>
    get<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans/${planId}`),
  grantApproval: (projectId: number, planId: number) =>
    post<{ credential: PatchCredential }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/approval`, {}),
  executePlan: (projectId: number, planId: number, approvalToken: string) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/execute`, {
      approval_token: approvalToken,
    }),
  retryPlan: (projectId: number, planId: number, key: string) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/retry`, { idempotency_key: key }),
  cancelPlan: (projectId: number, planId: number) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/cancel`, {}),
  reconcilePlan: (projectId: number, planId: number) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/reconcile`, {}),
  grantRebootApproval: (projectId: number, planId: number) =>
    post<{ credential: PatchCredential }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/reboot-approval`, {}),
  requestReboot: (projectId: number, planId: number, approvalToken: string) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/patch-plans/${planId}/reboot`, {
      approval_token: approvalToken,
    }),
  schedules: (p: number) => get<{ list: PatchSchedule[] }>(`/api/v1/projects/${p}/patch-schedules`),
  schedule: (p: number, data: Record<string, unknown>) =>
    post<{ schedule: PatchSchedule }>(`/api/v1/projects/${p}/patch-schedules`, data),
  deleteSchedule: (p: number, id: number) => del(`/api/v1/projects/${p}/patch-schedules/${id}`),
  assessmentItems: (p: number, run: number, id: number) =>
    get<{ list: PatchItem[] }>(`/api/v1/projects/${p}/patch-assessments/${run}/assessments/${id}/items`),
  exportRun: (p: number, run: number) =>
    downloadFile(`/api/v1/projects/${p}/patch-assessments/${run}/export`, `patch-${p}-${run}.csv`),
  risks: (projectId: number) => get<{ summary: RiskSummary }>(`/api/v1/projects/${projectId}/patch-risks`),
};

export const remediationApi = {
  suggestions: (p: number, params: { diagnosis_task_id?: number; alert_id?: number }) =>
    get<{ suggestion: Suggestion }>(`/api/v1/projects/${p}/remediation/suggestions`, params),
  backlog: (projectId: number) =>
    get<{ backlog: { total: number; by_severity: Record<string, number>; items: PatchFinding[] } }>(
      `/api/v1/projects/${projectId}/remediation/backlog`,
    ),
  createPlan: (projectId: number, data: Record<string, unknown>) =>
    post<{ plan: PatchPlan }>(`/api/v1/projects/${projectId}/remediation/plans`, data),
};

export const evidenceApi = {
  list: (projectId: number, params: { resource_id?: string; kind?: string; source?: string; limit?: number } = {}) =>
    get<{ total: number; list: Array<Record<string, unknown>> }>(`/api/v1/projects/${projectId}/evidence`, params),
  get: (projectId: number, evidenceId: string) =>
    get<{ evidence: Record<string, unknown> }>(
      `/api/v1/projects/${projectId}/evidence/${encodeURIComponent(evidenceId)}`,
    ),
};
