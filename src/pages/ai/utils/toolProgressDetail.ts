/** 与 SseEventCard / 流式自动展开 Progress 共用：工具结果详情正文 */

export function formatValueForDetail(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

/** 展平字段：success / error / result（对应 tool_result 或合并进 tool_call 的 result 子对象） */
export function buildToolResultDetailContent(data: Record<string, unknown>): string {
  const lines: string[] = [];
  const explicitFail = data.success === false;
  const errRaw = data.error;
  const hasErr =
    errRaw != null &&
    (typeof errRaw !== 'string' || String(errRaw).trim() !== '');
  const failed = explicitFail || hasErr;

  if (failed) {
    lines.push('【失败原因】');
    if (hasErr) {
      lines.push(formatValueForDetail(errRaw));
    } else if (explicitFail) {
      lines.push('（未返回具体 error 字段）');
    }
    lines.push('');
  }

  const r = data.result;
  if (r == null) {
    lines.push('（无 result）');
  } else {
    lines.push(formatValueForDetail(r));
  }

  return lines.join('\n').trimEnd();
}
