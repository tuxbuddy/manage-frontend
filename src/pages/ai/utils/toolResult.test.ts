import { describe, expect, it } from 'vitest';
import { applyToolResult, normalizeToolOutcome, toolCallKey, toolErrorText } from './toolResult';

describe('toolResult 归一', () => {
  it('新字段：success/result 直读', () => {
    const outcome = normalizeToolOutcome({ success: true, result: '{"ok":true}', content: '{"ok":true}' });
    expect(outcome).toEqual({ success: true, result: '{"ok":true}', error: '' });
  });

  it('只有旧字段时按 error(bool)/content 反推，不产生 "false" 文案', () => {
    const outcome = normalizeToolOutcome({ error: false, content: '3 hosts' });
    expect(outcome.success).toBe(true);
    expect(outcome.result).toBe('3 hosts');
    expect(outcome.error).toBe('');
  });

  it('失败：error 布尔 + error_message 给可读原因', () => {
    const outcome = normalizeToolOutcome({ error: true, error_message: 'upstream 502' });
    expect(outcome.success).toBe(false);
    expect(outcome.error).toBe('upstream 502');
  });

  it('策略拒绝按失败展示', () => {
    const outcome = normalizeToolOutcome({ denied: true, result: '被拒绝', reason: 'mode=readonly' });
    expect(outcome.success).toBe(false);
    expect(outcome.error).toBe('调用失败：mode=readonly');
  });

  it('error 为字符串时不渲染成 boolean', () => {
    expect(toolErrorText({ error: 'timeout' })).toBe('timeout');
  });
});

describe('applyToolResult 合并', () => {
  const call = (id: string): any => ({ type: 'tool_call', data: { id, name: 'n', arguments: {} } });

  it('按 tool_call_id 精确匹配，多个工具并发不串位', () => {
    const blocks = [call('a'), call('b')];
    expect(applyToolResult(blocks, { tool_call_id: 'a', success: true, result: 'A' })).toBe(true);
    expect((blocks[0].data?.result as { result: string }).result).toBe('A');
    expect(blocks[1].data?.result).toBeUndefined();
  });

  it('兼容只有 id 的旧事件', () => {
    const blocks = [call('a')];
    expect(applyToolResult(blocks, { id: 'a', error: false, content: 'A' })).toBe(true);
    expect(toolCallKey(blocks[0].data)).toBe('a');
  });

  it('无 id 时回落到最近一条没有结果的调用', () => {
    const blocks = [call('a'), call('b')];
    expect(applyToolResult(blocks, { success: true, result: 'B' })).toBe(true);
    expect(blocks[0].data?.result).toBeUndefined();
    expect(blocks[1].data?.result).toBeTruthy();
  });

  it('全部调用都已有结果时返回 false，由调用方插入独立块', () => {
    const blocks = [call('a')];
    applyToolResult(blocks, { id: 'a', success: true, result: 'A' });
    expect(applyToolResult(blocks, { success: true, result: 'A2' })).toBe(false);
  });
});
