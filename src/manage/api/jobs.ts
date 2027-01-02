// ==================== 作业中心（Job Center） ====================
//
// 对接 manage-service internal/transport/http/parity/jobs.go：
//   - 脚本库 / 版本 / 渲染预演
//   - Playbook（线性步骤）
//   - 目标选择器预览
//   - 执行（含 L2+ 一次性审批凭证）/ 取消 / 对账
//   - 危险规则
import { del, get, post } from './client';

export interface JobScript {
  id: number;
  project_id: number;
  name: string;
  description: string;
  interpreter: string;
  risk_level: string;
  status: string;
  current_version: number;
  created_by: number;
  created_name: string;
  created_at: string;
  updated_at: string;
}

export interface JobScriptVersion {
  interpreter: string;
  risk_level: string;
  id: number;
  script_id: number;
  version: number;
  content: string;
  content_hash: string;
  default_timeout_sec: number;
  published_at: string;
}

export interface JobScriptView extends JobScript {
  versions?: JobScriptVersion[];
  params?: Array<Record<string, unknown>>;
}

export interface JobPlaybook {
  id: number;
  project_id: number;
  name: string;
  description: string;
  risk_level: string;
  status: string;
  current_version: number;
  created_at: string;
  updated_at: string;
}

export interface JobPolicy {
  batch_size: number;
  concurrency: number;
  max_failures: number;
  failure_percent: number;
}
export interface JobHost {
  agent_id: number;
  resource_id: string;
  hostname: string;
  ip: string;
  os_family: string;
  arch: string;
  online: boolean;
  status: string;
  cluster_id: number;
}
export interface PreviewAction {
  name: string;
  step_type: string;
  timeout_sec: number;
  continue_on_error: boolean;
  script_id?: number;
  script_version?: number;
  interpreter?: string;
  artifact_id?: number;
  target_path?: string;
  sha256: string;
}
export interface JobPreview {
  actions?: PreviewAction[];
  version: number;
  hash: string;
  steps: number;
  targets: JobHost[];
  policy: JobPolicy;
  risk: {
    level: string;
    declared_level: string;
    requires_approval: boolean;
    blocked: boolean;
    matches?: { rule: string; level: string; action: string }[];
  };
}
export interface JobTemplateStep {
  id: number;
  name: string;
  step_type: string;
  script_id: number;
  script_version: number;
  artifact_id: number;
  target_path: string;
  timeout_sec: number;
  continue_on_error: boolean;
}
export interface JobTemplate extends JobPlaybook {
  steps: JobTemplateStep[];
  step_params?: Record<number, Record<string, unknown>>;
}
export interface JobSchedule {
  notify?: boolean;
  alert_status?: string;
  alert_next_attempt?: string;
  id: number;
  name: string;
  playbook_id: number;
  playbook_version: number;
  target_selector_id: number;
  cron: string;
  timezone: string;
  enabled: boolean;
  last_result: string;
  next_run_at?: string;
  window_start: string;
  window_end: string;
  concurrency_policy: string;
}
export interface JobSelector {
  id: number;
  name: string;
  last_resolved_count: number;
}
export interface JobExecution {
  policy: JobPolicy;
  binding_hash: string;
  reviewer_id?: number;
  retry_of?: number;
  retried_by?: number;
  cancel_requested?: boolean;
  id: number;
  project_id: number;
  job_type: string;
  ref_id: number;
  ref_version: number;
  trigger_source: string;
  operator_id: number;
  operator_name: string;
  risk_level: string;
  status: string;
  target_total: number;
  target_success: number;
  target_failed: number;
  target_unknown: number;
  target_canceled: number;
  current_step: number;
  message: string;
  started_at?: string;
  finished_at?: string;
  created_at: string;
}

export interface JobExecutionTarget {
  wave: number;
  id: number;
  execution_id: number;
  agent_id: number;
  resource_id: string;
  hostname: string;
  ip: string;
  task_id: number;
  ops_target_id: number;
  state: string;
  exit_code: number;
  message: string;
  result?: Record<string, unknown>;
  started_at?: string;
  finished_at?: string;
}

export interface JobExecutionView extends JobExecution {
  targets: JobExecutionTarget[];
  steps?: Array<Record<string, unknown>>;
}

export interface JobDangerRule {
  id?: number;
  name: string;
  kind: string;
  pattern: string;
  level: string;
  action: string;
  enabled: boolean;
  builtin: boolean;
}

export interface JobCredential {
  token: string;
  action: string;
  params_hash: string;
  expires_at: string;
}

export interface JobExecutionInput {
  job_type?: 'script' | 'playbook';
  retry_of?: number;
  policy?: JobPolicy;
  expected_hash?: string;
  idempotency_key?: string;
  script_id?: number;
  playbook_id?: number;
  version?: number;
  params?: Record<string, unknown>;
  selector?: Record<string, unknown>;
  approval_token?: string;
}

