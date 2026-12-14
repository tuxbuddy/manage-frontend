// ==================== 诊断任务（issue #11；manage-service#9 已交付） ====================
//
// 路径与 manage-service internal/transport/http/parity/diagnosis.go 的注册一一对应：
//   GET  /api/v1/diagnosis-templates                    模板白名单（控制台下拉）
//   POST /api/v1/projects/:project_id/diagnosis-tasks/approvals  签发一次性审批凭证（#48）
//   POST /api/v1/projects/:project_id/diagnosis-tasks   创建（medium/low: approved=true；
//                                                       high: approval_token 取代布尔位）
//   GET  /api/v1/projects/:project_id/diagnosis-tasks   列表（分页/状态/模板/节点过滤）
//   GET  /api/v1/diagnosis-tasks/:task_id               详情（内联 evidence + 制品引用）
//   POST /api/v1/diagnosis-tasks/:task_id/cancel        取消（触发探针卸载闭环）
//
// 契约要点（与 internal/app/diagnosis/service.go 逐字核对）：
//   - 模板条目字段名是 Go 结构体字段（Name/RiskLevel/…，无 json tag），
//     与 ai-service internal/diag/probes/probes.go 的镜像结构一致；
//   - 高危（RiskLevel=high）模板的审批载体是一次性凭证（manage-service#48）：
//     先 POST approvals（body 与创建的目标/参数字段同构）拿 data.approval.token，
//     再创建时回传 approval_token——凭证绑定 params 哈希，换参数/重放/过期在
//     消费处被拒，拒绝以 "approval rejected: <reason>: …" 原文回执；
//   - medium/low 模板保持 approved=true 布尔位路径；high 风险模板仅超管可批；
//     时长缺省 60s、超模板 MaxDurationSec（缺省全局 600s）被后端拒绝；
//   - evidence 是 json.RawMessage 落库的自由 JSON（字符串），artifact 携带
//     download_path（走既有 /api/v1/artifacts/:id/download 权限通道）。
//
// 故障案例导出在 ai-service（#7）：POST /api/v1/diagnosis-tasks/:id/export-case，
// 控制台经 Nginx /ai/ 反代（manage-console.conf location /ai/ → ai-service:18000/），
// JWT 与 manage-service 同密钥，信封为 { code, msg, data }（对齐上游 ai信封）。
import { authFetchOptions } from '../auth';
import { BASE_URL, get, post } from './client';
import type { PageData } from './types';

/** 诊断模板白名单条目（字段名与后端 Go 结构体一致，勿改小写）。 */
export interface DiagnosisTemplate {
  Name: string;
  Description: string;
  /** low | medium | high（high 需要超级管理员审批）。 */
  RiskLevel: string;
  RequiredCapability: string;
  /** 0 = 使用全局缺省时长。 */
  DefaultDurationSec: number;
  /** 0 = 使用全局封顶（后端缺省 600s）。 */
  MaxDurationSec: number;
  /** 该模板典型产出大型制品（火焰图/profile）。 */
  ProducesArtifact: boolean;
}

/** 诊断制品引用（火焰图/profile）：下载走既有 artifact 通道，TTL 内保证可下载。 */
export interface DiagnosisArtifact {
  artifact_id: number;
  sha256: string;
  bytes: number;
  ttl_hours: number;
  /** 控制台下载路径（如 /api/v1/artifacts/12/download），需带鉴权请求。 */
  download_path: string;
}

/** 诊断任务视图（GET /diagnosis-tasks/:id 的 task 字段，对齐后端 diagnosis.View）。 */
export interface DiagnosisTask {
  id: number;
  project_id: number;
  agent_id: number;
  resource_id?: string;
  template: string;
  /** pending | leased | running | succeeded | failed | canceled | unknown。 */
  status: string;
  attempt_id?: number;
  risk_level?: string;
  required_capability?: string;
  duration_sec: number;
  params?: string;
  summary: string;
  message?: string;
  /** 内联结构化证据：后端 json.RawMessage 原样落库，前端自行 JSON.parse。 */
  evidence?: string;
  artifact?: DiagnosisArtifact;
  actual_runtime_ms: number;
  unload_confirmed: boolean;
  operator_name?: string;
  approved_by_name?: string;
  created_at: string;
  started_at?: string;
  finished_at?: string;
}

