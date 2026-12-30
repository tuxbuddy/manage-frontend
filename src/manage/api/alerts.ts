// ==================== 告警中心 ====================
//
// 对接 manage-service internal/transport/http/parity/alerts.go 与 alert_channels.go：
//   - 规则：GET/POST /projects/:project_id/alert-rules、PUT/DELETE /alert-rules/:id
//   - 实例：GET /projects/:project_id/alerts、GET /alerts/:id、POST /alerts/:id/{ack,resolve}
//   - 渠道：GET/POST /alert-channels、PUT/DELETE /alert-channels/:id、POST /alert-channels/:id/test
//   - 模板：GET /alert-rule-presets、GET /alert-template-mappings
import { del, get, post, put } from './client';
import type { PageData } from './types';

export type AlertSource = 'metric' | 'event' | 'histogram';
export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface RuleCoverage {
  enabled: number;
  interval_sec: number;
  recent: number;
  failed: number;
  no_data: number;
  no_agents: number;
  pending: number;
  overdue: number;
}

export interface AlertRule {
  group_by?: string;
  last_evaluated_at?: string;
  last_evaluation?: string;
  id: number;
  project_id: number;
  name: string;
  source: AlertSource;
  kind: string;
  severity?: string;
  quantile?: string;
  comparator?: string;
  evidence_kind?: string;
  threshold: number;
  duration_sec: number;
  auto_diagnose: boolean;
  template?: string;
  diagnosis_duration_sec: number;
  cooldown_sec: number;
  enabled: boolean;
  created_by_id: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface AlertRuleInput {
  group_by?: string;
  name: string;
  source: AlertSource;
  kind: string;
  severity?: string;
  quantile?: string;
  comparator?: string;
  evidence_kind?: string;
  threshold: number;
  duration_sec?: number;
  auto_diagnose?: boolean;
  template?: string;
  diagnosis_duration_sec?: number;
  cooldown_sec?: number;
  enabled?: boolean;
}

export interface AlertInstance {
  incident_id?: number;
  environment?: string;
  id: number;
  rule_id: number;
  rule_name?: string;
  project_id: number;
  agent_id: number;
  resource_id?: string;
  kind: string;
  source: string;
  severity?: string;
  value: number;
  threshold: number;
  state: string;
  diagnosis_task_id?: number;
  target_label?: string;
  target_value?: string;
  evaluation_status?: string;
  last_sample_unix?: number;
  diagnosis_status?: string;
  resolution_reason?: string;
  closed_at?: string;
  closed_by_id?: number;
  closed_by_name?: string;
  close_reason?: string;
  /** 详情接口按项目、节点、资源与告警引用返回最近一条验证任务。 */
  verification_task_id?: number;
  suppressed_reason?: string;
  summary?: string;
  evidence?: string;
  fingerprint?: string;
  notified_at?: string;
  notify_error?: string;
  acked_by_id?: number;
  acked_by_name?: string;
  acked_at?: string;
  fired_at: string;
  resolved_at?: string;
  created_at: string;
  updated_at: string;
}

export interface AlertRulePreset {
  key: string;
  name: string;
  description?: string;
  source: AlertSource;
  kind: string;
  comparator?: string;
  threshold: number;
  duration_sec?: number;
  severity?: string;
}

export type AlertChannelType = 'webhook' | 'email' | 'dingtalk' | 'wecom' | 'feishu';

export interface AlertChannelConfig {
  url?: string;
  webhook_url?: string;
  secret?: string;
  smtp_host?: string;
  smtp_port?: number;
  username?: string;
  password?: string;
  from?: string;
  to?: string[];
  use_tls?: boolean;
  /**
   * email 安全模式三态（manage-service#97）：none（明文）/ starttls（明文
   * 连接后按服务器广告升级，通常 587）/ tls（隐式 TLS，465）。
   * 空 = 服务端按 use_tls 派生（存量渠道行为不变）。
   */
  security_mode?: string;
}

interface ChannelScope {
  project_id?: number;
  group_name?: string;
  environment?: string;
  min_severity?: string;
  status_only?: boolean;
}

export interface AlertChannel extends ChannelScope {
  id: number;
  name: string;
  type: AlertChannelType;
  enabled: boolean;
  config: AlertChannelConfig;
  created_by_id?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface AlertChannelInput extends ChannelScope {
  name: string;
  type: AlertChannelType;
  enabled?: boolean;
  config: AlertChannelConfig;
}

export const alertApi = {
  presets: () => get<{ list: AlertRulePreset[] }>('/api/v1/alert-rule-presets'),
  templateMappings: () => get<{ list: Record<string, string>[] }>('/api/v1/alert-template-mappings'),

  listRules: (projectId: number, params?: { page?: number; page_size?: number }) =>
    get<PageData<AlertRule> & { coverage?: RuleCoverage }>(`/api/v1/projects/${projectId}/alert-rules`, params as Record<string, unknown>),
  createRule: async (projectId: number, body: AlertRuleInput) => {
    // Generic retry advice is unsafe if a gateway lost the commit response.
    const data = await post<{ rule: AlertRule }>(`/api/v1/projects/${projectId}/alert-rules`, body, { manageInlineFailure: true });
    if (data?.rule?.project_id !== projectId || !Number.isSafeInteger(data.rule.id) || data.rule.id <= 0) {
      throw new Error('未能确认告警规则的创建结果');
    }
    return data;
  },
  updateRule: (ruleId: number, body: AlertRuleInput) =>
    put<{ rule: AlertRule }>(`/api/v1/alert-rules/${ruleId}`, body),
  deleteRule: (ruleId: number) => del<{ ok: boolean }>(`/api/v1/alert-rules/${ruleId}`),

  listAlerts: (
    projectId: number,
    params?: { page?: number; page_size?: number; state?: string; agent_id?: number },
  ) => get<PageData<AlertInstance>>(`/api/v1/projects/${projectId}/alerts`, params as Record<string, unknown>),
  getAlert: (alertId: number) => get<{ alert: AlertInstance }>(`/api/v1/alerts/${alertId}`),
  ackAlert: (alertId: number) => post<{ alert: AlertInstance }>(`/api/v1/alerts/${alertId}/ack`),
  resolveAlert: (alertId: number, reason?: string) => post<{ alert: AlertInstance }>(`/api/v1/alerts/${alertId}/resolve`, { reason }),

  listChannels: () => get<{ list: AlertChannel[] }>('/api/v1/alert-channels'),
  createChannel: (body: AlertChannelInput) => post<{ channel: AlertChannel }>('/api/v1/alert-channels', body),
  updateChannel: (channelId: number, body: AlertChannelInput) =>
    put<{ channel: AlertChannel }>(`/api/v1/alert-channels/${channelId}`, body),
  deleteChannel: (channelId: number) => del<{ ok: boolean }>(`/api/v1/alert-channels/${channelId}`),
  testChannel: (channelId: number) =>
    post<{ ok: boolean }>(`/api/v1/alert-channels/${channelId}/test`),
};
