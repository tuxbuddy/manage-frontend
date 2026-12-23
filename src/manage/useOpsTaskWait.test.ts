import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { opsApi, type OpsTask } from '@/manage/api';
import useOpsTaskWait from './useOpsTaskWait';

vi.mock('@/manage/api', () => ({ opsApi: { get: vi.fn() } }));

const task = { id: 8, status: 'running' } as OpsTask;

function setup() {
  const wrapper = mount(defineComponent({
    setup: useOpsTaskWait,
    render: () => null,
  }));
  return { wrapper, wait: wrapper.vm.waitForTask };
}

describe('插件任务轮询', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(['success', 'failed', 'partial_success', 'canceled'])('中途失败后仍能等到终态 %s', async (status) => {
    const { wrapper, wait } = setup();
    const result = { ...task, status };
    vi.mocked(opsApi.get).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ task: result });
    const pending = wait(task);
    await vi.advanceTimersByTimeAsync(1999);
    expect(opsApi.get).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2001);
    expect(await pending).toEqual(result);
    expect(opsApi.get).toHaveBeenCalledTimes(2);
    expect(opsApi.get).toHaveBeenCalledWith(task.id);
    expect(vi.getTimerCount()).toBe(0);
    wrapper.unmount();
  });

  it('没有任务时立即返回，持续运行时最多查询二十次', async () => {
    const { wrapper, wait } = setup();
    expect(await wait()).toBeNull();
    vi.mocked(opsApi.get).mockResolvedValue({ task });
    const pending = wait(task);
    await vi.advanceTimersByTimeAsync(40000);
    expect(await pending).toBeNull();
    expect(opsApi.get).toHaveBeenCalledTimes(20);
    expect(vi.getTimerCount()).toBe(0);
    wrapper.unmount();
  });

  it('卸载时立即清除等待计时器', async () => {
    const { wrapper, wait } = setup();
    const pending = wait(task);
    wrapper.unmount();
    expect(await pending).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(opsApi.get).not.toHaveBeenCalled();
  });

  it('上一轮尚未返回时不发起第二次请求，卸载后丢弃迟到的结果', async () => {
    const { wrapper, wait } = setup();
    const response = Promise.withResolvers<{ task: OpsTask }>();
    vi.mocked(opsApi.get).mockReturnValueOnce(response.promise);
    const pending = wait(task);
    await vi.advanceTimersByTimeAsync(10000);
    expect(opsApi.get).toHaveBeenCalledOnce();
    wrapper.unmount();
    response.resolve({ task: { ...task, status: 'success' } });
    expect(await pending).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
