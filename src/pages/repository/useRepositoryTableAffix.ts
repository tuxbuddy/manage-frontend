import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import type { Ref } from 'vue';

/** repositoryTableVisibility：封装本页面复用的数据转换或交互步骤。 */
export function repositoryTableVisibility(
  table: { top: number; bottom: number; width: number },
  viewport: { top: number; bottom: number },
  headerHeight: number,
  clientWidth: number,
  scrollWidth: number,
) {
  const visible = table.width > 0 && table.bottom > viewport.top + headerHeight && table.top < viewport.bottom;
  return { visible, horizontalOverflow: visible && scrollWidth > clientWidth + 1 };
}

/** 查找最近可纵向滚动的祖先；找不到时使用浏览器视口。 */
function closestScrollContainer(element: HTMLElement) {
  let current = element.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    if (/(auto|scroll|overlay)/.test(window.getComputedStyle(current).overflowY)) return current;
    current = current.parentElement;
  }
  return window;
}

/** 将滚动容器边界裁剪到浏览器视口，避免把屏幕外表头误判为可见。 */
function repositoryTableViewport(target: HTMLElement | Window | undefined) {
  const bounds = target instanceof HTMLElement ? target.getBoundingClientRect() : null;
  const viewport = {
    top: Math.max(0, bounds?.top || 0),
    bottom: Math.min(
      window.innerHeight,
      bounds && target instanceof HTMLElement ? bounds.top + target.clientHeight : window.innerHeight,
    ),
  };

  return viewport;
}

/** useRepositoryTableAffix：封装本页面复用的数据转换或交互步骤。 */
export function useRepositoryTableAffix(host: Ref<HTMLElement | null>) {
  const scrollContainer = shallowRef<HTMLElement | Window>();
  const visible = ref(false);
  const horizontalOverflow = ref(false);
  const pinColumns = ref(true);
  let resizeObserver: ResizeObserver | undefined;
  let observedTable: HTMLElement | null = null;
  let frame = 0;
  /** container：封装本页面复用的数据转换或交互步骤。 */
  const container = () => scrollContainer.value || window;
  // TDesign 固定表体单元格使用 30/31 层级；本元素位于其上方、产品浮层下方。
  const affixZIndex = 60;
  const headerAffixedTop = computed(() => visible.value && { container, offsetTop: 0, zIndex: affixZIndex });
  const horizontalScrollAffixedBottom = computed(
    () => visible.value && horizontalOverflow.value && { container, offsetBottom: 0, zIndex: affixZIndex },
  );

  /** measure：封装本页面复用的数据转换或交互步骤。 */
  function measure() {
    frame = 0;
    const element = host.value;
    const content = element?.querySelector<HTMLElement>('.t-table__content');
    pinColumns.value = Boolean(element && element.clientWidth >= 720);
    if (!content) {
      visible.value = false;
      horizontalOverflow.value = false;
      return;
    }
    const table = content.querySelector<HTMLElement>('table');
    if (table !== observedTable) {
      if (observedTable) resizeObserver?.unobserve(observedTable);
      if (table) resizeObserver?.observe(table);
      observedTable = table;
    }
    const target = scrollContainer.value;
    const viewport = repositoryTableViewport(target);
    const state = repositoryTableVisibility(
      content.getBoundingClientRect(),
      viewport,
      content.querySelector('thead')?.getBoundingClientRect().height || 0,
      content.clientWidth,
      content.scrollWidth,
    );
    visible.value = state.visible;
    horizontalOverflow.value = state.horizontalOverflow;
  }

  /** scheduleMeasure：封装本页面复用的数据转换或交互步骤。 */
  function scheduleMeasure() {
    if (!frame) frame = window.requestAnimationFrame(measure);
  }

  onMounted(() => {
    if (!host.value) return;
    scrollContainer.value = closestScrollContainer(host.value);
    scrollContainer.value.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleMeasure);
      resizeObserver.observe(host.value);
      if (scrollContainer.value instanceof HTMLElement) resizeObserver.observe(scrollContainer.value);
    }
    scheduleMeasure();
  });

  onBeforeUnmount(() => {
    scrollContainer.value?.removeEventListener('scroll', scheduleMeasure);
    window.removeEventListener('resize', scheduleMeasure);
    resizeObserver?.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
  });

  return { headerAffixedTop, horizontalScrollAffixedBottom, pinColumns };
}
