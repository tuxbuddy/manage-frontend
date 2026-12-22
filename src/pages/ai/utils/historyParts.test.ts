// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { convertAssistantPartsToContent, mergeToolMessagesIntoAssistant } from './historyParts';

const request = (id: string) => ({ role: 'assistant', parts: [{ id, name: 'lookup', arguments: { id } }] });
const result = (id: string, value: string) => ({
  role: 'tool', content: value, extra: JSON.stringify({ tool_call_id: id, name: 'lookup' }),
});

describe('history tool pairing', () => {
  it('pairs out-of-order replies by ID across calls with the same name and preserves the cached input', () => {
    const data = [request('A'), request('B'), result('A', 'first'), result('B', 'second')];
    const original = JSON.stringify(data);
    const merged = mergeToolMessagesIntoAssistant(data);
    expect(merged).toHaveLength(2);
    expect(merged[0].parts[1]).toMatchObject({ tool_call_id: 'A', result: 'first' });
    expect(merged[1].parts[1]).toMatchObject({ tool_call_id: 'B', result: 'second' });
    expect(mergeToolMessagesIntoAssistant(data)).toEqual(merged);
    expect(JSON.stringify(data)).toBe(original);
  });

  it('keeps unknown and unparseable results separate instead of assigning them to unrelated calls', () => {
    const invalid = ['{', 'null', '[]'].map((extra) => ({ role: 'tool', extra, content: 'raw' }));
    const data = [request('active'), result('unrelated', 'unmatched'), ...invalid];
    expect(mergeToolMessagesIntoAssistant(data)).toEqual(data);
  });

  it('retains old calls without IDs and does not reuse an already completed call', () => {
    const legacy = { role: 'assistant', parts: [{ name: 'lookup', arguments: {} }] };
    const output = mergeToolMessagesIntoAssistant([legacy, result('A', 'first'), result('A', 'duplicate')]);
    expect(output).toHaveLength(2);
    expect(output[0].parts[1].result).toBe('first');
    expect(output[1].content).toBe('duplicate');
    expect(convertAssistantPartsToContent(output[0].parts)[0].data)
      .toMatchObject({ result: { success: true, result: 'first' } });
  });

  it('keeps rejected confirmations locked and shows that the call was not run', () => {
    const output = mergeToolMessagesIntoAssistant([
      request('A'),
      { role: 'tool', content: '', extra: { tool_call_id: 'A', approved: false } },
    ]);
    const blocks = convertAssistantPartsToContent([...output[0].parts, { type: 'user_confirm', approved: false }]);
    expect(blocks[0].data).toMatchObject({ result: { error: '用户拒绝执行', success: false } });
    expect(blocks[1].data).toMatchObject({ confirm_submitted: true, selected_display: '取消' });
  });

  it('handles embedded results, structured content, missing IDs and unmatched replies', () => {
    const blocks = convertAssistantPartsToContent([
      { type: 'tool_call', name: 'lookup', tool_call_id: 'one', args: { x: 2 } },
      { type: 'tool_call', name: 'lookup', id: 'two' },
      { type: 'tool_result', tool_call_id: 'one', result: { ok: true } },
      { type: 'tool_result', id: 'two', content: 'second' },
      { type: 'tool_result', tool_call_id: 'missing', result: 'unmatched' },
    ]);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].data).toMatchObject({ arguments: { x: 2 }, result: { result: '{"ok":true}' } });
    expect(blocks[1].data).toMatchObject({ result: { result: 'second' } });
    expect(blocks[2].type).toBe('tool_result');
  });

  it('preserves turn boundaries, metadata, collapsed cards and adjacent text', () => {
    const blocks = convertAssistantPartsToContent([
      { type: 'turn_start', data: { turn: 6, agent_name: ' agent ' } },
      { type: 'text', content: 'a' }, { type: 'metrics' }, { type: 'text', content: 'b' },
      { type: 'turn_start' }, { type: 'retrieval' }, { type: 'plan' },
    ], 'fallback');
    expect(blocks[0].data).toEqual({ turn: 6, agent_name: 'agent' });
    expect(blocks[1]).toEqual({ type: 'markdown', data: 'ab' });
    expect(blocks[2].data).toEqual({ turn: 2, agent_name: 'fallback' });
    expect(blocks[3].expanded).toBe(false);
    expect(blocks[4].expanded).toBe(true);
    expect(convertAssistantPartsToContent([])).toEqual([{ type: 'markdown', data: '' }]);
  });
});
