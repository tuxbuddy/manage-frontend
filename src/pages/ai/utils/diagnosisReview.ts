import type { Citations } from './citations';
import { readCitations, readingsText } from './citations';
import { normalizeToolOutcome } from './toolResult';

/**
 * HTTP / tool success only means the request completed. Both SSE and older
 * sessions can carry a raw audit record. Build a small display view instead
 * of printing traces, invalid conclusions or model-provided rejection text.
 */
type Row = Record<string, unknown>;
type Review = { label: string; message: string; detail: string; warning: boolean; citations?: Citations };

const tools = new Set([
  'get_diagnosis_session', 'diagnose_machine', 'list_recent_diagnosis_sessions',
]);

export function isDiagnosisTool(name: unknown): boolean {
  return typeof name === 'string' && tools.has(name.trim().replace(/^manage_/, ''));
}

function object(input: unknown): Row | undefined {
  if (input && typeof input === 'object' && !Array.isArray(input)) return input as Row;
}

function parse(input: unknown): Row | undefined {
  if (typeof input !== 'string') return object(input);
  try {
    return object(JSON.parse(input));
  } catch {
    return undefined;
  }
}

function conflictMessage(kind: unknown) {
  switch (kind) {
  case 'time_order': return '报告里的时间顺序与引用观测相反。请按采样时间核对同一对象的前后读数。';
  case 'trend_direction': return '报告里的升降方向与数值相反。请核对同一单位下的前后读数。';
  case 'exit_signal': return '退出码与标注的 Linux 信号不匹配。请结合终止记录和内存事件复核原因。';
  default: return '结论与观测有冲突，请复核原始数据后再决定是否处置。';
  }
}

function sessionLabel(value: unknown) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(value) ? value : '';
}

function single(row: Row): Review {
  const state = row.diagnosis_review;
  const conclusion = object(row.conclusion);
  const code = conclusion?.observation_conflict;
  const refs = Array.isArray(row.evidence_ids)
    ? row.evidence_ids.filter((id) => typeof id === 'string' && /^ev_[0-9]{3,12}$/.test(id)).slice(0, 20)
    : [];
  const id = sessionLabel(row.id);
  const completed = id && row.status === 'success' && !row.timed_out
    && ['conflict', 'invalid', 'unverified', 'blocked'].includes(String(state));
  const citations = completed ? readCitations(object(row.citation_review), row.evidence_ids) : undefined;
  const unavailable = completed && refs.length > 0 && !citations
    ? '未显示引用读数。请核对部门和权限，必要时重新取证。' : '';
  function show(label: string, message: string, warning = true, includeReport = false): Review {
    const report = includeReport && typeof row.report === 'string' ? row.report.trim() : '';
    const note = message + unavailable;
    const detail = [
      label, note, id && `诊断会话  ${id}`,
      readingsText(citations),
      refs.length && `会话观测编号  ${refs.join('  ')}`, report,
    ].filter(Boolean).join('\n\n');
    return { label, message: note, detail, warning, citations };
  }
  if (state === 'conflict' || code) return show('观测冲突', conflictMessage(code));
  if (row.timed_out === true) return show('等待超时', '诊断可能仍在运行，请稍后查询会话。');
  if (state === 'failed' || ['failed', 'timeout', 'cancelled'].includes(String(row.status))) {
    return show('诊断未完成', '请检查诊断任务状态和采集链路。');
  }
  if (state === 'pending' || row.status === 'running' || row.status === 'pending') {
    return show('进行中', '尚未返回诊断结论。', false);
  }
  if (state === 'invalid' || (row.conclusion != null && conclusion?.valid !== true)) {
    return show('校验未通过', '请核对有效证据和引用编号，暂不采用诊断建议。');
  }
  if (state === 'blocked' || conclusion?.status === 'blocked') {
    return show('证据不足', '暂无法确定根因，请补充缺失的观测。');
  }
  if (conclusion && conclusion.status !== 'unverified') {
    return show('校验未通过', '诊断尚未经过独立复核。');
  }
  if (row.status !== 'success') return show('结果不完整', '请重新查询诊断会话并复核。');
  if (!conclusion && state !== 'unverified') {
    return show('缺少结论', '会话缺少结构化结论。请核对原始报告和观测。', true, state === 'legacy');
  }
  return show('待复核', '以下为诊断建议，需独立验证。', false, true);
}

export function diagnosisReview(name: unknown, value: unknown): Review | undefined {
  const named = isDiagnosisTool(name);
  if (!named && name) return;
  const row = parse(value);
  if (!named && !row?.diagnosis_review && !object(row?.conclusion)?.observation_conflict) return;
  if (!row) return single({});
  if (!Array.isArray(row.sessions)) return single(row);
  const entries = row.sessions.map((item) => {
    const data = object(item) ?? {};
    return { id: sessionLabel(data.id), ...single(data) };
  });
  const count = entries.filter(item => item.warning).length;
  const label = count ? `${count} 条需核对` : `${entries.length} 条会话`;
  const lines = entries.map(item => [item.id, item.label].filter(Boolean).join('  '));
  return { label, message: '请按会话编号查看诊断详情。', detail: [label, ...lines].join('\n'), warning: count > 0 };
}

export function eventReview(type: string, data?: Row) {
  if (!data || !['tool_call', 'tool_result'].includes(type)) return;
  const source = type === 'tool_call' ? object(data.result) : data;
  if (!source) return;
  const outcome = normalizeToolOutcome(source);
  return outcome.success ? diagnosisReview(data.name, outcome.result) : undefined;
}
