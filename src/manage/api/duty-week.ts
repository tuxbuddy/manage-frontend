import { get, put } from './client';

export type WeekKind = 'signal' | 'handoff';
export type Recovery = 'active' | 'manual' | 'supported' | 'incorrect' | 'unclear' | 'not_checked';
export type Transfer = 'independent' | 'needs_help' | 'not_checked';
export type Observation = 'observed' | 'no_data' | 'query_error' | 'not_evaluated';
export type Attempt = 'succeeded' | 'failed' | 'inconclusive' | 'pending' | 'cancelled' | 'error';

export interface DutyShare {
  count: number;
  denominator: number;
  fraction: number | null;
}
export interface WeekSummary {
  signals: number;
  observation: Record<Observation, number>;
  without_attempt: number;
  evidence: {
    valid: number;
    missing: number;
    median_seconds: number | null;
    p90_seconds: number | null;
  };
  recovery: Record<Recovery, number>;
  resolved: number;
  reviewed: number;
  wrong_recovery: DutyShare;
  attempts: Record<Attempt, number>;
  conclusive: DutyShare;
  handoffs: Record<Transfer, number>;
  independent: DutyShare;
}
export interface WeekItem {
  kind: WeekKind;
  id: number;
  incident_id?: number;
  occurred_at: string;
  observation?: Observation;
  first_evidence_utc?: string;
  outcome: Recovery | Transfer;
  attempts?: WeekSummary['attempts'];
  version: number;
}
export interface WeekReport {
  project_id: number;
  week_start: string;
  end_exclusive: string;
  calculated_at: string;
  retention_days: number;
  may_be_incomplete: boolean;
  kind: WeekKind;
  can_review: boolean;
  summary: WeekSummary;
  items: WeekItem[];
  next_before: number;
}
export interface WeekReview {
  kind: WeekKind;
  id: number;
  occurred_at: string;
  version: number;
  outcome: Recovery | Transfer;
  first_evidence_utc?: string;
}
export type ReviewReceipt = Pick<WeekReview, 'kind' | 'id' | 'version'>;

export const weeklyApi = {
  list: (project: number, start: string, kind: WeekKind, before: number, signal?: AbortSignal) =>
    get<WeekReport>(`/api/v1/projects/${project}/duty-weekly`, { start, kind, limit: 20, before: before || undefined }, signal),
  save: (project: number, body: WeekReview) =>
    put<ReviewReceipt>(`/api/v1/projects/${project}/duty-weekly/review`, body),
};
