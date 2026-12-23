// ==================== 页面轮询统一工具 ====================
//
// 收敛 manage 页面各自手写的 setInterval/setTimeout 轮询（issue #23 / #25）：
//   - in-flight 守卫：上一轮未完成时跳过本轮 tick，避免请求重叠堆积；
//   - 失败指数退避：base*2^(n-1) 封顶 max 并加抖动，成功后恢复常规间隔——
//     此前多数调用点一次网络抖动/401 续期就 clearInterval 永久停轮询；
//   - document.hidden 暂停：隐藏标签页零请求，重新可见立即补拉一轮；
//   - 卸载清理：setup 中创建的实例随组件卸载自动 dispose；
//   - 轮询体返回 false 或连续失败达 maxFailures 时停止（exhausted 置位）。
import { getCurrentInstance, onUnmounted, ref, type Ref } from 'vue';

export interface UsePollingOptions {
  /** 常规轮询间隔（毫秒）；传函数可按轮次状态自适应（如空闲降频） */
  interval: number | (() => number);
  /** 失败退避基数（毫秒），默认 1000 */
  backoffBase?: number;
  /** 退避上限（毫秒），默认 30000 */
  backoffMax?: number;
  /** 连续失败上限：达到后停止轮询并置 exhausted；不传则一直退避重试 */
  maxFailures?: number;
  /** start() 是否立即执行一轮，默认 true */
  immediate?: boolean;
  /** 连续失败达到上限停止时的回调 */
  onExhausted?: () => void;
}

/** 第 failures 次连续失败的退避延迟：base*2^(n-1) 封顶 max，加 0~250ms 抖动错峰 */
export function computeBackoffDelay(failures: number, base: number, max: number): number {
  const raw = base * 2 ** Math.max(0, Math.min(failures - 1, 16));
  return Math.min(raw, max) + Math.random() * 250;
}

export interface PollingController {
  start: () => void;
  stop: () => void;
  /** 立即补拉一轮（发送命令后刷新输出等场景）；隐藏或进行中时为 no-op */
  pollNow: () => void;
  /** 退避重试中（用于「连接中断，重试中」提示） */
  retrying: Ref<boolean>;
  /** 连续失败达到上限已停止自动重试 */
  exhausted: Ref<boolean>;
  /** 当前连续失败次数 */
  failures: Ref<number>;
  /** 彻底清理（移除可见性监听），组件卸载时已自动调用 */
  dispose: () => void;
}

export function usePolling(fn: () => Promise<unknown> | unknown, options: UsePollingOptions): PollingController {
  const retrying = ref(false);
  const exhausted = ref(false);
  const failures = ref(0);

  const backoffBase = options.backoffBase ?? 1000;
  const backoffMax = options.backoffMax ?? 30000;

  let timer: number | undefined;
  let inFlight = false;
  let running = false;
  let pausedByHidden = false;
  let disposed = false;
  // 每次 start/stop 递增；在途请求返回后若代际已变则丢弃结果，避免停止后
  // 仍回写失败态甚至触发 onExhausted。
  let generation = 0;

  function clearTimer() {
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timer = undefined;
    }
  }

  function schedule(delay: number, callback: () => void) {
    if (disposed || !running) return;
    clearTimer();
    timer = window.setTimeout(() => {
      timer = undefined;
      callback();
    }, delay);
  }

  function normalDelay(): number {
    return typeof options.interval === 'function' ? options.interval() : options.interval;
  }

  let removeVisibilityListener: (() => void) | undefined;

  function stop() {
    running = false;
    generation += 1;
    pausedByHidden = false;
    clearTimer();
    removeVisibilityListener?.();
    removeVisibilityListener = undefined;
  }

  async function tick() {
    if (disposed || !running) return;
    if (document.hidden) {
      // 隐藏标签页零请求；恢复可见由可见性监听立即补拉
      pausedByHidden = true;
      return;
    }
    if (inFlight) {
      // in-flight 守卫：本轮跳过，按常规间隔再试
      schedule(normalDelay(), tick);
      return;
    }
    inFlight = true;
    const run = generation;
    let stopRequested = false;
    try {
      const result = await fn();
      if (run !== generation) return;
      if (result === false) stopRequested = true;
      failures.value = 0;
      retrying.value = false;
    } catch {
      if (run !== generation) return;
      // 错误上报由轮询体自行决定；这里只负责退避重试
      failures.value += 1;
      retrying.value = true;
    } finally {
      inFlight = false;
    }
    if (disposed || !running || run !== generation) return;
    if (stopRequested) {
      stop();
      return;
    }
    if (options.maxFailures && failures.value >= options.maxFailures) {
      retrying.value = false;
      exhausted.value = true;
      stop();
      options.onExhausted?.();
      return;
    }
    if (failures.value > 0) {
      schedule(computeBackoffDelay(failures.value, backoffBase, backoffMax), tick);
      return;
    }
    schedule(normalDelay(), tick);
  }

  function handleVisibility() {
    if (disposed || !running) return;
    if (document.hidden) {
      clearTimer();
      pausedByHidden = true;
      return;
    }
    if (!pausedByHidden) return;
    pausedByHidden = false;
    clearTimer();
    tick();
  }

  function start() {
    if (disposed || running) return;
    running = true;
    generation += 1;
    pausedByHidden = false;
    failures.value = 0;
    retrying.value = false;
    exhausted.value = false;
    document.addEventListener('visibilitychange', handleVisibility);
    removeVisibilityListener = () => document.removeEventListener('visibilitychange', handleVisibility);
    if (options.immediate === false) {
      schedule(normalDelay(), tick);
    } else {
      // 立即执行首轮（隐藏时会转入暂停态，恢复可见后补拉）
      tick();
    }
  }

  function pollNow() {
    if (disposed || !running || inFlight) return;
    if (document.hidden) {
      pausedByHidden = true;
      return;
    }
    clearTimer();
    tick();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
  }

  if (getCurrentInstance()) onUnmounted(dispose);

  return { start, stop, pollNow, retrying, exhausted, failures, dispose };
}
