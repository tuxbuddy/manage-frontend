import { defineStore } from 'pinia';
import { pinia } from '@/store';
import { resetRouter, asyncRouterList } from '@/router';

export const usePermissionStore = defineStore('permission', {
  state: () => ({
    whiteListRouters: ['/login'],
    routers: [],
  }),
  actions: {
    setRouters(routers) {
      this.routers = routers;
    },
    async initRoutes() {
      const accessedRouters = asyncRouterList;
      this.setRouters(accessedRouters);
    },
    async restore() {
      resetRouter();
      this.setRouters([]);
    },
  },
});

export function getPermissionStore() {
  return usePermissionStore(pinia);
}
