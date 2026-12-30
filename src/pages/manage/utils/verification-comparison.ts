import type {
  VerificationTask, VerifySampleComparison, VerifySampleDifference, VerifySummary, VerifyWindow,
} from '@/manage/api';

const fields = ['count', 'incomplete', 'first_unix', 'last_unix', 'min', 'max', 'avg', 'p50', 'p95', 'p99'] as const;
const numbers = ['min', 'max', 'avg', 'p50', 'p95', 'p99'] as const;

export function closed(window?: VerifyWindow) {
  return !!window && Date.parse(window.from) > 0 && Date.parse(window.to) > Date.parse(window.from);
}

function valid(s: VerifySummary) {
  return !!s && Number.isSafeInteger(s.count) && s.count >= 0 && numbers.every(k => Number.isFinite(s[k]))
    && (s.incomplete == null || typeof s.incomplete === 'boolean')
    && (s.first_unix == null || Number.isSafeInteger(s.first_unix))
    && (s.last_unix == null || Number.isSafeInteger(s.last_unix));
}

function consistent(delta: VerifySampleDifference, saved: VerifySummary) {
  if (!delta || !valid(delta.current) || !valid(delta.saved) || !valid(saved) || !Array.isArray(delta.fields)) return false;
  if (fields.some(k => delta.saved[k] !== saved[k])) return false;
  const changed = fields.filter(k => (k === 'count' || (saved.count && delta.current.count)) && delta.current[k] !== saved[k]);
  return delta.changed === (changed.length > 0)
    && delta.fields.length === changed.length && changed.every(key => delta.fields.includes(key));
}

// The task can be retried while a result is in flight. Match the full
// saved summary and both precise windows before displaying a new reading.
export function matchesAttempt(task: VerificationTask, result?: VerifySampleComparison) {
  const ev = task.evidence;
  if (!ev || !result || !Array.isArray(result.metrics) || !ev.metrics?.length
    || !Number.isFinite(Date.parse(result.checked_at)) || result.project_id !== task.project_id
    || result.task_id !== task.id || result.attempt_id !== task.attempt_id
    || result.archived !== !!task.archived || result.evidence_id !== task.evidence_id
    || result.evidence_id !== ev.evidence_id || result.metrics.length !== ev.metrics.length) return false;
  const windows = ['baseline_window', 'verify_window'] as const;
  if (!windows.every(key => closed(ev[key]) && result[key]?.from === ev[key].from && result[key]?.to === ev[key].to)) return false;
  return result.metrics.every((m, i) => m && m.selector === ev.metrics[i].selector
    && consistent(m.before, ev.metrics[i].before) && consistent(m.after, ev.metrics[i].after))
    && result.changed === result.metrics.some(m => m.before.changed || m.after.changed);
}
