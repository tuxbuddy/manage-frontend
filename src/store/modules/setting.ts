import { defineStore } from 'pinia';
import { Color } from 'tvision-color';
import pinia from '@/store';
import STYLE_CONFIG from '@/config/style';
import { TColorSeries, TColorToken, LIGHT_CHART_COLORS, DARK_CHART_COLORS } from '@/config/color';
import { insertThemeStylesheet, generateColorMap } from '@/utils/color';

export const useSettingStore = defineStore('setting', {
  state: () => ({
    ...STYLE_CONFIG,
    showSettingPanel: false,
    colorList: {},
    chartColors: LIGHT_CHART_COLORS,
  }),
  getters: {
    showSidebar: (state) => state.layout !== 'top',
    showSidebarLogo: (state) => state.layout === 'side',
    showHeaderLogo: (state) => state.layout !== 'side',
  },
  actions: {
    update(payload) {
      this.showBreadcrumb = payload.showBreadcrumb;
      this.mode = payload.mode;
      this.layout = payload.layout;
      this.isSidebarCompact = payload.isSidebarCompact;
      this.splitMenu = payload.splitMenu;
      this.isFooterAside = payload.isFooterAside;
      this.isSidebarFixed = payload.isSidebarFixed;
      this.isHeaderFixed = payload.isHeaderFixed;
      this.showHeader = payload.showHeader;
      this.showFooter = payload.showFooter;
      this.backgroundTheme = payload.backgroundTheme;
      this.brandTheme = payload.brandTheme;
      this.isUseTabsRouter = payload.isUseTabsRouter;
    },
    toggleSidebarCompact() {
      this.isSidebarCompact = !this.isSidebarCompact;
    },
    toggleUseTabsRouter() {
      this.isUseTabsRouter = !this.isUseTabsRouter;
    },
    showSidebarCompact(payload: boolean) {
      this.isSidebarCompact = payload;
    },
    toggleSettingPanel(payload: boolean) {
      this.showSettingPanel = payload;
    },
    addColor(payload: TColorSeries) {
      this.colorList = { ...this.colorList, ...payload };
    },
    changeChartColor(payload: TColorToken) {
      this.chartColors = { ...payload };
    },
    changeTheme(payload) {
      this.changeMode(payload);
      this.changeBrandTheme(payload);
      this.update(payload);
    },
    changeMode(payload) {
      let theme = payload.mode;
      if (payload.mode === 'auto') {
        const media = window.matchMedia('(prefers-color-scheme:dark)');
        if (media.matches) {
          theme = 'dark';
        } else {
          theme = 'light';
        }
      }
      const isDarkMode = theme === 'dark';

      document.documentElement.setAttribute('theme-mode', isDarkMode ? 'dark' : '');

      this.changeChartColor(isDarkMode ? DARK_CHART_COLORS : LIGHT_CHART_COLORS);
    },
    changeBrandTheme(payload) {
      const { brandTheme, mode } = payload;
      const { colors: newPalette, primary: brandColorIndex } = Color.getColorGradations({
        colors: [brandTheme],
        step: 10,
        remainInput: false, // 是否保留输入 不保留会矫正不合适的主题色
      })[0];
      const colorMap = generateColorMap(brandTheme, newPalette, mode as 'light' | 'dark', brandColorIndex);

      insertThemeStylesheet(brandTheme, colorMap, mode as 'light' | 'dark');

      document.documentElement.setAttribute('theme-color', brandTheme);
    },
  },
});

export function getSettingStore() {
  return useSettingStore(pinia);
}
