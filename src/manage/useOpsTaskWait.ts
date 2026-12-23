import { onBeforeUnmount } from 'vue';
import { opsApi, type OpsTask } from '@/manage/api';

const terminalStatuses = new Set(['success', 'failed', 'partial_success', 'canceled']);

/** 插件操作每两秒查一次，最多二十次。卸载时清除等待计时器并忽略在途请求。 */
export default function useOpsTaskWait() {
  const controller = new AbortController();
  const { signal } = controller;
  onBeforeUnmount(() => controller.abort());

  function delay() {
    return new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        resolve();
      }
      timer = setTimeout(finish, 2000);
      signal.addEventListener('abort', finish, { once: true });
    });
  }

  async function waitForTask(task?: OpsTask, remaining = 20): Promise<OpsTask | null> {
    if (!task?.id || signal.aborted || remaining === 0) return null;
    await delay();
    if (signal.aborted) return null;
    try {
      const { task: latest } = await opsApi.get(task.id);
      if (signal.aborted) return null;
      if (terminalStatuses.has(latest.status)) return latest;
    } catch {
      // 单次查询失败仍消耗一次重试机会，避免临时网络错误中止等待。
    }
    return waitForTask(task, remaining - 1);
  }

  return { waitForTask, signal };
}
