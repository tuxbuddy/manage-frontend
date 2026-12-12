import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

// tvision-color → @material/material-color-utilities 的 ESM 产物无法在
// Node 直连解析（无扩展名内部导入），且被测行为不触达品牌色派生逻辑，
// 这里将主题色依赖链 mock 掉，仅覆盖纯状态行为。
vi.mock('tvision-color', () => ({
  Color: { getColorGradations: vi.fn(() => [{ colors: [] }]) },
}));
vi.mock('@/utils/color', () => ({
  insertThemeStylesheet: vi.fn(),
  generateColorMap: vi.fn(() => ({})),
}));

// setting.ts 只导出 getSettingStore（内部绑定全局 pinia 实例）
import { getSettingStore } from './setting';

// setting store：控制台主题/布局的唯一状态源（App.vue 与旧布局头共用），
// 这里只覆盖纯状态行为，不触发 changeMode/changeBrandTheme 的 DOM 副作用。
describe('setting store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('derives sidebar/header visibility from layout', () => {
    const store = getSettingStore();
    store.layout = 'side';
    expect(store.showSidebar).toBe(true);
    expect(store.showSidebarLogo).toBe(true);
    expect(store.showHeaderLogo).toBe(false);

    store.layout = 'top';
    expect(store.showSidebar).toBe(false);
    expect(store.showSidebarLogo).toBe(false);
    expect(store.showHeaderLogo).toBe(true);
  });

  it('update() applies the full style payload', () => {
    const store = getSettingStore();
    store.update({
      showBreadcrumb: false,
      mode: 'dark',
      layout: 'top',
      isSidebarCompact: true,
      splitMenu: true,
      isFooterAside: true,
      isSidebarFixed: false,
      isHeaderFixed: false,
      showHeader: false,
      showFooter: false,
      backgroundTheme: 'surface',
      brandTheme: '#0052d9',
      isUseTabsRouter: false,
    } as any);

    expect(store.mode).toBe('dark');
    expect(store.layout).toBe('top');
    expect(store.isSidebarCompact).toBe(true);
    expect(store.showHeader).toBe(false);
    expect(store.splitMenu).toBe(true);
  });

  it('toggles compact sidebar, tabs router and setting panel', () => {
    const store = getSettingStore();
    const compactBefore = store.isSidebarCompact;
    store.toggleSidebarCompact();
    expect(store.isSidebarCompact).toBe(!compactBefore);

    const tabsBefore = store.isUseTabsRouter;
    store.toggleUseTabsRouter();
    expect(store.isUseTabsRouter).toBe(!tabsBefore);

    expect(store.showSettingPanel).toBe(false);
    store.toggleSettingPanel(true);
    expect(store.showSettingPanel).toBe(true);
  });

  it('addColor merges into colorList without dropping existing entries', () => {
    const store = getSettingStore();
    store.addColor({ '#0052d9': ['#f2f7ff'] } as any);
    store.addColor({ '#008858': ['#f3f9f6'] } as any);
    expect(store.colorList['#0052d9']).toEqual(['#f2f7ff']);
    expect(store.colorList['#008858']).toEqual(['#f3f9f6']);
  });

  it('changeChartColor replaces chart colors wholesale', () => {
    const store = getSettingStore();
    store.changeChartColor({ default: '#111', series: ['#222', '#333'] } as any);
    expect(store.chartColors).toEqual({ default: '#111', series: ['#222', '#333'] });
  });
});
