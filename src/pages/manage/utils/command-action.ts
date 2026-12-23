// 命令执行记录的展示文案。
//
// pending 记录由节点 agent 主动拉取；控制面在 PendingTTL（默认 60 分钟）后把它收割成
// timeout，并写入 error "timed out waiting for an agent to pick up the command"。
// 这条 error 的含义是「没有节点领取」，与「命令跑满 timeout_sec 才被杀」不是一回事：
// 前者从未在目标机上执行过，退出码和输出都是空的。页面必须把两者区分开，
// 否则会误以为是命令执行慢，甚至去怀疑命令内容（例如审计 key 写错）。

import { deniedByPolicyLabel } from '@/pages/manage/utils/ops-labels';

export type ActionNoticeTheme = 'info' | 'warning' | 'error';

export interface ActionNotice {
  theme: ActionNoticeTheme;
  title: string;
  text: string;
}

/** 控制面等待领取的上限（分钟），与 manage-service defaultPendingTTL 对齐。 */
export const PENDING_TTL_MINUTES = 60;

// 控制面文案此前是英文（历史记录仍是），现在改为中文「等待超时：节点未在有效期内领取命令…」，
// 两种都要认，否则改文案会让老记录和新记录里的一类被当成「执行超时」。
const NOT_PICKED_UP_RE =
  /timed out waiting for an agent to pick up the command|节点未在有效期内领取命令/i;

// 列表里给一列「原因」，只用一句话说明；详细解释留给详情的 alert。
const NOT_PICKED_UP_REASON = '节点未领取（未开启 execute_commands 或节点离线）';

// 节点侧回传的执行失败原因形如 "command exited with code 127"，这里翻成中文。
const EXIT_CODE_PATTERN = /^command exited with code (\d+)$/i;

/** 英文失败原因本地化；认不出来的原样返回，不丢信息。 */
export function commandErrorLabel(error?: string | null): string {
  const text = (error || '').trim();
  if (!text) return '';
  // 节点拒绝执行（DENIED_BY_*）要单独说清楚：命令没跑，不是跑失败了。
  const denied = deniedByPolicyLabel(text);
  if (denied) return denied;
  const matched = text.match(EXIT_CODE_PATTERN);
  return matched ? `命令退出码 ${matched[1]}` : text;
}

/**
 * 详情提示里的失败原因：中文在前、原文在后。
 * 排查时要能看到服务端原文，但排在前面的是中文结论。
 */
function exitCodeNotice(error: string): string {
  const text = error.trim();
  const matched = text.match(EXIT_CODE_PATTERN);
  return matched ? `命令退出码 ${matched[1]}（${text}）` : text;
}


const STATUS_LABELS: Record<string, string> = {
  pending: '等待执行',
  running: '执行中',
  success: '已完成',
  failed: '执行失败',
  timeout: '执行超时',
  // 待对账终态：节点已领取但控制面没收到回执（可能有副作用）。
  unknown: '结果未知',
  // 节点本地策略/特权面白名单拒绝执行：命令没跑过。
  denied: '被节点拒绝',
};

/** 服务端 error 是否表示「没人领取」，而不是「执行超时」。 */
export function isNotPickedUp(error?: string): boolean {
  return NOT_PICKED_UP_RE.test(error || '');
}

/** 命令助手允许显式再执行已结束的命令，未知和在途状态都必须等待。 */
export function canRerun(status: string): boolean {
  return ['success', 'failed', 'timeout', 'denied'].includes(status);
}

/** 列表「原因」列：只给一句话，详细解释在详情 alert 里。 */
export function actionReasonShort(status: string, error?: string): string {
  if (isNotPickedUp(error)) return NOT_PICKED_UP_REASON;
  const text = (error || '').trim();
  if (text) return commandErrorLabel(text);
  if (status === 'unknown') return '尚未收到回执，请先核实执行结果';
  if (status === 'timeout') return '节点已领取但未回传结果';
  if (status === 'running') return '执行中';
  if (status === 'pending') return '等待节点领取';
  return '-';
}

/**
 * 状态标签：没人领取的 timeout 记录显示「未执行」。
 * 直接叫「执行超时」会让人以为命令跑过，这是排查时最容易走偏的地方。
 */
export function actionStatusLabel(status: string, error?: string): string {
  if (status === 'timeout' && isNotPickedUp(error)) return '未执行';
  return STATUS_LABELS[status] || status;
}

/** 未开始执行的记录没有退出码，显示 '-' 比 0 更诚实。 */
export function actionExitCodeText(exitCode?: number, startedAt?: number): string {
  if (!startedAt) return '-';
  return String(exitCode ?? 0);
}

/** 输出区占位文案：区分「还没领」「没人领」和「跑了但没输出」。 */
export function actionOutputPlaceholder(status: string, error?: string): string {
  if (status === 'pending') return '（等待节点领取，命令尚未执行）';
  if (status === 'running') return '（命令执行中，输出会在结束后回传）';
  if (status === 'unknown') return '（尚未收到节点回执）';
  if (status === 'timeout' && isNotPickedUp(error)) {
    return '（没有任何节点领取这条命令，它从未在目标机器上执行，因此没有输出）';
  }
  return '（暂无输出）';
}

/** 详情页顶部的状态说明；没有需要提醒的情况时返回 null。 */
export function actionNotice(
  status: string,
  error?: string,
  createdAtSec?: number,
  nowMs: number = Date.now(),
): ActionNotice | null {
  if (status === 'unknown') {
    return {
      theme: 'warning',
      title: '执行结果未知',
      text: '节点已领取命令，可能已经执行。请先到目标节点核实，收到回执前不要重复下发。',
    };
  }
  if (status === 'pending') {
    const waitedMinutes = createdAtSec ? Math.floor((nowMs - createdAtSec * 1000) / 60000) : 0;
    const waited = waitedMinutes <= 0 ? '刚刚下发' : `已等待 ${waitedMinutes} 分钟`;
    const leftMinutes = Math.max(0, PENDING_TTL_MINUTES - Math.max(waitedMinutes, 0));
    return {
      theme: 'info',
      title: '等待节点领取',
      text:
        `${waited}，命令还没有在机器上执行。命令由节点 agent 主动拉取，` +
        '节点需开启 execute_commands 且在线才会领取；' +
        `${leftMinutes} 分钟后仍无人领取会自动置为「未执行」。`,
    };
  }
  if (isNotPickedUp(error)) {
    return {
      theme: 'warning',
      title: '没有节点领取，命令未执行',
      text:
        `${PENDING_TTL_MINUTES} 分钟内没有任何节点领取这条命令，它从未在目标机器上运行——` +
        '「执行超时」不是命令跑慢了。常见原因：目标节点 agent 未开启 execute_commands，或节点离线。',
    };
  }
  if (status === 'timeout') {
    return {
      theme: 'warning',
      title: '执行超时',
      text: '节点已领取命令，但在超时时间内没有回传结果，执行进程已被清理。可重跑或调大命令的超时时间。',
    };
  }
  if (status === 'failed' && error) {
    return { theme: 'error', title: '执行失败', text: exitCodeNotice(error) };
  }
  return null;
}
