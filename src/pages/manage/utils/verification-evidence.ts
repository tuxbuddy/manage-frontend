import type { VerificationTask, VerifyMetricEvidence, VerifySelector, VerifySummary } from '@/manage/api';
import { selectorKey } from './alert-signal';

// A metric can already be a percentile at collection time. Check the exact
// selector key first. The known gauges also work before creation and when an
// older server omits reported_quantiles. Never infer this for a histogram.
const reportedGauges = new Map([
  ['db_write_p99_ms', 'p99'],
  ['db_lock_wait_p99_ms', 'p99'],
  ['db_remote_ack_p99_ms', 'p99'],
  ['sched.runqlat_p99_ms', 'p99'],
  ['container_checkout_p95_ms', 'p95'],
]);
const aggregationNames = new Map([['avg', '均值'], ['max', '最大值'], ['min', '最小值']]);

export function reportedQuantile(sel: VerifySelector, task?: VerificationTask) {
  if (sel.source !== 'metric') return '';
  const q = task?.reported_quantiles?.[selectorKey(sel)];
  return q === 'p95' || q === 'p99' ? q : reportedGauges.get(sel.name.trim()) ?? '';
}

export function reportedScope(sel: VerifySelector, task?: VerificationTask) {
  const q = reportedQuantile(sel, task).toUpperCase();
  if (!q) return '';
  const agg = aggregationNames.get(sel.agg) || ` ${sel.agg.toUpperCase()}`;
  return `每个采样点已是分段 ${q}，本轮比较这些点的${agg}。整窗 ${q} 需用同一对象的原始观测或可合并的直方图核对。`;
}

export function summaryVerdict(task: VerificationTask, status = task.status) {
  if (!task.selectors?.some(sel => reportedQuantile(sel, task))) return '';
  if (status === 'succeeded') return '采样统计达标';
  return status === 'failed' ? '采样统计未达标' : '';
}

export function quantileForRow(task: VerificationTask, row: VerifyMetricEvidence) {
  const sel = task.selectors?.find(item => selectorKey(item) === row.selector);
  return sel ? reportedQuantile(sel, task) : '';
}

function aggregate(s: VerifySummary, key: string) {
  const v = s?.[key.slice(key.lastIndexOf(':') + 1) as keyof VerifySummary];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

// Older servers return no review_reason. Never present a reversed percentage as a valid improvement.
export function evidenceWarning(task: VerificationTask) {
  const reason = task.review_reason;
  const metrics = task.evidence?.metrics ?? [];
  if (reason === 'legacy_signed_baseline' || metrics.some(row => row.verdict !== 'inconclusive'
    && row.delta_basis !== 'absolute_baseline' && (aggregate(row.before, row.selector) ?? 0) < 0)) {
    return '旧版用负基线计算百分比，改善方向可能相反。请核对原始数值并新建验证。';
  }
  if (reason === 'incomplete_criteria') return '选定指标与判定阈值未一一对应，请新建验证。';
  if (reason || (['succeeded', 'failed'].includes(task.status) && (!metrics.length
    || (task.evidence_id && task.evidence?.evidence_id && task.evidence_id !== task.evidence.evidence_id)))) {
    return '原始复测证据缺失或不一致，无法确认本轮结论。请核对记录并新建验证。';
  }
  return '';
}

function formatValue(n: number, compact: boolean, reported = '') {
  if ((compact && !reported) || (n !== 0 && Math.abs(n) < 0.01)) return String(Number(n.toPrecision(6)));
  return !reported && Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2);
}

export function sampleText(row: VerifyMetricEvidence, side: 'before' | 'after', compact = false, reported = '') {
  const sample = row[side];
  if (!sample?.count) return '无样本';
  const n = aggregate(sample, row.selector);
  if (n === undefined) return '无可用值';
  const peer = row[side === 'before' ? 'after' : 'before'];
  const other = peer?.count ? aggregate(peer, row.selector) : undefined;
  let value = formatValue(n, compact, reported);
  // If both sides round to the same value, show the actual difference.
  if (other !== undefined && n !== other && value === formatValue(other, compact, reported)) value = String(n);
  const agg = row.selector.slice(row.selector.lastIndexOf(':') + 1);
  if (reported) {
    const name = aggregationNames.get(agg) || agg.toUpperCase();
    const peak = Number.isFinite(sample.max) && sample.max >= n && agg !== 'max' && !sample.incomplete
      ? ` · 最高 ${formatValue(sample.max, compact, reported)}` : '';
    return `${sample.count} 个分段 ${reported.toUpperCase()} · ${name} ${value}${peak}${sample.incomplete ? '（覆盖不足）' : ''}`;
  }
  const label = compact ? '' : `${agg === 'avg' ? '均值' : agg} `;
  return `${sample.count} 样本 · ${label}${value}${sample.incomplete ? '（覆盖不足）' : ''}`;
}

export function deltaText(row: VerifyMetricEvidence) {
  const { delta_pct: delta, threshold } = row;
  if (row.verdict === 'inconclusive' || !Number.isFinite(delta)) return '-';
  const short = delta.toFixed(1);
  const crosses = (value: number) => (value >= threshold) !== (delta >= threshold);
  let value = short;
  if (crosses(Number(short)) || (delta !== 0 && Number(short) === 0)) {
    const precise = Number(delta.toPrecision(6));
    value = String(crosses(precise) ? delta : precise);
  }
  return `${delta >= 0 ? '+' : ''}${value}%`;
}

export function thresholdText(row: VerifyMetricEvidence) {
  if (!Number.isFinite(row.threshold) || row.threshold <= 0) return '未记录';
  if (row.direction === 'decrease') return `下降 ≥${row.threshold}%`;
  return row.direction === 'increase' ? `上升 ≥${row.threshold}%` : '方向未记录';
}

export function metricLabel(v: string) {
  if (v === 'pass') return '达标';
  return v === 'fail' ? '未达标' : '证据不足';
}

export function reasonText(reason: string) {
  const explanations: Record<string, string> = {
    'no samples in baseline window': '基线窗内无样本',
    'no samples in verify window': '验证窗内无样本',
    'insufficient baseline samples for target': '原对象的基线样本不足',
    'target samples do not cover both halves of the baseline window': '基线窗前后样本覆盖不足',
    'target samples do not cover both halves of the verify window': '验证窗前后样本覆盖不足',
    'baseline value is zero or agg unsupported': '基线为零或不支持该聚合方式',
    'relative improvement out of range': '相对改善幅度超出可计算范围',
    'invalid threshold': '阈值无效',
    'legacy task has no valid target': '旧任务缺少有效目标',
  };
  if (reason.startsWith('improvement ')) return '改善幅度未达阈值';
  return explanations[reason] || reason;
}
