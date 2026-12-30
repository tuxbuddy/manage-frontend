import { del, get, post, put } from './client';
import type { AlertInstance } from './alerts';
import type { PageData } from './types';

export interface Incident {
  id: number;
  project_id: number;
  version: number;
  title: string;
  status: 'open' | 'closed' | 'merged';
  merged_into?: number;
  group_name: string;
  owner_id: number;
  owner_name: string;
  assignment_source: string;
  claim_by?: string;
  escalated_at?: string;
  closed_at?: string;
  created_at: string;
  updated_at: string;
  impact: string;
  next_step: string;
}
export interface IncidentPeer {
  incident_id: number;
  alert_id: number;
  rule_name: string;
  kind: string;
  target_label?: string;
  target_value?: string;
}
export interface IncidentPreview {
  agent_id: number;
  alert_id: number;
  alert_count: number;
  active_count: number;
  kind: string;
  severity: string;
  state: string;
  fired_at: string;
  target_label?: string;
  target_value?: string;
  peers: IncidentPeer[];
  more: boolean;
}
export interface IncidentListItem extends Incident {
  preview?: IncidentPreview | null;
}
export interface IncidentEvent {
  id: number;
  project_id?: number;
  incident_id?: number;
  action: string;
  actor_id: number;
  actor_name: string;
  related_id?: number;
  alert_id?: number;
  owner_name?: string;
  group_name: string;
  note: string;
  created_at: string;
}
export interface IncidentDetail {
  incident: Incident;
  events: IncidentEvent[];
  more: boolean;
  can_manage: boolean;
  alerts: AlertInstance[];
  candidates: AlertInstance[];
}
export interface DutyAction {
  action: 'claim' | 'assign' | 'transfer' | 'note' | 'handoff' | 'merge' | 'split' | 'close' | 'reopen';
  version: number;
  note?: string;
  owner_id?: number;
  group_name?: string;
  related_id?: number;
  related_version?: number;
  alert_id?: number;
  impact?: string;
  next_step?: string;
}
export interface Delivery {
  id: number;
  alert_id: number;
  incident_id: number;
  event: string;
  status: string;
  reason: string;
  group_name: string;
  channel_name: string;
  status_only: boolean;
  silence_id?: number;
  created_at: string;
  updated_at: string;
  next_at?: string;
  attempts: number;
}
export interface DutyPolicy {
  project_id: number;
  version: number;
  default_group: string;
  escalation_group: string;
  claim_timeout_sec: number;
  external_only: boolean;
}
export interface MuteInput {
  group_name: string;
  agent_id?: number;
  kind: string;
  severity: string;
  reason: string;
  starts_at: string;
  ends_at: string;
}
export interface Silence extends MuteInput {
  id: number;
  created_by_name: string;
}
export interface Duty {
  policy: DutyPolicy;
  silences: Silence[];
  admin: boolean;
  groups: string[];
  active_channels: number;
  default_channels: number;
  escalation_channels: number;
}
/** Super-admin counters for raw MetricsData messages on the answering replica. */
export interface PluginUploads {
  stored_batches_total: number;
  replayed_batches_total: number;
  deduplicated_rows_total: number;
  conflicts_total: number;
  unmarked_batches_total: number;
  evictions_total: number;
  external_unconfirmed_total: number;
  external_reconciled_total: number;
  external_unavailable_total: number;
  projection_failures_total: number;
  receipt_limit: number;
  receipt_seconds: number;
}

export interface IncompleteWrites {
  total: number;
  metric_batches_total: number;
  plugin_batches_total: number;
  receipts_total: number;
  histograms_total: number;
  kernel_events_total: number;
  last_detected_at?: string;
}

export interface HeartbeatStorage {
  completed_total: number;
  written_total: number;
  /** 计入 written_total，直接返回写入行的次数。 */
  direct_total: number;
  reused_total: number;
  superseded_total: number;
  equivalent_total: number;
  rejected_total: number;
  unconfirmed_total: number;
  last_unconfirmed_at?: string;
}

export interface AgentTrafficTiming {
  wait_finished_total: number;
  wait_ge_500ms_total: number;
  wait_max_ms: number;
  handler_finished_total: number;
  handler_ge_500ms_total: number;
  handler_max_ms: number;
  deadline_after_acquire_total: number;
}
export interface AgentTrafficLane {
  timing?: AgentTrafficTiming;
  limit: number;
  queue_limit: number;
  active: number;
  waiting: number;
  queued_total: number;
  resumed_total: number;
  timeouts_total: number;
  full_total: number;
  canceled_total: number;
  last_refusal?: string;
}
export interface AgentTraffic {
  open_limit: number;
  in_use: number;
  open: number;
  pool_waits_total: number;
  pool_wait_ms_total: number;
  queue_timeout_ms: number;
  upload: AgentTrafficLane;
  heartbeat: AgentTrafficLane;
  task_pull: AgentTrafficLane;
}
export interface RollupWorkerStatus {
  mode: 'starting' | 'lease' | 'per_replica' | 'clickhouse' | 'stopped';
  active: boolean;
  running: boolean;
  completed_total: number;
  failed_total: number;
  interrupted_total: number;
  last?: {
    ended_at: string;
    duration_ms: number;
    outcome: 'completed' | 'failed' | 'interrupted';
    failed_stages?: string[];
  };
}

export interface EventScan {
  completed_total: number;
  failed_total: number;
  consecutive_failures: number;
  last_completed_at?: string;
  last_failure_at?: string;
  last_failure_stage?: 'subscriptions' | 'enqueue' | 'scan';
}

export interface EventWatch {
  presence: EventScan;
  tasks: EventScan;
  task_recovery?: {
    overlap_seconds: number;
    missing_matches_total: number;
    older_matches_total: number;
    older_pages_total: number;
    last_missing_at?: string;
    last_sweep_through?: string;
  };
}