export const jobApi = {
  scripts: (projectId: number, params: { keyword?: string; page?: number; page_size?: number } = {}) =>
    get<{ list: JobScript[]; total: number }>(`/api/v1/projects/${projectId}/job-scripts`, params),
  createScript: (projectId: number, data: Record<string, unknown>) =>
    post<{ script: JobScriptView }>(`/api/v1/projects/${projectId}/job-scripts`, data),
  getScript: (projectId: number, scriptId: number) =>
    get<{ script: JobScriptView }>(`/api/v1/projects/${projectId}/job-scripts/${scriptId}`),
  publishScriptVersion: (projectId: number, scriptId: number, data: Record<string, unknown>) =>
    post<{ script: JobScriptView }>(`/api/v1/projects/${projectId}/job-scripts/${scriptId}/versions`, data),
  renderScript: (projectId: number, scriptId: number, data: { version?: number; params?: Record<string, unknown> }) =>
    post<{ render: Record<string, unknown> }>(`/api/v1/projects/${projectId}/job-scripts/${scriptId}/render`, data),
  playbooks: (projectId: number, params: { keyword?: string; page?: number; page_size?: number } = {}) =>
    get<{ list: JobPlaybook[]; total: number }>(`/api/v1/projects/${projectId}/job-playbooks`, params),
  createPlaybook: (projectId: number, data: Record<string, unknown>) =>
    post<{ playbook: Record<string, unknown> }>(`/api/v1/projects/${projectId}/job-playbooks`, data),
  getPlaybook: (p: number, id: number) => get<{ playbook: JobTemplate }>(`/api/v1/projects/${p}/job-playbooks/${id}`),
  publishPlaybook: (p: number, id: number, data: Record<string, unknown>) =>
    post<{ playbook: JobTemplate }>(`/api/v1/projects/${p}/job-playbooks/${id}/versions`, data),
  validatePlaybook: (p: number, id: number, data: Record<string, unknown>) =>
    post<{ valid: boolean; risk_level: string }>(`/api/v1/projects/${p}/job-playbooks/${id}/validate`, data),
  selectors: (p: number) => get<{ list: JobSelector[] }>(`/api/v1/projects/${p}/job-selectors`),
  createSelector: (p: number, data: Record<string, unknown>) =>
    post<{ selector: JobSelector }>(`/api/v1/projects/${p}/job-selectors`, data),
  deleteSelector: (p: number, id: number) => del(`/api/v1/projects/${p}/job-selectors/${id}`),
  schedules: (p: number) => get<{ list: JobSchedule[] }>(`/api/v1/projects/${p}/job-schedules`),
  createSchedule: (p: number, data: Record<string, unknown>) =>
    post<{ schedule: JobSchedule }>(`/api/v1/projects/${p}/job-schedules`, data),
  toggleSchedule: (p: number, id: number, enabled: boolean) =>
    post(`/api/v1/projects/${p}/job-schedules/${id}/${enabled ? 'resume' : 'pause'}`, {}),
  deleteSchedule: (p: number, id: number) => del(`/api/v1/projects/${p}/job-schedules/${id}`),
  previewTargets: (projectId: number, selector: Record<string, unknown>) =>
    post<{ preview: { total: number; online: number; offline: number; targets: JobHost[] } }>(
      `/api/v1/projects/${projectId}/job-targets/preview`,
      selector,
    ),
  executions: (
    projectId: number,
    params: { status?: string; job_type?: string; page?: number; page_size?: number } = {},
  ) => get<{ list: JobExecution[]; total: number }>(`/api/v1/projects/${projectId}/job-executions`, params),
  previewExecution: (p: number, data: JobExecutionInput) =>
    post<{ preview: JobPreview }>(`/api/v1/projects/${p}/job-executions/preview`, data),
  retryExecution: (p: number, id: number, data: JobExecutionInput) =>
    post<{ execution: JobExecutionView }>(`/api/v1/projects/${p}/job-executions/${id}/retry`, data),
  createExecution: (projectId: number, data: JobExecutionInput) =>
    post<{ execution: JobExecutionView }>(`/api/v1/projects/${projectId}/job-executions`, data),
  getExecution: (projectId: number, executionId: number) =>
    get<{ execution: JobExecutionView }>(`/api/v1/projects/${projectId}/job-executions/${executionId}`),
  cancelExecution: (projectId: number, executionId: number) =>
    post<{ execution: JobExecutionView }>(`/api/v1/projects/${projectId}/job-executions/${executionId}/cancel`, {}),
  reconcileExecution: (projectId: number, executionId: number) =>
    post<{ execution: JobExecutionView }>(`/api/v1/projects/${projectId}/job-executions/${executionId}/reconcile`, {}),
  grantApproval: (projectId: number, data: JobExecutionInput) =>
    post<{ credential: JobCredential }>(`/api/v1/projects/${projectId}/job-executions/approvals`, data),
  dangerRules: (projectId: number) => get<{ list: JobDangerRule[] }>(`/api/v1/projects/${projectId}/job-danger-rules`),
  createDangerRule: (projectId: number, data: Record<string, unknown>) =>
    post<{ rule: JobDangerRule }>(`/api/v1/projects/${projectId}/job-danger-rules`, data),
  deleteDangerRule: (projectId: number, ruleId: number) =>
    del<{ deleted: boolean }>(`/api/v1/projects/${projectId}/job-danger-rules/${ruleId}`),
};
