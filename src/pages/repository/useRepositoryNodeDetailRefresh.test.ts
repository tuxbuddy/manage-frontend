import { mount } from '@vue/test-utils';
import { defineComponent, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import useRepositoryNodeDetailRefresh from './useRepositoryNodeDetailRefresh';

afterEach(() => { vi.useRealTimers(); });

describe('node detail refresh lifecycle', () => {
  it('refreshes active tasks until their terminal result clears the running state', async () => {
    vi.useFakeTimers();
    const enabled = ref(true);
    const refresh = vi.fn(async () => { enabled.value = false; });
    const wrapper = mount(defineComponent({
      /** 构造抽屉刷新上下文，复用节点页面的活跃任务状态转换。 */
      setup() { useRepositoryNodeDetailRefresh(enabled, refresh); return () => null; },
    }));
    await vi.advanceTimersByTimeAsync(2000);
    await nextTick();
    expect(refresh).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6000);
    expect(refresh).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('does not overlap slow requests and stops after the drawer closes or unmounts', async () => {
    vi.useFakeTimers();
    const enabled = ref(true);
    /** 先确认没有启动其他刷新，再完成受控请求。 */
    let finish: () => void = () => {};
    const refresh = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const wrapper = mount(defineComponent({
      /** 挂载已打开的抽屉，由测试显式控制网络刷新何时完成。 */
      setup() { useRepositoryNodeDetailRefresh(enabled, refresh); return () => null; },
    }));
    await vi.advanceTimersByTimeAsync(8000);
    expect(refresh).toHaveBeenCalledTimes(1);
    enabled.value = false;
    await nextTick();
    finish();
    await vi.advanceTimersByTimeAsync(8000);
    expect(refresh).toHaveBeenCalledTimes(1);
    enabled.value = true;
    await nextTick();
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(8000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
