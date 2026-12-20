// ==================== 安全基线（主机安全防护一期） ====================
//
// 对接 manage-service internal/transport/http/parity/baseline.go（TuxBuddy#35
// 一期，manage-service#116）：
//   - 发现：GET /projects/:project_id/baselines（severity/engine/status/
//     agent_id/keyword 过滤，分页）、GET .../baselines/summary
//   - 扫描：POST .../baselines/scan（baseline.scan_enabled 门控）、
//     GET .../baselines/scans（历史）
//   - 节点维度：GET /agents/:agent_id/baselines
//
// 发现由 baseline-scanner 插件（manage-agent#126）经 data_type=45 上报：
// 双引擎 oscap+SSG 优先 / Lynis 兜底，控制面按 (agent, baseline_id, engine)
// 批次对账。
import { get, post } from './client';

/** BaselineFinding：单条不合规基线项（与 model.BaselineFinding 对齐）。 */
export interface BaselineFinding {
  id: number;
  project_id: number;
  agent_id: number;
  /** 规则稳定标识（oscap 规则 id / lynis 测试编号如 AUTH-9283）。 */
  baseline_id: string;
  title: string;
  /** HIGH / MEDIUM / LOW / UNKNOWN（基线扫描不产生 CRITICAL）。 */
  severity: string;
  /** oscap / lynis。 */
  engine: string;
  remediation: string;
  category: string;
  source: string;
  /** open / resolved。 */
  status: string;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at?: string;
}

/** BaselineScanRun：一次扫描的执行记录（与 model.BaselineScanRun 对齐）。 */
export interface BaselineScanRun {
  id: number;
  project_id: number;
  /** manual / schedule。 */
  trigger: string;
  /** running / success / partial / failed。 */
  status: string;
  /** 触发的 ops plugin_action 任务（0 = 无）。 */
  ops_task_id: number;
  agents_total: number;
  agents_scanned: number;
  agents_failed: number;
  message: string;
  started_at: string;
  finished_at: string;
}

/** BaselineSummary：项目基线概览（统计卡 + 扫描横幅）。 */
export interface BaselineSummary {
  severity_counts: Record<string, number>;
  /** 引擎维度 open 计数（oscap / lynis）。 */
  engine_counts: Record<string, number>;
  open_total: number;
  scan_enabled: boolean;
  last_run?: BaselineScanRun;
}

export const baselineApi = {
  findings: (
    projectId: number,
    params: {
      severity?: string;
      status?: string;
      engine?: string;
      agent_id?: number;
      keyword?: string;
      page?: number;
      page_size?: number;
    } = {},
  ) => get<{ list: BaselineFinding[]; total: number }>(`/api/v1/projects/${projectId}/baselines`, params),
  summary: (projectId: number) =>
    get<BaselineSummary>(`/api/v1/projects/${projectId}/baselines/summary`),
  scans: (projectId: number, limit = 20) =>
    get<{ list: BaselineScanRun[] }>(`/api/v1/projects/${projectId}/baselines/scans`, { limit }),
  triggerScan: (projectId: number) =>
    post<{ run: BaselineScanRun }>(`/api/v1/projects/${projectId}/baselines/scan`, {}),
  agentFindings: (agentId: number, onlyOpen = true) =>
    get<{ list: BaselineFinding[] }>(`/api/v1/agents/${agentId}/baselines`, onlyOpen ? { status: 'open' } : {}),
};
