/**
 * 工作台批量收口（issue #12）的纯逻辑：
 *
 * - partitionBulkRows：把勾选集按动作（重试/取消）拆成「可执行 / 跳过及原因」，
 *   确认弹窗据此告诉用户实际会动几条、为什么有条目动不了；
 * - summarizeBulkResults / bulkResultText：逐条调用各域接口后的部分失败汇总
 *   （服务端没有批量接口，客户端循环 + 聚合报告是本域的既定形态）。
 *
 * 这里不发任何请求、不弹任何组件，页面只负责执行与展示。
 */
import type { WorkbenchTaskRow } from './workbench-tasks';

export type BulkAction = 'retry' | 'cancel';

export interface BulkPartition {
  /** 满足动作前置条件、可以真正调接口的行。 */
  eligible: WorkbenchTaskRow[];
  /** 跳过原因 → 条数（确认文案用，保持插入序）。 */
  skipped: Record<string, number>;
}

/**
 * 选择集 → 可执行分组。
 *
 * 选择键可能跨页/跨刷新残留（rows 已经不含该行），单独归一类「已不在当前列表」，
 * 不混进「状态不满足」，否则用户会以为是状态问题反复点。
 */
export function partitionBulkRows(
  rows: WorkbenchTaskRow[],
  selectedKeys: Array<string | number>,
  action: BulkAction,
): BulkPartition {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const eligible: WorkbenchTaskRow[] = [];
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => {
    skipped[reason] = (skipped[reason] || 0) + 1;
  };
  const field = action === 'retry' ? 'canRetry' : 'canCancel';
  const stateLabel = action === 'retry' ? '重试' : '取消';
  selectedKeys.forEach((key) => {
    const row = byKey.get(String(key));
    if (!row) {
      skip('已不在当前列表（数据已刷新）');
      return;
    }
    // 节点已删除优先于状态原因：它才是「为什么这条永远动不了」的根因。
    if (action === 'retry' && row.nodeDeleted) {
      skip('节点已删除（重试必然 404）');
      return;
    }
    if (action === 'retry' && row.status === 'unknown') {
      skip('结果未知，请先核实执行结果');
      return;
    }
    if (!row[field]) {
      skip(`当前状态不支持${stateLabel}`);
      return;
    }
    eligible.push(row);
  });
  return { eligible, skipped };
}

export interface BulkResultItem {
  key: string;
  title: string;
  target: string;
  ok: boolean;
  /** 失败时的错误文案（已本地化或服务端原文）。 */
  error?: string;
}

export interface BulkSummary {
  total: number;
  succeeded: number;
  failed: number;
  failures: BulkResultItem[];
}

/** 服务端英文错误 → 中文（未收录的原样保留，不吞信息）。 */
const BULK_ERROR_TEXT: Record<string, string> = {
  'agent not found': '节点已删除或不存在',
  'permission denied': '没有权限执行该操作',
  'project admin required': '需要项目管理员权限',
  'not found': '资源不存在或已被删除',
  'internal server error': '服务内部错误，请稍后重试',
  conflict: '数据已变化，请刷新后重试',
};

export function bulkErrorText(error: unknown): string {
  const raw = String((error as { message?: unknown })?.message ?? '').trim();
  return BULK_ERROR_TEXT[raw] || raw || '未知错误';
}

export function summarizeBulkResults(items: BulkResultItem[]): BulkSummary {
  const failures = items.filter((item) => !item.ok);
  return {
    total: items.length,
    succeeded: items.length - failures.length,
    failed: failures.length,
    failures,
  };
}

/**
 * 部分失败报告正文：成功/失败计数 + 逐条失败明细（超过 maxLines 折叠）。
 * 全部成功时返回空串——调用方改用成功 toast，不弹窗打断。
 */
export function bulkResultText(summary: BulkSummary, actionLabel: string, maxLines = 8): string {
  if (!summary.failed) return '';
  const head = `${actionLabel}完成 ${summary.succeeded} 条，失败 ${summary.failed} 条（共 ${summary.total} 条）。`;
  const lines = summary.failures.slice(0, maxLines).map((item) => {
    const target = item.target ? `（${item.target}）` : '';
    return `· ${item.title}${target}：${item.error || '未知错误'}`;
  });
  const rest = summary.failures.length - lines.length;
  const tail = rest > 0 ? `\n…其余 ${rest} 条失败见各域页面。` : '';
  return `${head}\n${lines.join('\n')}${tail}`;
}