/** 创建入参（与 parity createDiagnosisTaskReq 对齐）。 */
export interface DiagnosisCreateInput {
  agent_id: number;
  template: string;
  duration_sec: number;
  /** 目标过滤与采样参数（pid/cgroup/container/iface/频率），仅 JSON 对象。 */
  params?: Record<string, unknown>;
  /**
   * 显式审批布尔位（medium/low 路径）：缺失/为 false 时后端拒绝创建并记审计。
   * high 风险模板不看布尔位——改由 approval_token 承载审批（#48）。
   */
  approved?: boolean;
  /**
   * 一次性审批凭证（POST .../diagnosis-tasks/approvals 签发，#48）：
   * 高危模板创建必带；绑定 (目标, params 哈希, 过期)，至多消费一次，
   * 携带时取代 approved 布尔位。
   */
  approval_token?: string;
}

/** 签发入参（与创建的目标/参数字段同构——grant 与 create 校验同一套白名单）。 */
export interface DiagnosisApprovalGrantInput {
  agent_id: number;
  template: string;
  duration_sec: number;
  params?: Record<string, unknown>;
}

/** 签发结果（data.approval；token 原文只在签发响应出现一次，库内仅存哈希）。 */
export interface DiagnosisApprovalGrant {
  token: string;
  action: string;
  params_hash: string;
  expires_at: string;
  agent_id?: number;
  template?: string;
  duration_sec?: number;
  risk_level?: string;
}

/** ai-service 信封（{code,msg,data}），成功 code === 0。 */
async function aiServiceRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}/ai${path}`, {
    ...authFetchOptions({
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    }),
  });
  const text = await response.text();
  let parsed: { code?: number; msg?: string; data?: T } = {};
  try {
    parsed = JSON.parse(text) as { code?: number; msg?: string; data?: T };
  } catch {
    // 非 JSON（反代 404 HTML 等）只回 HTTP 状态，不把整页 HTML 甩给用户。
    throw new Error(response.ok ? text || `HTTP ${response.status}` : `HTTP ${response.status}`);
  }
  if (!response.ok || (parsed.code !== 0 && parsed.code !== undefined)) {
    throw new Error(parsed.msg || `HTTP ${response.status}`);
  }
  return parsed.data as T;
}

export const diagnosisApi = {
  /** 模板白名单（下拉选项唯一来源，前端不自造模板名）。 */
  templates: () => get<{ list: DiagnosisTemplate[] }>('/api/v1/diagnosis-templates'),

  /**
   * 签发一次性审批凭证（POST .../diagnosis-tasks/approvals，manage-service#48）：
   * 高危模板创建的两步流第一步——入参与创建的目标/参数字段同构（同参数才
   * 能通过消费处的 params 哈希校验），成功返回 data.approval.token。
   */
  grantApproval: (projectId: number, data: DiagnosisApprovalGrantInput) =>
    post<{ approval: DiagnosisApprovalGrant }>(
      `/api/v1/projects/${projectId}/diagnosis-tasks/approvals`,
      data,
    ),

  /**
   * 创建诊断任务：medium/low 必须 approved=true（否则后端 400）；
   * high 必须携带 approval_token（否则 403 "approval rejected: missing: …"）。
   */
  create: (projectId: number, data: DiagnosisCreateInput) =>
    post<{ task: DiagnosisTask }>(`/api/v1/projects/${projectId}/diagnosis-tasks`, data),

  /** 任务列表（按节点/状态回看历史诊断）。 */
  list: (
    projectId: number,
    params: { page?: number; page_size?: number; status?: string; template?: string; agent_id?: number } = {},
  ) =>
    get<PageData<DiagnosisTask>>(
      `/api/v1/projects/${projectId}/diagnosis-tasks`,
      params as Record<string, unknown>,
    ),

  /** 任务详情：轮询进度与回看 evidence/artifact 的唯一入口。 */
  get: (taskId: number) => get<{ task: DiagnosisTask }>(`/api/v1/diagnosis-tasks/${taskId}`),

  /** 取消任务（触发节点探针卸载闭环，终态任务后端拒绝）。 */
  cancel: (taskId: number) => post<{ task: DiagnosisTask }>(`/api/v1/diagnosis-tasks/${taskId}/cancel`),

  /**
   * 故障案例导出（ai-service POST /api/v1/diagnosis-tasks/:id/export-case）：
   * 把终态诊断任务沉淀为 incident case；source 省略时服务端按 id 自动推导
   * （纯数字 id → 管控面诊断任务）。ai-service 未部署/未开启时如实抛错，不伪装成功。
   */
  exportCase: (taskId: number, body: { source?: string; project_id?: number } = {}) =>
    aiServiceRequest<{ case: unknown; source: string }>(
      `/api/v1/diagnosis-tasks/${taskId}/export-case`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
};
