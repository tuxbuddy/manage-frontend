// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import readTextStream from './readTextStream';

describe('readTextStream', () => {
  it('中文和表情跨字节分片时只解码一次，结束后释放读取锁', async () => {
    const input = '第一行\n第二行🌳';
    const bytes = new TextEncoder().encode(input);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        bytes.forEach((value) => controller.enqueue(Uint8Array.of(value)));
        controller.close();
      },
    });
    let text = '';
    let finishes = 0;
    await readTextStream(stream.getReader(), (part, done) => {
      text += part;
      if (done) finishes += 1;
    });
    expect(text).toBe(input);
    expect(finishes).toBe(1);
    expect(stream.locked).toBe(false);
  });

  it('读取期间被中止，不派发迟到的数据或继续读取', async () => {
    const controller = new AbortController();
    const pending = Promise.withResolvers<ReadableStreamReadResult<Uint8Array>>();
    const reader = { read: vi.fn(() => pending.promise), releaseLock: vi.fn() };
    const handler = vi.fn();
    const finished = readTextStream(reader as unknown as ReadableStreamDefaultReader<Uint8Array>, handler, controller.signal);
    controller.abort();
    pending.resolve({ value: Uint8Array.of(42), done: false });
    await finished;
    expect(handler).not.toHaveBeenCalled();
    expect(reader.read).toHaveBeenCalledOnce();
    expect(reader.releaseLock).toHaveBeenCalledOnce();
  });

  it('读取异常传递给调用方并释放读取锁', async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('connection lost'));
      },
    });
    await expect(readTextStream(stream.getReader(), vi.fn())).rejects.toThrow('connection lost');
    expect(stream.locked).toBe(false);
  });
});
