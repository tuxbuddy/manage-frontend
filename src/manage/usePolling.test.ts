// usePolling 行为回归（issue #23 / #25）：
// 覆盖 in-flight 守卫、失败指数退避、maxFailures 熔断、可见性暂停与补拉、
// 返回 false 停轮询、interval 函数自适应。
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { computeBackoffDelay, usePolling } from './usePolling';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
}

describe('computeBackoffDelay', () => {
  it('指数退避并封顶', () => {
    expect(computeBackoffDelay(1, 1000, 30000)).toBeGreaterThanOrEqual(1000);
    expect(computeBackoffDelay(1, 1000, 30000)).toBeLessThan(1250);
    expect(computeBackoffDelay(3, 1000, 30000)).toBeGreaterThanOrEqual(4000);
    expect(computeBackoffDelay(3, 1000, 30000)).toBeLessThan(4250);
    // 封顶：第 10 次也不会超过 max + 抖动
    expect(computeBackoffDelay(10, 1000, 5000)).toBeLessThan(5250);
    expect(computeBackoffDelay(10, 1000, 5000)).toBeGreaterThanOrEqual(5000);
  });
});

describe('usePolling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHidden(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    setHidden(false);
  });

  it('start 后立即执行首轮并按间隔继续', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 100 });
    poller.start();
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(3);
    poller.dispose();
  });

  it('immediate: false 时首轮按间隔排程', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 100, immediate: false });
    poller.start();
    expect(fn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(1);
    poller.dispose();
  });

  it('in-flight 守卫：上一轮未完成时跳过 tick，完成后恢复排程', async () => {
    let resolveFn!: () => void;
    const fn = vi.fn().mockImplementation(() => new Promise<void>((resolve) => { resolveFn = resolve; }));
    const poller = usePolling(fn, { interval: 50 });
    poller.start();
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    // fn 迟迟未返回，期间的 tick 全部跳过，不产生重叠请求
    expect(fn).toHaveBeenCalledTimes(1);
    resolveFn();
    await vi.advanceTimersByTimeAsync(50);
    expect(fn).toHaveBeenCalledTimes(2);
    poller.dispose();
  });

  it('失败后指数退避重试，成功后恢复常规间隔并清除重试态', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 1000, backoffBase: 1000, backoffMax: 8000 });
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.retrying.value).toBe(true);
    // 第 1 次失败 → 约 1s（+抖动）后重试
    await vi.advanceTimersByTimeAsync(1300);
    expect(fn).toHaveBeenCalledTimes(2);
    // 第 2 次失败 → 约 2s（+抖动）后重试
    await vi.advanceTimersByTimeAsync(2300);
    expect(fn).toHaveBeenCalledTimes(3);
    // 第 3 次成功 → retrying 复位、failures 清零，恢复 1s 间隔
    expect(poller.retrying.value).toBe(false);
    expect(poller.failures.value).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).toHaveBeenCalledTimes(4);
    poller.dispose();
  });

  it('连续失败达到 maxFailures 后停止轮询并触发 onExhausted', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('boom'));
    const onExhausted = vi.fn();
    const poller = usePolling(fn, {
      interval: 1000,
      backoffBase: 1000,
      backoffMax: 1000,
      maxFailures: 3,
      onExhausted,
    });
    poller.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(poller.exhausted.value).toBe(true);
    expect(onExhausted).toHaveBeenCalledTimes(1);
    const calls = fn.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30000);
    expect(fn.mock.calls.length).toBe(calls);
    // exhausted 后可重新 start 恢复
    poller.start();
    expect(poller.exhausted.value).toBe(false);
    expect(fn.mock.calls.length).toBe(calls + 1);
    poller.dispose();
  });

  it('隐藏标签页暂停轮询（零请求），恢复可见立即补拉', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 100 });
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(1);
    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(2);
    poller.dispose();
  });

  it('stop 后不再继续轮询', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 100 });
    poller.start();
    poller.stop();
    await vi.advanceTimersByTimeAsync(1000);
    // 仅保留 start 触发的首轮，后续不再排程
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stop 后在途请求失败不再回写失败态或触发 onExhausted', async () => {
    let rejectFn!: (err: Error) => void;
    const fn = vi.fn().mockImplementation(
      () => new Promise<void>((_, reject) => { rejectFn = reject; }),
    );
    const onExhausted = vi.fn();
    const poller = usePolling(fn, { interval: 100, maxFailures: 1, onExhausted });
    poller.start();
    expect(fn).toHaveBeenCalledTimes(1);

    poller.stop();
    rejectFn(new Error('late failure'));
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.failures.value).toBe(0);
    expect(poller.retrying.value).toBe(false);
    expect(poller.exhausted.value).toBe(false);
    expect(onExhausted).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    poller.dispose();
  });

  it('dispose 后 start 为 no-op 且不再响应可见性变化', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 100 });
    poller.dispose();
    poller.start();
    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).not.toHaveBeenCalled();
  });

  it('轮询体返回 false 时停止轮询', async () => {
    const fn = vi.fn().mockResolvedValue(false);
    const poller = usePolling(fn, { interval: 100 });
    poller.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(fn).toHaveBeenCalledTimes(1);
    poller.dispose();
  });

  it('interval 传函数时按轮次状态自适应', async () => {
    let mode = 'fast';
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: () => (mode === 'fast' ? 100 : 500) });
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(1);
    mode = 'slow';
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(400);
    expect(fn).toHaveBeenCalledTimes(3);
    poller.dispose();
  });

  it('pollNow 立即补拉一轮且不打乱后续节奏', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 1000 });
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(1);
    poller.pollNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fn).toHaveBeenCalledTimes(3);
    poller.dispose();
  });

  it('重复 start 为 no-op，不重置已排程的轮次', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const poller = usePolling(fn, { interval: 100, immediate: false });
    poller.start();
    poller.start();
    await vi.advanceTimersByTimeAsync(100);
    expect(fn).toHaveBeenCalledTimes(1);
    poller.dispose();
  });
});
