// useDynamicTableHeight.ts
import { ref, onMounted, onUnmounted } from 'vue';
import debounce from 'lodash/debounce';

export default function useDynamicTableHeight(selectors: string[], offset = 160, part = 1) {
  const tableHeight = ref('100vh');
  let observer: ResizeObserver;

  // 动态计算逻辑（支持多个元素）
  const calcHeight = debounce(() => {
    const totalHeight = selectors.reduce(
      (acc, selector) => acc + ((document.querySelector(selector) as HTMLElement | null)?.offsetHeight || 0),
      0,
    );
    tableHeight.value = `calc((100vh - ${totalHeight + offset}px) / ${part})`;
  }, 50);

  // 监听所有相关元素（参考网页3、6）
  onMounted(() => {
    observer = new ResizeObserver(calcHeight);
    selectors.forEach((selector) => {
      const el = document.querySelector(selector);
      if (el) observer.observe(el);
    });
    calcHeight();
  });

  onUnmounted(() => {
    observer?.disconnect();
    calcHeight.cancel();
  });

  return { tableHeight };
}
