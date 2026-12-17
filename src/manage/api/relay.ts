// ==================== 中继节点（r31） ====================
//
// 通用多跳中继配置面：节点绑定一台 agent，配置层级前缀 node_id、监听地址、
// 上游链路、暴露服务白名单、入口转发与限额/TLS；apply 把配置渲染成 relay
// 插件清单（plugin_action configure）下发到绑定 agent（写回插件清单并重启）。
import { del, get, post, put } from './client';
import type { OpsTask } from './ops';

export interface RelayLink {
  peer_id: string;
  addr: string;
  /** self = 本节点出站连对端（默认，穿 NAT）；peer = 对端连本节点 */
  dial: string;
  /** 同一父 peer_id 多链路时的优先级（0 最高，默认 0；需 ha.enabled=true） */
  priority?: number;
}

export interface RelayExpose {
  name: string;
  addr: string;
  allow_from: string[];
  /** 要求 A↔D 内层 TLS 加密（需节点 e2e.enabled=true） */
  e2e?: boolean;
}

export interface RelayIngress {
  listen: string;
  target: string;
  service: string;
  /** 入口转发使用 A↔D 内层 TLS 加密（需节点 e2e.enabled=true） */
  e2e?: boolean;
}

export interface RelayLimits {
  max_streams: number;
  hop_limit: number;
  open_timeout_ms: number;
  /** 节点级总带宽上限（Mbps，0=不限，manage-agent#105） */
  bandwidth_mbps?: number;
  /** 单代理 stream 空闲超时毫秒（0=关闭，manage-agent#105） */
  idle_timeout_ms?: number;
}

export interface RelayTLS {
  /** manual=本机路径手工配置；control_plane=控制面签发（manage-service#81） */
  cert_source?: 'manual' | 'control_plane' | string;
  ca_file: string;
  cert_file: string;
  key_file: string;
  server_name: string;
  /** 握手强制校验证书身份与 node_id 一致（默认 false 保持仅 CA 校验） */
  verify_identity?: boolean;
  crl_file?: string;
}

export interface RelayHA {
  /** 双上游主备总开关（默认 false；关闭时同一 peer_id 仅允许一条链路） */
  enabled: boolean;
  /** 主链路恢复后是否自动回切（默认 false：仅预热为主备，不自动回切） */
  failback: boolean;
}

export interface RelayTelemetry {
  /** 运行态指标上报开关（默认 false：零 SDK 握手、零序列）。 */
  enabled: boolean;
  /** 上报周期（Go duration 字符串，如 60s；默认 60s）。 */
  push_interval: string;
}

export interface RelayE2ETLS {
  ca_file: string;
  cert_file: string;
  key_file: string;
  server_name: string;
}

export interface RelayE2E {
  /** 端到端内层加密总开关（默认 false：不加载内层证书、零额外握手） */
  enabled: boolean;
  tls: RelayE2ETLS;
}

export interface RelayPluginState {
  reported: boolean;
  status?: string;
  running: boolean;
  enabled: boolean;
  pid?: number;
  last_message?: string;
  collected_at?: string;
}

export interface RelayNode {
  id: number;
  project_id: number;
  agent_id: number;
  agent_hostname?: string;
  agent_ip?: string;
  name: string;
  node_id: string;
  enabled: boolean;
  listen: string;
  links: RelayLink[];
  expose: RelayExpose[];
  ingress: RelayIngress[];
  limits: RelayLimits;
  tls: RelayTLS;
  telemetry: RelayTelemetry;
  e2e: RelayE2E;
  ha: RelayHA;
  last_apply_task_id: number;
  last_applied_at?: string;
  created_at: string;
  updated_at: string;
  plugin: RelayPluginState;
}

export interface RelayNodeInput {
  agent_id: number;
  name: string;
  node_id: string;
  enabled: boolean;
  listen: string;
  links: RelayLink[];
  expose: RelayExpose[];
  ingress: RelayIngress[];
  limits: RelayLimits;
  tls: RelayTLS;
  telemetry: RelayTelemetry;
  e2e: RelayE2E;
  ha: RelayHA;
}

export interface RelayApplyResult {
  task: OpsTask;
  node: RelayNode | null;
}

export interface RelayCertificateStatus {
  issuance_enabled: boolean;
  ca_configured: boolean;
  cert_source: string;
  node_id: string;
  serial?: string;
  fingerprint?: string;
  not_before?: string;
  not_after?: string;
  revoked: boolean;
  revoked_at?: string;
  active: boolean;
  renewal_due: boolean;
  renew_before?: string;
}

export interface RelayCertificateIssueResult {
  certificate: RelayCertificateStatus;
  task: OpsTask;
  node: RelayNode | null;
}

