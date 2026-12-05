import { flushPromises, shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Message from './message.vue';

const { errorMock, feedbackMock } = vi.hoisted(() => ({
  errorMock: vi.fn(),
  feedbackMock: vi.fn(),
}));

vi.mock('@/service/index', () => ({
  monitorApi: {
    feedback: feedbackMock,
  },
}));

vi.mock('tdesign-vue-next', () => ({
  MessagePlugin: {
    error: errorMock,
    success: vi.fn(),
  },
}));

vi.mock('./result.vue', () => ({
  default: {
    name: 'MessageResult',
    emits: ['feedback'],
    template: '<button @click="$emit(\'feedback\', -1)">feedback</button>',
  },
}));

describe('monitor agent feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the error msg when feedback fails', async () => {
    feedbackMock.mockRejectedValue({ msg: '反馈提交失败' });
    const wrapper = shallowMount(Message, {
      props: {
        dataList: [{ session_id: 'session-1', task_count: 1, payload: {} }],
        index: 2,
        roundLast: 2,
        taskId: 'task-1',
      },
      global: {
        stubs: {
          TImageViewer: true,
        },
      },
    });

    wrapper.findComponent({ name: 'MessageResult' }).vm.$emit('feedback', -1);
    await flushPromises();

    expect(errorMock).toHaveBeenCalledWith('反馈提交失败');
  });

  it('shows a generic error when feedback fails without a msg', async () => {
    feedbackMock.mockRejectedValue(new Error());
    const wrapper = shallowMount(Message, {
      props: {
        dataList: [{ session_id: 'session-1', task_count: 1, payload: {} }],
        index: 2,
        roundLast: 2,
        taskId: 'task-1',
      },
      global: {
        stubs: {
          TImageViewer: true,
        },
      },
    });

    wrapper.findComponent({ name: 'MessageResult' }).vm.$emit('feedback', -1);
    await flushPromises();

    expect(errorMock).toHaveBeenCalledWith('反馈失败');
  });
});
