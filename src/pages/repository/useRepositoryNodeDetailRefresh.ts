import { onActivated, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue';

/** 仓库任务活跃期间刷新已打开的节点抽屉，避免请求重叠。 */
export default function useRepositoryNodeDetailRefresh(enabled: Ref<boolean>, refresh: () => Promise<void>) {
  const active = ref(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;

  /** 抽屉或组件退出活跃视图时，使待执行回调失效。 */
  function stop() {
    generation += 1;
    clearTimeout(timer);
    timer = undefined;
  }

  /** 仅在上一次刷新完成后安排下一次读取。 */
  function schedule(current: number) {
    timer = setTimeout(async () => {
      try {
        await refresh();
      } finally {
        if (current === generation && enabled.value && active.value) schedule(current);
      }
    }, 2000);
  }

  watch([enabled, active], ([shouldRefresh, isActive]) => {
    stop();
    if (shouldRefresh && isActive) schedule(generation);
  }, { immediate: true });
  onActivated(() => { active.value = true; });
  onDeactivated(() => { active.value = false; });
  onScopeDispose(stop);
}
