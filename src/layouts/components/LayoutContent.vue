<template>
  <t-layout :class="[`${prefix}-layout`]">
    <t-content :class="`${prefix}-content-layout`">
      <layout-breadcrumb />
      <common-content />
    </t-content>
  </t-layout>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { getTabRouterStore } from '@/store/modules/tab-router';
import { getPermissionStore } from '@/store/modules/permission';
import { getSettingStore } from '@/store/modules/setting';
import CommonContent from './Content.vue';
import LayoutBreadcrumb from './Breadcrumb.vue';
import { prefix } from '@/config/global';

// 定义组件名称
defineOptions({
  name: 'LayoutContent',
});

// 使用路由
const router = useRouter();
const route = useRoute();

// 使用store
const tabRouterStore = getTabRouterStore();
const permissionStore = getPermissionStore();
const settingStore = getSettingStore();

// 响应式数据
const activeTabPath = ref<string>('');

// 计算属性
const setting = computed(() => settingStore);
const mode = computed(() => setting.value.mode);
const tabRouterList = computed(() => tabRouterStore.tabRouterList);

// 方法定义
const handleRemove = (path: string, routeIdx: number) => {
  const nextRouter = tabRouterList.value[routeIdx + 1] || tabRouterList.value[routeIdx - 1];

  tabRouterStore.subtractCurrentTabRouter({ path, routeIdx });
  if (path === route.path) {
    router.push(nextRouter.path);
  }
};

const handleChangeCurrentTab = (path: string) => {
  router.push(path);
};

const handleRefresh = (currentPath: string, routeIdx: number) => {
  tabRouterStore.toggleTabRouterAlive(routeIdx);
  setTimeout(() => {
    tabRouterStore.toggleTabRouterAlive(routeIdx);
    router.replace({ path: currentPath });
  });
  activeTabPath.value = '';
};

const handleCloseAhead = (path: string, routeIdx: number) => {
  tabRouterStore.subtractTabRouterAhead({ path, routeIdx });
  handleOperationEffect('ahead', routeIdx);
};

const handleCloseBehind = (path: string, routeIdx: number) => {
  tabRouterStore.subtractTabRouterBehind({ path, routeIdx });
  handleOperationEffect('behind', routeIdx);
};

const handleCloseOther = (path: string, routeIdx: number) => {
  tabRouterStore.subtractTabRouterOther({ path, routeIdx });
  handleOperationEffect('other', routeIdx);
};

const handleOperationEffect = (type: 'other' | 'ahead' | 'behind', routeIndex: number) => {
  const currentPath = route.path;
  const tabRouters = tabRouterList.value;
  const currentIdx = tabRouters.findIndex((i: { path: string }) => i.path === currentPath);
  const needRefreshRouter =
    (type === 'other' && currentIdx !== routeIndex) ||
    (type === 'ahead' && currentIdx < routeIndex) ||
    (type === 'behind' && currentIdx === -1);

  if (needRefreshRouter) {
    const nextRouteIdx = type === 'behind' ? tabRouters.length - 1 : 1;
    const nextRouter = tabRouterList.value[nextRouteIdx];
    router.push(nextRouter.path);
  }

  activeTabPath.value = '';
};

const handleTabMenuClick = (visible: boolean, ctx: any, path: string) => {
  if (ctx?.trigger === 'document') activeTabPath.value = '';
  if (visible) activeTabPath.value = path;
};
</script>
