import { defineComponent } from 'vue';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Chat from './Chat.vue';

const { cancelChatMock, getModelsMock } = vi.hoisted(() => ({
  cancelChatMock: vi.fn().mockResolvedValue(undefined),
  getModelsMock: vi.fn().mockResolvedValue({ models: [{ id: 'local', name: '本地模型' }] }),
}));

vi.mock('@/service/ai', () => ({
  default: {
    cancelChat: cancelChatMock,
    getModels: getModelsMock,
    getSuggestedQuestions: vi.fn().mockResolvedValue({ questions: [] }),
  },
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
  props: ['modelValue', 'sendDisabled'],
  emits: ['send', 'stop', 'update:modelValue'],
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
    await flushPromises();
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

  it.each(['unmount', 'project'])('aborts all active SSE requests and releases readers on %s', async (action) => {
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

    await flushPromises();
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

    if (action === 'unmount') {
      wrapper.unmount();
    } else {
      const scoped = wrapper.vm as unknown as {
        getVisibleSessionId(): string;
        resetForProject(): void;
        resumeSession(id: string): boolean;
      };
      scoped.resetForProject();
      expect(scoped.getVisibleSessionId()).toBe('');
      expect(scoped.resumeSession('session-1')).toBe(false);
      expect(scoped.resumeSession('session-2')).toBe(false);
    }
    await flushPromises();

    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(readers[0].cancel).toHaveBeenCalledOnce();
    expect(readers[1].cancel).toHaveBeenCalledOnce();
    expect(wrapper.emitted('session-finished')).toBeUndefined();
    if (action === 'project') wrapper.unmount();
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
    await flushPromises();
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
    await flushPromises();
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

describe('AI 模型可用性', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['empty', 'error', 'blank'])('模型状态 %s 时保留输入，重试成功后恢复发送', async (state) => {
    if (state === 'error') getModelsMock.mockRejectedValueOnce(new Error('offline'));
    else getModelsMock.mockResolvedValueOnce({ data: { models: state === 'blank' ? [{ id: ' ' }] : [] } });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = shallowMount(Chat, {
      global: {
        stubs: {
          TButton: { template: '<button><slot /></button>' },
          TChatList: { template: '<div><slot name="footer" /></div>' },
          TChatSender: TChatSenderStub,
          TOption: true,
          TSelect: true,
        },
      },
    });
    try {
      const sender = wrapper.findComponent(TChatSenderStub);
      expect(sender.props('sendDisabled')).toBe(true);
      sender.vm.$emit('update:modelValue', '保留的草稿');
      sender.vm.$emit('send', '保留的草稿');
      await flushPromises();
      expect(wrapper.text()).toContain(state === 'error' ? '模型列表加载失败' : '尚未配置可用模型');
      sender.vm.$emit('send', '保留的草稿');
      await flushPromises();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(sender.props('sendDisabled')).toBe(true);
      expect(sender.props('modelValue')).toBe('保留的草稿');
      expect(wrapper.emitted('session-placeholder')).toBeUndefined();
      await wrapper.get('.model-notice button').trigger('click');
      await flushPromises();
      expect(wrapper.find('.model-notice').exists()).toBe(false);
      expect(sender.props('sendDisabled')).toBe(false);
      expect(sender.props('modelValue')).toBe('保留的草稿');
    } finally {
      wrapper.unmount();
    }
  });
});
