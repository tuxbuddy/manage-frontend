import { describe, expect, it } from 'vitest';
import timelineStatus from './timelineStatus';

const name = 'manage_get_diagnosis_session';

describe('对话时间线的状态图标', () => {
  it.each([
    ['conflict', 'warning'],
    ['blocked', 'warning'],
    ['invalid', 'warning'],
    ['pending', 'review'],
    ['unverified', 'review'],
  ])('诊断 %s 的实时与历史图标一致', (state, want) => {
    const result = JSON.stringify({ status: 'success', diagnosis_review: state });
    const outcome = { success: true, result };
    expect(timelineStatus({ type: 'tool_result', data: { name, ...outcome } })).toBe(want);
    expect(timelineStatus({ type: 'tool_call', data: { name, result: outcome } })).toBe(want);
  });

  it('等待、失败和其他工具成功有独立图标', () => {
    expect(timelineStatus({ type: 'tool_call', data: { name } })).toBe('loading');
    expect(timelineStatus({ type: 'tool_result', data: { name, denied: true } })).toBe('error');
    expect(timelineStatus({ type: 'tool_result', data: { name: 'manage_search', result: 'ok' } })).toBe('success');
  });

  it.each([
    [[], 'loading'],
    [['completed'], 'success'],
    [['completed', 'queued'], 'success'],
    [['completed', 'running'], 'loading'],
    [['completed', 'cancelled'], 'error'],
    [['running', 'failed'], 'error'],
  ] as [string[], string][])('原计划步骤 %j', (states, want) => {
    const steps = states.map(status => ({ status }));
    expect(timelineStatus({ type: 'plan', data: { steps } })).toBe(want);
  });

  it('思考、检索、待办和错误保留既有状态', () => {
    expect(timelineStatus({ type: 'thinking', status: 'stop' })).toBe('error');
    expect(timelineStatus({ type: 'retrieval', data: { status: 'found' } })).toBe('success');
    expect(timelineStatus({ type: 'todo_update', data: { todos: [{ status: 'in_progress' }] } })).toBe('loading');
    expect(timelineStatus({ type: 'sse_error' })).toBe('error');
  });
});
