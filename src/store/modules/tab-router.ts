import { defineStore } from 'pinia';
import { pinia } from '@/store';

export type TRouterInfo = {
  path: string;
  routeIdx: number;
  title: string;
  name?: string;
  isAlive?: boolean;
  isHome?: boolean;
};

export type TTabRouterType = {
  isRefreshing: boolean;
  tabRouterList: Array<TRouterInfo>;
};

const homeRoute: Array<TRouterInfo> = [
  {
    path: '/project',
    routeIdx: 0,
    title: '项目列表',
    name: 'Project',
    isHome: true,
  },
];

const useTabRouterStore = defineStore('tab-router', {
  state: () => ({
    isRefreshing: false,
    tabRouterList: homeRoute,
  }),
  actions: {
    // 处理刷新
    toggleTabRouterAlive(routeIdx: number) {
      this.isRefreshing = !this.isRefreshing;
      this.tabRouterList[routeIdx].isAlive = !this.tabRouterList[routeIdx].isAlive;
    },
    // 处理新增
    appendTabRouterList(newRoute: TRouterInfo) {
      if (!this.tabRouterList.find((route: TRouterInfo) => route.path === newRoute.path))
        this.tabRouterList = this.tabRouterList.concat({ ...newRoute, isAlive: true });
    },
    // 处理关闭当前
    subtractCurrentTabRouter(newRoute: TRouterInfo) {
      const { routeIdx } = newRoute;
      this.tabRouterList = this.tabRouterList.slice(0, routeIdx).concat(this.tabRouterList.slice(routeIdx + 1));
    },
    // 处理关闭右侧
    subtractTabRouterBehind(newRoute: TRouterInfo) {
      const { routeIdx } = newRoute;
      this.tabRouterList = this.tabRouterList.slice(0, routeIdx + 1);
    },
    // 处理关闭左侧
    subtractTabRouterAhead(newRoute: TRouterInfo) {
      const { routeIdx } = newRoute;
      this.tabRouterList = homeRoute.concat(this.tabRouterList.slice(routeIdx));
    },
    // 处理关闭其他
    subtractTabRouterOther(newRoute: TRouterInfo) {
      const { routeIdx } = newRoute;
      this.tabRouterList = homeRoute.concat([this.tabRouterList?.[routeIdx]]);
    },
    removeTabRouterList() {
      this.tabRouterList = [];
    },
    initTabRouterList(newRoute: TRouterInfo[]) {
      this.tabRouterList = newRoute;
    },
  },
});

export function getTabRouterStore() {
  return useTabRouterStore(pinia);
}
