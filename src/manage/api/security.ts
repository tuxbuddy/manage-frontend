// ==================== 安全（CVE 漏洞发现面） ====================
//
// 对接 manage-service internal/transport/http/parity/vuln.go（TuxBuddy#32
// 分期 1，manage-service#112）：
//   - 发现：GET /projects/:project_id/vulnerabilities（severity/status/
//     agent_id/keyword 过滤，分页）、GET .../vulnerabilities/summary
//   - 扫描：POST .../vulnerabilities/scan（vuln.scan_enabled 门控）、
//     GET .../vulnerabilities/scans（历史）
//   - 节点维度：GET /agents/:agent_id/vulnerabilities
import { get, post } from './client';

/** VulnerabilityFinding：单条漏洞发现（与 model.VulnerabilityFinding 对齐）。 */
export interface VulnFinding {
  id: number;
  project_id: number;
  agent_id: number;
  vulnerability_id: string;
  cve_id: string;
  summary: string;
  /** CRITICAL / HIGH / MEDIUM / LOW / UNKNOWN。 */
  severity: string;
  package_name: string;
  installed_version: string;
  fixed_version: string;
  arch: string;
  ecosystem: string;
  source: string;
  /** open / resolved。 */
  status: string;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at?: string;
}

/** VulnScanRun：一次扫描的执行记录（与 model.VulnScanRun 对齐）。 */
export interface VulnScanRun {
  id: number;
  project_id: number;
  /** manual / schedule。 */
  trigger: string;
  /** running / success / partial / failed。 */
  status: string;
  agents_total: number;
  agents_scanned: number;
  agents_failed: number;
  findings_new: number;
  findings_updated: number;
  findings_resolved: number;
  message: string;
  started_at: string;
  finished_at: string;
}

/** VulnSummary：项目漏洞概览（统计卡 + 扫描横幅）。 */
export interface VulnSummary {
  severity_counts: Record<string, number>;
  open_total: number;
  scan_enabled: boolean;
  remediation_enabled: boolean;
  last_run?: VulnScanRun;
}

/** FixPlanItem：修复计划条目（一个待升级包聚合其全部发现）。 */
export interface VulnFixPlanItem {
  package_name: string;
  installed_version: string;
  fixed_versions: string[];
  cve_ids: string[];
  finding_ids: number[];
}

/** FixPlanView：节点修复计划预览（只读；执行另受 remediation_enabled 门控）。 */
export interface VulnFixPlan {
  agent_id: number;
  package_manager: string;
  items: VulnFixPlanItem[];
  command: string;
  remediation_enabled: boolean;
}

export const securityApi = {
  findings: (
    projectId: number,
    params: {
      severity?: string;
      status?: string;
      agent_id?: number;
      keyword?: string;
      page?: number;
      page_size?: number;
    } = {},
  ) => get<{ list: VulnFinding[]; total: number }>(`/api/v1/projects/${projectId}/vulnerabilities`, params),
  summary: (projectId: number) =>
    get<VulnSummary>(`/api/v1/projects/${projectId}/vulnerabilities/summary`),
  scans: (projectId: number, limit = 20) =>
    get<{ list: VulnScanRun[] }>(`/api/v1/projects/${projectId}/vulnerabilities/scans`, { limit }),
  triggerScan: (projectId: number) =>
    post<{ run: VulnScanRun }>(`/api/v1/projects/${projectId}/vulnerabilities/scan`, {}),
  agentFindings: (agentId: number, onlyOpen = true) =>
    get<{ list: VulnFinding[] }>(`/api/v1/agents/${agentId}/vulnerabilities`, onlyOpen ? { status: 'open' } : {}),
  fixPlan: (agentId: number) =>
    get<VulnFixPlan>(`/api/v1/agents/${agentId}/vulnerabilities/fix-plan`),
  remediate: (agentId: number, findingIds: number[]) =>
    post<{ task: { id: number; action: string }; packages: string[] }>(
      `/api/v1/agents/${agentId}/vulnerabilities/remediate`,
      { finding_ids: findingIds },
    ),
};
