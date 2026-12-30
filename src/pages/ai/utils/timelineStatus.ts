import { diagnosisReview } from './diagnosisReview';
import { normalizeToolOutcome } from './toolResult';

type Status = 'loading' | 'success' | 'error' | 'warning' | 'review';
type TimelineEvent = { type: string; status?: string; data?: Record<string, any> };
type Step = { status?: string };

/** 计划中任意失败优先。没有执行中的步骤时，保留此前已完成的进度。 */
function planStatus(steps: Step[]): Status {
  if (steps.some(step => step.status === 'failed' || step.status === 'cancelled')) return 'error';
  if (steps.some(step => step.status === 'running')) return 'loading';
  return steps.some(step => step.status === 'completed') ? 'success' : 'loading';
}

/** 区分工具执行结果和报告复核状态，兼容历史独立结果及流式合并结果。 */
function toolStatus(event: TimelineEvent): Status {
  const { data } = event;
  const outcome = event.type === 'tool_call' ? data?.result : data;
  if (outcome == null) return 'loading';
  const { success, result } = normalizeToolOutcome(outcome);
  if (!success) return 'error';
  const review = diagnosisReview(data?.name, result);
  if (!review) return 'success';
  return review.warning ? 'warning' : 'review';
}

/** 对话时间线只显示与当前事件相符的图标。 */
export default function timelineStatus(event: TimelineEvent): Status {
  const data = event.data ?? {};
  switch (event.type) {
  case 'thinking':
    if (event.status === 'pending') return 'loading';
    if (event.status === 'error' || event.status === 'stop') return 'error';
    return 'success';
  case 'retrieval':
    if (data.status === 'searching') return 'loading';
    return data.status === 'found' ? 'success' : 'error';
  case 'tool_call':
  case 'tool_result':
    return toolStatus(event);
  case 'plan':
    return planStatus(data.steps ?? []);
  case 'todo_update':
    return (data.todos ?? []).every((item: Step) => item.status === 'completed') ? 'success' : 'loading';
  case 'sse_error':
    return 'error';
  default:
    return 'success';
  }
}