export type EventReceiptState = 'pending' | 'delivered' | 'dead';
export interface EventReceipt {
  id: number;
  project_id: number;
  subscription_id: number;
  event_type: string;
  status: EventReceiptState;
  attempts: number;
  last_status: number;
  updated_at: string;
  delivered_at?: string;
}
export interface EventReceiptPage {
  items: EventReceipt[];
  next_before?: number;
}

export interface OpsPullStatus {
  no_pending_total: number;
  pending_empty_total: number;
  with_tasks_total: number;
  targets_total: number;
}

export interface AuditWriteStatus {
  submitted_total: number;
  confirmed_total: number;
  pending: number;
  queue_depth: number;
  queue_capacity: number;
  http_dropped_total: number;
  write_errors_total: number;
  deferred_total: number;
  retry_pending: number;
  recovered_total: number;
  unconfirmed_total: number;
  retry_overflow_total: number;
  last_error_kind?: 'canceled' | 'timeout' | 'internal' | 'data' | 'database';
  last_error_at?: string;
  last_unconfirmed_at?: string;
  last_drop_at?: string;
}

export interface TelemetryStatus {
  audit_writes?: AuditWriteStatus;
  event_watch?: EventWatch;
  ops_pull?: OpsPullStatus;
  rollup_worker?: RollupWorkerStatus;
  histogram_writes?: {
    rollups_enabled: boolean;
    accepted_total: number;
    duplicate_total: number;
    failed_total: number;
    last_failure?: string;
  };
  agent_traffic?: AgentTraffic;
  heartbeat_storage?: HeartbeatStorage;
  incomplete_writes?: IncompleteWrites;
  plugin_uploads?: PluginUploads;
  host_replay?: {
    checked_batches_total: number;
    replayed_batches_total: number;
    deduplicated_samples_total: number;
    last_replay?: string;
    receipt_limit: number;
    receipt_hours: number;
    archive_buckets?: number;
    archive_per_bucket?: number;
    archive_hits_total?: number;
    archive_evictions_total?: number;
  };
  sqlite_writes?: {
    waiting: number;
    queued_total: number;
    queue_timeouts_total: number;
    retries_total: number;
    recovered_total: number;
    refused_total: number;
    last_refusal?: string;
  };
  ingest?: {
    limit_bytes: number;
    go_limit_bytes?: number;
    active_bytes?: number;
    reserved_bytes: number;
    refused: number;
    last_refused?: string;
    busy: boolean;
  };
  export: {
    configured: boolean;
    state: string;
    failure_stage?: string;
    last_accepted?: string;
    last_failure?: string;
    stats?: { metrics: number; logs: number; dropped: number; failed: number; unmapped: number; queued: number; capacity: number };
  };
  store: {
    storage: string;
    mode: string;
    raw_hours: number;
    retention_hours: number;
    rollup_5m_hours: number;
    rollup_1h_hours: number;
    last?: {
      ended_at: string;
      cutoff: string;
      purged: number;
      duration_ms: number;
      held_back: boolean;
      waiting_for_steps?: number[];
      failed: boolean;
    };
  };
}
export interface PlotPoint {
  unix: number;
  value: number;
  count: number;
}
export interface Plot {
  metric: string;
  name: string;
  unit: string;
  label: string;
  target: string;
  status: string;
  points: Array<PlotPoint | null>;
}
export type TimeWindow = 'recent' | 'trigger';
export interface EdgePlan {
  plan: string;
  kind: 'collect_metric' | 'diag_snapshot';
  ok: boolean;
  truncated: boolean;
  observed_at: string;
  received_at: string;
}
export interface Investigation {
  edge_plans?: EdgePlan[];
  edge_unavailable?: boolean;
  judgment: string;
  impact: string;
  next_step: string;
  from: number;
  to: number;
  fired: number;
  window: TimeWindow;
  series: Plot[];
  comparisons?: Plot[];
}
function project(id: number) { return `/api/v1/projects/${id}`; }
export const dutyApi = {
  list: (id: number, status: string, page: number) =>
    get<PageData<IncidentListItem>>(`${project(id)}/incidents`, { status, page, page_size: 20 }),
  detail: (id: number, incident: number, alert?: number, before?: number) =>
    get<IncidentDetail>(`${project(id)}/incidents/${incident}`, { alert_id: alert, before }),
  act: (id: number, incident: number, body: DutyAction) =>
    post<Incident>(`${project(id)}/incidents/${incident}/actions`, body),
  adopt: (alert: number) => post<Incident>(`/api/v1/alerts/${alert}/incident`),
  investigate: (alert: number, window?: TimeWindow) =>
    get<Investigation>(`/api/v1/alerts/${alert}/investigation`, { window }),
  deliveries: (id: number, options: { alert_id?: number; incident_id?: number; before?: number }) =>
    get<{ items: Delivery[] }>(`${project(id)}/alert-deliveries`, options),
  policy: (id: number) => get<Duty>(`${project(id)}/alert-duty`),
  update: (id: number, body: DutyPolicy) => put<DutyPolicy>(`${project(id)}/alert-duty`, body),
  mute: (id: number, body: MuteInput & { confirm_all: boolean }) => post<Silence>(`${project(id)}/alert-silences`, body),
  unmute: (id: number, silence: number) => del(`${project(id)}/alert-silences/${silence}`),
  eventReceipts: (id: number, options: { before?: number; status?: EventReceiptState }) =>
    get<EventReceiptPage>(`${project(id)}/event-delivery-receipts`, options),
  telemetry: (id: number) => get<TelemetryStatus>(`${project(id)}/telemetry-status`),
};
