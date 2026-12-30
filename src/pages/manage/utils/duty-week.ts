import type { DutyShare, WeekItem, WeekKind, WeekReport, WeekSummary } from '@/manage/api/duty-week';

export function dateStep(start: string, days: number) {
  const epoch = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(epoch)) return '';
  return new Date(epoch + days * 86400000).toISOString().slice(0, 10);
}

export function defaultWeek(now = new Date()) {
  return dateStep(now.toISOString().slice(0, 10), -((now.getUTCDay() + 6) % 7));
}

export function validStart(start: string, today: string) {
  return start >= '1970-01-01' && start <= today && start === dateStep(start, 0);
}

// Keep the sub-millisecond part from the database when comparing timestamps.
// Date.parse by itself truncates it and normalizes invalid calendar days.
function clock(value: string) {
  if (typeof value !== 'string') return '';
  const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(value);
  if (!parts) return '';
  const epoch = Date.parse(`${parts[1]}Z`);
  if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 19) !== parts[1]) return '';
  return `${parts[1]}.${(parts[2] || '').padEnd(9, '0')}`;
}

export function evidenceUTC(text: string, occurred: string, now = Date.now()): string | null {
  if (text === '') return '';
  const iso = text[10] === ' ' ? `${text.replace(' ', 'T')}Z` : text;
  const key = clock(iso);
  const start = clock(occurred);
  if (!key || !start || iso.length > 27 || key < start || key > clock(new Date(now).toISOString())) return null;
  return iso;
}

export function readable(iso: string) {
  return iso.replace('T', ' ').replace(/Z$/, '');
}

export function percent(value: number | null) {
  if (value == null) return '暂无样本';
  if (value > 0 && value < 0.001) return '<0.1%';
  if (value < 1 && value > 0.999) return '>99.9%';
  return `${Number((value * 100).toFixed(1))}%`;
}

export function elapsed(seconds: number | null) {
  if (seconds == null) return '暂无样本';
  if (seconds > 0 && seconds < 0.01) return '<0.01 秒';
  const cs = Math.round(seconds * 100);
  const hours = Math.floor(cs / 360000);
  const minutes = Math.floor((cs % 360000) / 6000);
  const rest = (cs % 6000) / 100;
  return [
    hours && `${hours} 小时`,
    minutes && `${minutes} 分`,
    (rest || !cs) && `${rest} 秒`,
  ].filter(Boolean).join(' ');
}

const observations = ['observed', 'no_data', 'query_error', 'not_evaluated'];
const recoveries = ['active', 'manual', 'not_checked', 'unclear', 'supported', 'incorrect'];
const transfers = ['not_checked', 'independent', 'needs_help'];
const attempts = ['succeeded', 'failed', 'inconclusive', 'pending', 'cancelled', 'error'];

function count(v: number) { return Number.isSafeInteger(v) && v >= 0; }
function id(v: number) { return count(v) && v > 0; }
function total(data: Record<string, number>, keys: string[]) {
  if (!data || Object.keys(data).length !== keys.length || !keys.every((k) => count(data[k]))) return NaN;
  return keys.reduce((sum, k) => sum + data[k], 0);
}

function share(v: DutyShare, part: number, all: number) {
  if (!v || !count(all) || v.count !== part || v.denominator !== all) return false;
  if (!all) return v.fraction === null;
  return Number.isFinite(v.fraction) && v.fraction >= 0 && v.fraction <= 1
    && Math.abs(v.fraction - part / all) <= 0.000000501;
}

function validSummary(s: WeekSummary) {
  if (!s?.evidence || !count(s.signals) || total(s.observation, observations) !== s.signals
    || total(s.recovery, recoveries) !== s.signals || !count(total(s.handoffs, transfers))
    || !count(total(s.attempts, attempts)) || !count(s.without_attempt) || s.without_attempt > s.signals) return false;
  const { evidence: e, attempts: a, handoffs: h, recovery: r } = s;
  const times = [e.median_seconds, e.p90_seconds];
  const checked = r.incorrect + r.supported;
  return count(e.valid) && count(e.missing) && e.valid + e.missing === s.signals
    && (e.valid === 0 ? times.every((v) => v === null)
      : times.every((v) => Number.isFinite(v) && v >= 0) && e.p90_seconds >= e.median_seconds)
    && s.reviewed === checked + r.unclear && s.resolved === s.reviewed + r.not_checked
    && share(s.wrong_recovery, r.incorrect, checked)
    && share(s.independent, h.independent, h.independent + h.needs_help)
    && share(s.conclusive, a.succeeded + a.failed, total(a, attempts))
    && s.signals - s.without_attempt <= s.conclusive.denominator
    && (s.signals === s.without_attempt) === (s.conclusive.denominator === 0);
}

