import { defineComponent } from 'vue';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Chat from './Chat.vue';

const { cancelChatMock } = vi.hoisted(() => ({
  cancelChatMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue')>()),
  onMounted: vi.fn(),
}));

vi.mock('@/service/ai', () => ({
  default: { cancelChat: cancelChatMock },
  AI_CHAT_STREAM_URL: '/api/v2/ai/chat',
  buildAiAuthHeaders: () => ({}),
  // vitest v4 对 mock 未声明的导出直接抛错，组件新增引用必须同步补齐
  AI_FETCH_CREDENTIALS: 'same-origin',
}));

vi.mock('@/pages/ai/utils/ChatToast', () => ({
  ChatToast: {
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('@/pages/ai/components/ChatAssistantChunkSegments.vue', () => ({
  default: { template: '<div />' },
}));

const TChatSenderStub = defineComponent({
  name: 'TChatSender',
  emits: ['send', 'stop'],
  template: '<div />',
});

describe('AI chat stream cleanup', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('binds concurrent pending sessions to their original keys after switching away', async () => {
    const pending = [Promise.withResolvers<ReadableStreamReadResult<Uint8Array>>(),
      Promise.withResolvers<ReadableStreamReadResult<Uint8Array>>()];
    const readers = pending.map((message) => ({
      cancel: vi.fn().mockResolvedValue(undefined),
      read: vi.fn().mockReturnValueOnce(message.promise).mockResolvedValue({ done: true, value: undefined }),
    }));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, body: { getReader: () => readers[0] } })
      .mockResolvedValueOnce({ ok: true, body: { getReader: () => readers[1] } });
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = shallowMount(Chat, {
      global: {
        stubs: {
          TButton: true,
          TChatList: { template: '<div><slot name="footer" /></div>' },
          TChatSender: TChatSenderStub,
          TOption: true,
          TSelect: true,
        },
      },
    });
    try {
      const chat = wrapper.vm as unknown as {
        doNewChat(): void;
        getVisibleSessionId(): string;
        resumeSession(id: string): boolean;
      };
      const send = async (text: string) => {
        wrapper.findComponent(TChatSenderStub).vm.$emit('send', text);
        await flushPromises();
      };
      await send('one');
      chat.doNewChat();
      await send('two');
      const keys = wrapper.emitted<[{ clientKey: string }]>('session-placeholder')!.map(([item]) => item.clientKey);
      expect(new Set(keys).size).toBe(2);
      expect(chat.resumeSession(keys[0])).toBe(true);
      expect(chat.getVisibleSessionId()).toBe(keys[0]);
      expect(chat.resumeSession(keys[1])).toBe(true);
      expect(chat.getVisibleSessionId()).toBe(keys[1]);
      const first = 'event: data\ndata: {"session_id":"one"}\n\nevent: text\ndata: {"delta":"background"}\n\n';
      const second = 'event: text\ndata: {"delta":"foreground"}\nevent: data\ndata: {"session_id":"two"}\n';
      pending[0].resolve({ done: false, value: new TextEncoder().encode(first) });
      await flushPromises();
      expect(chat.resumeSession(keys[0])).toBe(false);
      expect(chat.getVisibleSessionId()).toBe(keys[1]);
      pending[1].resolve({ done: false, value: new TextEncoder().encode(second) });
      await vi.waitFor(() => expect(wrapper.emitted('session-bound')).toEqual([
        [{ clientKey: keys[0], sessionId: 'one' }],
        [{ clientKey: keys[1], sessionId: 'two' }],
      ]));
      expect(chat.getVisibleSessionId()).toBe('two');
      expect(chat.resumeSession('one')).toBe(false);
      expect(chat.resumeSession('two')).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it('aborts all active SSE requests and releases their readers when unmounted', async () => {
    const createPendingReader = () => {
      let resolveRead!: (result: ReadableStreamReadResult<Uint8Array>) => void;
      const pendingRead = new Promise<ReadableStreamReadResult<Uint8Array>>((resolve) => {
        resolveRead = resolve;
      });
      return {
        cancel: vi.fn().mockImplementation(async () => {
          resolveRead({ done: true, value: undefined });
        }),
        read: vi.fn(() => pendingRead),
      };
    };
    const readers = [createPendingReader(), createPendingReader()];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, body: { getReader: () => readers[0] } })
      .mockResolvedValueOnce({ ok: true, body: { getReader: () => readers[1] } });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = shallowMount(Chat, {
      global: {
        stubs: {
          TButton: true,
          TChatList: { template: '<div><slot name="footer" /></div>' },
          TChatSender: TChatSenderStub,
          TOption: true,
          TSelect: true,
        },
      },
    });

    const chat = wrapper.vm as unknown as { loadSession: (id: string, data: unknown) => void };
    chat.loadSession('session-1', {});
    wrapper.findComponent(TChatSenderStub).vm.$emit('send', 'first');
    await flushPromises();
    chat.loadSession('session-2', {});
    wrapper.findComponent(TChatSenderStub).vm.$emit('send', 'second');
    await flushPromises();

    const signals = fetchMock.mock.calls.map((call) => call[1].signal as AbortSignal);
    expect(readers[0].read).toHaveBeenCalledOnce();
    expect(readers[1].read).toHaveBeenCalledOnce();
    expect(signals.every((signal) => !signal.aborted)).toBe(true);

    wrapper.unmount();
    await flushPromises();

    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(readers[0].cancel).toHaveBeenCalledOnce();
    expect(readers[1].cancel).toHaveBeenCalledOnce();
    expect(wrapper.emitted('session-finished')).toBeUndefined();
  });

  it('processes a final SSE event without a trailing newline at EOF', async () => {
    const encoder = new TextEncoder();
    let readOnce = false;
    const reader = {
      cancel: vi.fn().mockResolvedValue(undefined),
      read: vi.fn(async () => {
        if (readOnce) return { done: true, value: undefined };
        readOnce = true;
        return { done: false, value: encoder.encode('event: data\ndata: {"session_id":"s-stream-1"}') };
      }),
    };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, body: { getReader: () => reader } });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = shallowMount(Chat, {
      global: {
        stubs: {
          TButton: true,
          TChatList: { template: '<div><slot name="footer" /></div>' },
          TChatSender: TChatSenderStub,
          TOption: true,
          TSelect: true,
        },
      },
    });
    wrapper.findComponent(TChatSenderStub).vm.$emit('send', 'hello');

    await vi.waitFor(() => {
      expect(wrapper.emitted('session-finished')).toEqual([[{ sessionId: 's-stream-1' }]]);
    });
    wrapper.unmount();
  });

  it('stops only the stream that belongs to the visible session', async () => {
    const createPendingReader = () => ({
      cancel: vi.fn().mockResolvedValue(undefined),
      read: vi.fn(() => new Promise<ReadableStreamReadResult<Uint8Array>>(() => {})),
    });
    const readers = [createPendingReader(), createPendingReader()];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, body: { getReader: () => readers[0] } })
      .mockResolvedValueOnce({ ok: true, body: { getReader: () => readers[1] } });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = shallowMount(Chat, {
      global: {
        stubs: {
          TButton: true,
          TChatList: { template: '<div><slot name="footer" /></div>' },
          TChatSender: TChatSenderStub,
          TOption: true,
          TSelect: true,
        },
      },
    });
    const chat = wrapper.vm as unknown as { loadSession: (id: string, data: unknown) => void };

    chat.loadSession('session-1', {});
    wrapper.findComponent(TChatSenderStub).vm.$emit('send', 'first');
    await flushPromises();
    chat.loadSession('session-2', {});
    wrapper.findComponent(TChatSenderStub).vm.$emit('send', 'second');
    await flushPromises();

    chat.loadSession('session-1', {});
    wrapper.findComponent(TChatSenderStub).vm.$emit('stop');
    await flushPromises();

    const signals = fetchMock.mock.calls.map((call) => call[1].signal as AbortSignal);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    expect(cancelChatMock).toHaveBeenCalledWith({ session_id: 'session-1' });

    wrapper.unmount();
  });
});
