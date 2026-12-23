import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiApi, aiLegacyApi } from './ai';

function streamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  let index = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () => {
          if (index >= chunks.length) return { done: true, value: undefined };
          const value = encoder.encode(chunks[index]);
          index += 1;
          return { done: false, value };
        },
      }),
    },
    text: async () => '',
  } as unknown as Response;
}

describe('AI SSE streaming', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('handles split chunks, trailing event without newline, and resets event type', async () => {
    const chunks = [
      'event: data\ndata: {"session_id":"s1"}\n\n',
      'event: text\ndata: {"delta":"你',
      '好"}\n\nevent: thin',
      'king\ndata: {"delta":"想"}\n\n',
      'event: tool_call\ndata: {"tool_name":"diag"}',
    ];
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(chunks)));
    const calls: string[] = [];
    await aiApi.chatStream(
      { messages: [{ role: 'user', content: 'hi' }], stream: true },
      {
        onSession: (id) => calls.push(`session:${id}`),
        onDelta: (delta) => calls.push(`delta:${delta}`),
        onThinking: (delta) => calls.push(`thinking:${delta}`),
        onTool: (name) => calls.push(`tool:${name}`),
        onError: (msg) => calls.push(`error:${msg}`),
      },
    );
    expect(calls).toEqual([
      'session:s1',
      'delta:你好',
      'thinking:想',
      'tool:diag',
    ]);
  });

  it('resolves and reports error when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    const errors: string[] = [];
    await aiApi.chatStream(
      { messages: [{ role: 'user', content: 'hi' }], stream: true },
      { onDelta: () => {}, onError: (msg) => errors.push(msg) },
    );
    expect(errors).toEqual(['network down']);
  });

  it('legacy stream flushes trailing event without newline', async () => {
    const chunks = [
      'event: session\ndata: {"session_id":7}\n\n',
      'event: text\ndata: {"delta":"tail"}',
    ];
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse(chunks)));
    const deltas: string[] = [];
    let sessionId = 0;
    await aiLegacyApi.chatStream(
      { session_id: 7, message: 'hi' },
      { onSession: (id) => { sessionId = id; }, onDelta: (d) => deltas.push(d) },
    );
    expect(sessionId).toBe(7);
    expect(deltas).toEqual(['tail']);
  });
});