export interface RelayACLRule {
  id: number;
  project_id: number;
  source_prefix: string;
  target_prefix: string;
  services: string[];
  action: 'allow' | 'deny' | string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface RelayACLRuleInput {
  source_prefix: string;
  target_prefix: string;
  services: string[];
  action: string;
  enabled?: boolean;
}

export interface RelayOpenAuditEvent {
  id: number;
  project_id: number;
  agent_id: number;
  node_id: string;
  trace_id: string;
  origin: string;
  target: string;
  service: string;
  result: string;
  duration_ms: number;
  bytes: number;
  observed_at: string;
  created_at: string;
}

export interface RelayIngressTLS {
  ca_file: string;
  cert_file: string;
  key_file: string;
  server_name: string;
  verify_identity?: boolean;
  crl_file?: string;
}

export interface RelayIngressConfig {
  id: number;
  project_id: number;
  enabled: boolean;
  node_id: string;
  listen: string;
  links: RelayLink[];
  tls: RelayIngressTLS;
  created_at: string;
  updated_at: string;
}

export interface RelayIngressInput {
  enabled: boolean;
  node_id: string;
  listen: string;
  links: RelayLink[];
  tls: RelayIngressTLS;
}

export interface RelayOpenAuditQuery {
  node_id?: string;
  result?: string;
  trace_id?: string;
  target?: string;
  service?: string;
  page?: number;
  page_size?: number;
}

export const relayApi = {
  list: (projectId: number) =>
    get<{ list: RelayNode[]; cert_issuance_enabled?: boolean; acl_enabled?: boolean; audit_enabled?: boolean; ingress_enabled?: boolean }>(`/api/v1/projects/${projectId}/relay/nodes`),
  get: (id: number) =>
    get<{ node: RelayNode; cert_issuance_enabled?: boolean }>(`/api/v1/relay/nodes/${id}`),
  create: (projectId: number, input: RelayNodeInput) =>
    post<{ node: RelayNode }>(`/api/v1/projects/${projectId}/relay/nodes`, input),
  update: (id: number, input: RelayNodeInput) =>
    put<{ node: RelayNode }>(`/api/v1/relay/nodes/${id}`, input),
  remove: (id: number) => del<{ ok: boolean }>(`/api/v1/relay/nodes/${id}`),
  apply: (id: number) => post<RelayApplyResult>(`/api/v1/relay/nodes/${id}/apply`),
  yaml: (id: number) => get<{ yaml: string }>(`/api/v1/relay/nodes/${id}/yaml`),
  certificate: (id: number) =>
    get<{ certificate: RelayCertificateStatus }>(`/api/v1/relay/nodes/${id}/certificate`),
  issueCertificate: (id: number) =>
    post<RelayCertificateIssueResult>(`/api/v1/relay/nodes/${id}/certificate/issue`),
  renewCertificate: (id: number) =>
    post<RelayCertificateIssueResult>(`/api/v1/relay/nodes/${id}/certificate/renew`),
  revokeCertificate: (id: number) =>
    post<{ certificate: RelayCertificateStatus }>(`/api/v1/relay/nodes/${id}/certificate/revoke`),
  listACL: (projectId: number) =>
    get<{ list: RelayACLRule[]; acl_enabled?: boolean; audit_enabled?: boolean }>(`/api/v1/projects/${projectId}/relay/acl`),
  createACL: (projectId: number, input: RelayACLRuleInput) =>
    post<{ rule: RelayACLRule }>(`/api/v1/projects/${projectId}/relay/acl`, input),
  updateACL: (id: number, input: RelayACLRuleInput) =>
    put<{ rule: RelayACLRule }>(`/api/v1/relay/acl/${id}`, input),
  removeACL: (id: number) => del<{ ok: boolean }>(`/api/v1/relay/acl/${id}`),
  getIngress: (projectId: number) =>
    get<{ ingress: RelayIngressConfig; ingress_enabled?: boolean }>(`/api/v1/projects/${projectId}/relay/ingress`),
  updateIngress: (projectId: number, input: RelayIngressInput) =>
    put<{ ingress: RelayIngressConfig; ingress_enabled?: boolean }>(`/api/v1/projects/${projectId}/relay/ingress`, input),
  openAudit: (projectId: number, query: RelayOpenAuditQuery = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value) !== '') params.set(key, String(value));
    });
    const qs = params.toString();
    return get<{ list: RelayOpenAuditEvent[]; total: number; page: number; page_size: number; audit_enabled?: boolean }>(
      `/api/v1/projects/${projectId}/relay/audit${qs ? `?${qs}` : ''}`,
    );
  },
};