function validRow(row: WeekItem, report: WeekReport, cursor: number) {
  if (!row || row.kind !== report.kind || !id(row.id) || (cursor && row.id >= cursor)
    || !count(row.version) || (row.incident_id !== undefined && !id(row.incident_id))) return false;
  const at = clock(row.occurred_at);
  if (!at || at < report.week_start || at >= report.end_exclusive || at > clock(report.calculated_at)) return false;
  const s = report.summary;
  if (row.kind === 'handoff') {
    return id(row.incident_id) && transfers.includes(row.outcome) && s.handoffs[row.outcome] > 0
      && !row.attempts && !row.observation && !row.first_evidence_utc;
  }
  if (!observations.includes(row.observation) || !recoveries.includes(row.outcome)
    || !s.recovery[row.outcome] || !s.observation[row.observation]) return false;
  if (row.attempts ? !id(total(row.attempts, attempts))
    || attempts.some((key) => row.attempts[key] > s.attempts[key]) : !s.without_attempt) return false;
  if (row.first_evidence_utc === undefined) return s.evidence.missing > 0;
  const first = clock(row.first_evidence_utc);
  return !!first && row.first_evidence_utc.length <= 27 && s.evidence.valid > 0 && first >= at && first <= clock(report.calculated_at);
}

// A page is a subset of one database snapshot. When every item is on this
// page, all of the corresponding category and attempt counts must match.
function matchesTotals({ items, summary: s, kind }: WeekReport, all: number) {
  const complete = items.length === all;
  const fits = (used: number, whole: number) => complete ? used === whole : used <= whole;
  const matches = (counts: Record<string, number>, pick: (row: WeekItem) => string) =>
    Object.entries(counts).every(([key, n]) => fits(items.filter((row) => pick(row) === key).length, n));
  if (kind === 'handoff') return matches(s.handoffs, (row) => row.outcome);
  const evidence = items.filter((row) => row.first_evidence_utc).length;
  const missing = items.filter((row) => !row.attempts).length;
  return matches(s.recovery, (row) => row.outcome) && matches(s.observation, (row) => row.observation)
    && fits(evidence, s.evidence.valid) && fits(items.length - evidence, s.evidence.missing)
    && fits(missing, s.without_attempt) && fits(items.length - missing, all - s.without_attempt)
    && Object.entries(s.attempts).every(([key, n]) =>
      fits(items.reduce((sum, row) => sum + (row.attempts?.[key] ?? 0), 0), n));
}

export function matchesWeek(report: WeekReport, project: number, start: string, kind: WeekKind, before: number) {
  if (!report || report.project_id !== project || !id(project) || report.kind !== kind
    || report.week_start !== start || report.end_exclusive !== dateStep(start, 7)
    || !count(report.retention_days) || typeof report.may_be_incomplete !== 'boolean'
    || typeof report.can_review !== 'boolean' || !clock(report.calculated_at) || report.calculated_at < start
    || !validSummary(report.summary) || !Array.isArray(report.items) || !count(report.next_before)) return false;
  const { items, summary } = report;
  const n = kind === 'signal' ? summary.signals : total(summary.handoffs, transfers);
  if (items.length > Math.min(20, n) || (!before && items.length !== Math.min(20, n))) return false;
  if (!items.every((row, i) => validRow(row, report, i ? items[i - 1].id : before))) return false;
  if (!matchesTotals(report, n)) return false;
  if (report.next_before) return items.length === 20 && n > 20 && report.next_before === items[19].id;
  return before > 0 || n === items.length;
}

// Only export the verified aggregate columns. Future response fields, including
// nested review or identity metadata, must never be copied into the download.
export function weekSnapshot(report: WeekReport) {
  const s = report.summary;
  const ratio = ({ count: n, denominator, fraction }: DutyShare) => ({ count: n, denominator, fraction });
  const bucket = (v: Record<string, number>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, v[k]]));
  return {
    schema: 'tuxbuddy.duty-week.v1',
    week_start: report.week_start,
    end_exclusive: report.end_exclusive,
    calculated_at: report.calculated_at,
    retention_days: report.retention_days,
    may_be_incomplete: report.may_be_incomplete,
    summary: {
      signals: s.signals,
      observation: bucket(s.observation, observations),
      without_attempt: s.without_attempt,
      evidence: {
        valid: s.evidence.valid, missing: s.evidence.missing,
        median_seconds: s.evidence.median_seconds, p90_seconds: s.evidence.p90_seconds,
      },
      recovery: bucket(s.recovery, recoveries),
      resolved: s.resolved,
      reviewed: s.reviewed,
      wrong_recovery: ratio(s.wrong_recovery),
      attempts: bucket(s.attempts, attempts),
      conclusive: ratio(s.conclusive),
      handoffs: bucket(s.handoffs, transfers),
      independent: ratio(s.independent),
    },
  };
}
