import { isDiagnosisTool } from './diagnosisReview';
import { normalizeToolOutcome } from './toolResult';

/** 历史响应既包含独立的工具消息，也可能直接在助手消息里包含工具片段。 */
export interface SessionHistoryPart {
  type?: string;
  content?: string;
  id?: string;
  tool_call_id?: string;
  name?: string;
  arguments?: unknown;
  args?: unknown;
  input?: unknown;
  result?: unknown;
  success?: boolean;
  error?: unknown;
  [key: string]: unknown;
}

type Block = Record<string, unknown>;
type Message = { role?: string; parts?: SessionHistoryPart[]; extra?: unknown; content?: string; [key: string]: any };

function callId(part: SessionHistoryPart) {
  return part.tool_call_id || part.id;
}

function kind(part: SessionHistoryPart) {
  if (part?.type) return part.type;
  return part?.name && (part.arguments !== undefined || callId(part)) ? 'tool_call' : undefined;
}

function parseExtra(value: unknown): SessionHistoryPart {
  try {
    const obj = typeof value === 'string' ? JSON.parse(value) : value;
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

/** 优先按调用编号关联。只有一端缺少编号的旧消息才使用同名回退。 */
function pendingCalls<T>() {
  type Entry = { value: T; id?: string; done: boolean };
  const ids = new Map<string, Entry>();
  const named = new Map<string, Entry[]>();
  const legacy = new Map<string, Entry[]>();
  function track(index: Map<string, Entry[]>, name: string, entry: Entry) {
    const entries = index.get(name);
    if (entries) entries.push(entry);
    else index.set(name, [entry]);
  }
  return {
    add(call: SessionHistoryPart, value: T) {
      const id = callId(call);
      const entry = { value, id, done: false };
      if (id) ids.set(id, entry);
      if (call.name) {
        track(named, call.name, entry);
        if (!id) track(legacy, call.name, entry);
      }
    },
    take(result: SessionHistoryPart): T | undefined {
      const id = callId(result);
      let entry = id ? ids.get(id) : undefined;
      if (!entry && result.name) {
        const candidates = (id ? legacy : named).get(result.name);
        while (candidates?.length && !entry) {
          const last = candidates.pop();
          if (!last.done) entry = last;
        }
      }
      if (!entry || entry.done) return undefined;
      entry.done = true;
      if (entry.id) ids.delete(entry.id);
      return entry.value;
    },
  };
}

/** 单次遍历关联历史结果，保留无法配对的原消息。复制 parts，重复打开会话不会改写缓存。 */
export function mergeToolMessagesIntoAssistant(messages: Message[]): Message[] {
  const output: Message[] = [];
  const pending = pendingCalls<{ parts: SessionHistoryPart[]; call: SessionHistoryPart }>();
  messages.forEach((message) => {
    const role = String(message?.role || '').toLowerCase();
    if (role === 'assistant' && Array.isArray(message.parts)) {
      const parts = message.parts.slice();
      parts.forEach((part) => {
        if (kind(part) === 'tool_call') pending.add(part, { parts, call: part });
        if (part?.type === 'tool_result') pending.take(part);
      });
      output.push({ ...message, parts });
      return;
    }
    const extra = role === 'tool' ? parseExtra(message.extra) : {};
    const target = role === 'tool' ? pending.take(extra) : undefined;
    if (!target) {
      if (role === 'tool' && isDiagnosisTool(extra.name)) {
        // A history page may begin with a result whose call is on an older page.
        // Keep the result as a card, never render the raw tool JSON as Markdown.
        output.push({ role: 'assistant', parts: [{
          type: 'tool_result', name: extra.name, tool_call_id: callId(extra), result: message.content,
          ...(extra.approved === false ? { success: false, error: '用户拒绝执行' } : {}),
        }] });
        return;
      }
      output.push(message);
      return;
    }
    target.parts.push({
      type: 'tool_result',
      tool_call_id: callId(target.call),
      name: extra.name || target.call.name || 'tool',
      result: message.content,
      ...(extra.approved === false ? { success: false, error: '用户拒绝执行' } : {}),
    });
  });
  return output;
}

function appendMarkdown(blocks: Block[], text: string) {
  if (!text) return;
  const last = blocks[blocks.length - 1];
  if (last?.type === 'markdown') last.data = String(last.data ?? '') + text;
  else blocks.push({ type: 'markdown', data: text });
}

function turnBlock(part: SessionHistoryPart, position: number, agentLabel?: string) {
  const nested = part.data && typeof part.data === 'object' ? part.data as Block : {};
  const turn = part.turn ?? nested.turn;
  const data: Block = { turn: typeof turn === 'number' && !Number.isNaN(turn) ? turn : Number(turn) || position };
  const agent = part.agent_name ?? nested.agent_name ?? agentLabel;
  if (typeof agent === 'string' && agent.trim()) data.agent_name = agent.trim();
  return { type: 'turn_start', data, expanded: true };
}

function displayBlock(part: SessionHistoryPart, type: string): Block {
  const data: Block = { ...part };
  delete data.type;
  if (type === 'user_confirm' && typeof data.approved === 'boolean') {
    data.confirm_submitted = true;
    data.selected_display = data.approved ? '允许执行' : '取消';
  }
  if (type === 'retrieval' || type === 'plan') return { type, data, expanded: type === 'plan' };
  return { type, data };
}

const extraBlocks = new Set(['user_confirm', 'retrieval', 'plan', 'todo_update', 'citation', 'tool_confirm', 'sse_error']);

function toolResult(part: SessionHistoryPart, call: Block | undefined, content: Block[]) {
  const value = part.result ?? (typeof part.content === 'string' ? part.content : '');
  const result = typeof value === 'string' ? value : JSON.stringify(value);
  const { success, error, name } = part;
  if (call) {
    call.result = normalizeToolOutcome({ ...part, result });
  } else {
    content.push({ type: 'tool_result', data: { tool_call_id: part.tool_call_id, name, success, result, error } });
  }
}

/** 按原始顺序生成展示块。轮次直接计数，工具结果按编号查找，无须为每个事件回扫整个会话。 */
export function convertAssistantPartsToContent(parts: SessionHistoryPart[], agentLabel?: string): Block[] {
  const content: Block[] = [];
  const pending = pendingCalls<Block>();
  let turns = 0;
  parts.forEach((part) => {
    const type = kind(part);
    if (!type || type === 'token_usage' || type === 'metrics') return;
    const text = typeof part.content === 'string' ? part.content : '';
    if (type === 'thinking') {
      content.push({
        type, status: 'complete', collapsed: true, data: { title: '思考过程', text },
      });
    } else if (type === 'turn_start') {
      turns += 1;
      content.push(turnBlock(part, turns, agentLabel));
    } else if (type === 'text') {
      appendMarkdown(content, text);
    } else if (type === 'tool_call') {
      const data = {
        tool_call_id: callId(part),
        name: part.name,
        arguments: part.arguments ?? part.args ?? part.input ?? {},
      };
      pending.add(part, data);
      content.push({ type, data });
    } else if (type === 'tool_result') {
      toolResult(part, pending.take(part), content);
    } else if (extraBlocks.has(type)) {
      content.push(displayBlock(part, type));
    } else {
      const raw = typeof part.content === 'string' ? text : `\`\`\`json\n${JSON.stringify(part)}\n\`\`\``;
      appendMarkdown(content, raw);
    }
  });
  return content.length ? content : [{ type: 'markdown', data: '' }];
}
