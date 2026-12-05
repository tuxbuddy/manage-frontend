/** focusRepositoryAnalysis：封装本页面复用的数据转换或交互步骤。 */
export default function focusRepositoryAnalysis(title: HTMLElement | null) {
  if (!title) return;
  const drawer = title.closest('.t-drawer');
  let container = title.parentElement;
  while (container && container !== drawer?.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(container).overflowY)) break;
    container = container.parentElement;
  }
  if (!drawer || !container || !drawer.contains(container)) return;
  const top = Math.max(
    0,
    container.scrollTop + title.getBoundingClientRect().top - container.getBoundingClientRect().top - 16,
  );
  const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  title.focus({ preventScroll: true });
  if (typeof container.scrollTo === 'function') container.scrollTo({ top, behavior });
  else container.scrollTop = top;
}
