// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createStreamWriter } from './streamBlocks';

describe('per-session event handling', () => {
  it('handles both delta formats and closes each open block once per turn', () => {
    const blocks: any[] = [];
    const seal = vi.fn();
    const write = createStreamWriter(blocks, seal);
    write('turn_start', {});
    write('thinking', { content: 'a' });
    write('thinking', { delta: 'b' });
    write('text', { delta: 'part 1' });
    write('text', { content: ' and 2' });
    write('turn_start', {});
    write('thinking', { content: 'c' });
    write('text', { delta: 'part 3' });
    expect(seal).toHaveBeenCalledTimes(2);
    expect(blocks.map((item) => item.data?.turn || item.data.text || item.data))
      .toEqual([1, 'ab', 'part 1 and 2', 2, 'c', 'part 3']);
    expect(write('text', { content: '' })).toBe(false);
    expect(write('metrics', {})).toBe(false);
  });

  it('keeps separate stream buffers, including delayed notifications', () => {
    const first: any[] = [];
    const second: any[] = [];
    const a = createStreamWriter(first, vi.fn());
    const b = createStreamWriter(second, vi.fn());
    a('text', { delta: 'first' });
    b('text', { delta: 'second' });
    a('error', { message: 'timeout' });
    expect(first[1]).toMatchObject({ type: 'sse_error', data: { message: 'timeout' } });
    expect(second).toEqual([{ type: 'markdown', data: 'second' }]);
  });

  it('does not apply an unknown result to the newest call even with the same name', () => {
    const blocks: any[] = [];
    const write = createStreamWriter(blocks, vi.fn());
    write('tool_call', { id: 'A', name: 'lookup' });
    write('tool_call', { id: 'B', name: 'lookup' });
    write('tool_result', { tool_call_id: 'unknown', name: 'lookup', result: 'late' });
    write('tool_result', { tool_call_id: 'A', name: 'lookup', result: 'first' });
    expect(blocks[0].data.result.result).toBe('first');
    expect(blocks[1].data.result).toBeUndefined();
    expect(blocks[2]).toMatchObject({ type: 'tool_result', data: { result: 'late' } });
  });

  it('applies step updates to the correct plan, preserving the original event and latest todo list', () => {
    const blocks: any[] = [];
    const write = createStreamWriter(blocks, vi.fn());
    const plan = { plan_id: 'p', steps: [{ id: 's', title: 'Prepare' }] };
    const ref = { plan_id: 'p', step_id: 's' };
    write('plan', plan);
    expect(write('step_update', { ...ref, plan_id: 'another' })).toBe(false);
    write('step_start', ref);
    write('step_update', { ...ref, progress: 50 });
    write('step_done', { ...ref, result: 'ok' });
    write('step_start', { ...ref, step_id: 'new' });
    write('todo_update', { count: 1 });
    write('todo_update', { count: 2 });
    expect(plan.steps).toEqual([{ id: 's', title: 'Prepare' }]);
    expect(blocks[0].data.steps[0]).toMatchObject({ status: 'completed', progress: 50, result: 'ok' });
    expect(blocks[0].data.steps[1]).toMatchObject({ status: 'running', id: 'new' });
    expect(blocks[1]).toMatchObject({ type: 'todo_update', data: { count: 2 } });
    expect(blocks).toHaveLength(2);
  });
});
