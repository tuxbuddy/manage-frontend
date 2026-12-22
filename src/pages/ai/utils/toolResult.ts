/**
 * 工具结果事件归一：后端 tool_result 同时下发新旧两组字段
 * （tool_call_id / result / success 与 id / content / error）。
 *
 * 前端只在这里做一次映射，渲染层不再自行猜字段——2026-12 前
 * 各处直接读 success/result，拿到 undefined 后把每次成功调用
 * 都渲染成红叉 "false"，就是缺少这一层。
 */

export interface ToolResultPayload {
  tool_call_id?: unknown;
  id?: unknown;
  name?: unknown;
  success?: unknown;
  result?: unknown;
  content?: unknown;
  error?: unknown;
  error_message?: unknown;
  reason?: unknown;
  denied?: unknown;
  duration_ms?: unknown;
}

export interface ToolOutcome {
  success: boolean;
  result: string;
  error: string;
}

interface Block {
  type?: string;
  data?: Record<string, unknown>;
}

function asId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 工具结果可能是对象（结构化返回），统一成可展示文本。 */
function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** 工具调用唯一键：新字段优先，旧字段兜底；空串表示后端没给 id。 */
export function toolCallKey(data?: Record<string, unknown> | null): string {
  if (!data) return '';
  return asId(data.tool_call_id) || asId(data.id);
}

/** 可读失败原因：error 可能是布尔（旧）或字符串（新），另有 error_message。 */
export function toolErrorText(data: ToolResultPayload): string {
  const explicit = asId(data.error_message);
  if (explicit) return explicit;
  if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
  const reason = asId(data.reason);
  if (reason) return `调用失败：${reason}`;
  return '';
}

/** 成败与内容归一：success 缺省时按 error/denied 反推，绝不落到 "false" 文案。 */
export function normalizeToolOutcome(data: ToolResultPayload): ToolOutcome {
  const error = toolErrorText(data);
  const explicit = typeof data.success === 'boolean' ? data.success : undefined;
  const success = explicit ?? !(data.error === true || data.denied === true || error !== '');
  return {
    success,
    result: asText(data.result ?? data.content),
    error,
  };
}

/**
 * 把 tool_result 合并回对应的 tool_call 块（原地写 data.result，沿用既有渲染契约）。
 * 返回 false 表示没找到归属，调用方应作为独立块插入。
 *
 * 没有 id 的旧事件只回落到"最近一条还没结果的调用"：此前按
 * `undefined === undefined` 匹配，永远命中最后一条，多个工具并发时结果会串位。
 */
export function applyToolResult(blocks: Block[], payload: ToolResultPayload): boolean {
  const key = toolCallKey(payload as Record<string, unknown>);
  const name = asId(payload.name);
  let target: Block | undefined;
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    if (block?.type === 'tool_call' && block.data) {
      const id = toolCallKey(block.data);
      if (key && id === key) {
        target = block;
        break;
      }
      // 两端都有编号时不按名称猜测。旧事件只能回填尚未收到结果的同名调用。
      const matchesName = !name || !block.data.name || name === block.data.name;
      if (!target && matchesName && (!key || !id) && block.data.result == null) target = block;
      if (target && !key) break;
    }
  }
  if (!target) return false;
  target.data = { ...(target.data || {}), result: normalizeToolOutcome(payload) };
  return true;
}
