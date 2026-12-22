import { applyToolResult } from './toolResult';

type Payload = Record<string, any>;
type Block = { type?: string; data?: Payload; expanded?: boolean };

const cards = new Set(['retrieval', 'tool_call', 'citation', 'user_confirm', 'tool_confirm', 'plan', 'todo_update', 'error']);
const updates = new Set(['step_start', 'step_update', 'step_done']);

function updateStep(blocks: Block[], type: string, event: Payload) {
  const plan = blocks.find((block) => block.type === 'plan' && block.data?.plan_id === event.plan_id);
  const steps = plan?.data?.steps;
  if (!Array.isArray(steps)) return false;
  const step = steps.find((item) => item.id === event.step_id);
  if (!step) {
    if (type !== 'step_start') return false;
    steps.push({ id: event.step_id, title: event.title, status: event.status || 'running', description: '' });
  } else if (type === 'step_start') {
    step.status = event.status || 'running';
    step.title = event.title ?? step.title;
  } else if (type === 'step_update') {
    step.status = event.status ?? step.status;
    step.progress = event.progress;
    step.message = event.message;
  } else {
    step.status = event.status || 'completed';
    step.result = event.result;
  }
  return true;
}

/** 返回值表示这次事件是否真的更新了消息，避免无变化的步骤通知触发额外渲染。 */
export function applyStreamBlock(blocks: Block[], type: string, data: Payload, beforeCard: () => void) {
  if (updates.has(type)) return updateStep(blocks, type, data);
  if (type === 'tool_result') {
    if (!applyToolResult(blocks, data)) blocks.push({ type, data: { ...data } });
    return true;
  }
  if (!cards.has(type)) return false;
  beforeCard();
  if (type === 'plan') {
    const steps = Array.isArray(data.steps) ? data.steps.map((step: Payload) => ({ ...step })) : [];
    blocks.push({ type, data: { plan_id: data.plan_id, title: data.title, steps }, expanded: true });
  } else if (type === 'todo_update') {
    const existing = blocks.find((block) => block.type === type);
    if (existing) existing.data = { ...data };
    else blocks.push({ type, data: { ...data } });
  } else {
    const card: Block = { type: type === 'error' ? 'sse_error' : type, data: { ...data } };
    if (type === 'retrieval') card.expanded = false;
    blocks.push(card);
  }
  return true;
}

type MessageBlock = { type?: string; data?: any; expanded?: boolean; status?: string; collapsed?: boolean };

/** 每条流持有自己的轮次和未结束片段，切换会话时仍写回发起请求的消息。 */
export function createStreamWriter(blocks: MessageBlock[], seal: () => void) {
  let turns = 0;
  let open = -1;
  blocks.forEach((block, i) => {
    if (block.type === 'turn_start') turns += 1;
    if (block.type === 'thinking' && block.status === 'pending') open = i;
  });

  function closePending() {
    if (open !== -1) seal();
    open = -1;
  }

  function appendText(text: string) {
    closePending();
    const last = blocks[blocks.length - 1];
    if (last?.type === 'markdown') last.data = (last.data || '') + text;
    else blocks.push({ type: 'markdown', data: text });
  }

  function appendThinking(text: string) {
    const block = blocks[open];
    if (block?.type === 'thinking' && block.status === 'pending') {
      blocks[open] = { ...block, data: { ...block.data, text: (block.data?.text || '') + text } };
      return;
    }
    open = blocks.length;
    blocks.push({
      type: 'thinking', status: 'pending', collapsed: true, data: { title: '思考中...', text },
    });
  }

  return (type: string, payload: Payload) => {
    if (type === 'turn_start') {
      closePending();
      turns += 1;
      const value = payload.turn;
      const turn = typeof value === 'number' && !Number.isNaN(value) ? value : Number(value) || turns;
      blocks.push({ type, data: { ...payload, turn }, expanded: true });
      return true;
    }
    if (type === 'text' || type === 'thinking') {
      const text = typeof payload.content === 'string' ? payload.content : payload.delta;
      if (typeof text !== 'string' || !text) return false;
      if (type === 'text') appendText(text);
      else appendThinking(text);
      return true;
    }
    return applyStreamBlock(blocks, type, payload, closePending);
  };
}
