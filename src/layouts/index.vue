<template>
  <div :class="{ 'repository-layout': route.path.startsWith('/repository') }">
    <t-layout key="mix">
      <t-header><layout-header /></t-header>
      <t-layout>
        <t-aside v-if="showAside"><layout-sidebar /></t-aside>
        <t-content><layout-content class="旧系统-layout" /></t-content>
      </t-layout>
    </t-layout>
    <t-back-top
      container=".旧系统-layout"
      shape="circle"
      size="small"
      :visible-height="360"
      style="position: fixed"
      :offset="['20px', '144px']"
    ></t-back-top>
  </div>
</template>

<script setup lang="ts">
import { computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { getTabRouterStore } from '@/store/modules/tab-router';
import LayoutHeader from './components/LayoutHeader.vue';
import LayoutContent from './components/LayoutContent.vue';
import LayoutSidebar from './components/LayoutSidebar.vue';
import '@/style/layout.less';

const route = useRoute();
const tabRouterStore = getTabRouterStore();
const tabRouterList = computed(() => tabRouterStore.tabRouterList);
const showAside = computed(() => route.path.indexOf('/result') < 0 && route.path.indexOf('/permission/') < 0);

// 监听路由变化
watch(
  route,
  (newRoute) => {
    const {
      path,
      meta: { title, keepAlive },
      name,
    } = newRoute;
    tabRouterStore.appendTabRouterList({ path, title, name, keepAlive });
  },
  { immediate: true },
);

// 生命周期钩子
onMounted(() => {
  const {
    path,
    meta: { title, keepAlive },
    name,
  } = route;
  if (localStorage.getItem('tabRouterList')) getTabRouterListCache();
  tabRouterStore.appendTabRouterList({ path, title, name, keepAlive });
  window.addEventListener('beforeunload', setTabRouterListCache);
});

onBeforeUnmount(() => window.removeEventListener('beforeunload', setTabRouterListCache));

// 方法
const isTabRouterList = (value: unknown): value is Array<{ path: string }> =>
  Array.isArray(value) &&
  value.every(
    (route) =>
      typeof route === 'object' &&
      route !== null &&
      typeof (route as { path?: unknown }).path === 'string' &&
      (route as { path: string }).path.length > 0,
  );

const getTabRouterListCache = () => {
  const list = localStorage.getItem('tabRouterList');
  if (!list) return;
  try {
    const cachedRoutes: unknown = JSON.parse(list);
    if (!isTabRouterList(cachedRoutes)) {
      localStorage.removeItem('tabRouterList');
      return;
    }
    tabRouterStore.initTabRouterList(cachedRoutes);
  } catch {
    localStorage.removeItem('tabRouterList');
  }
};

const setTabRouterListCache = () => localStorage.setItem('tabRouterList', JSON.stringify(tabRouterList.value));
</script>

<style scoped lang="less">
@media (max-width: 900px) {
  .repository-layout {
    :deep(.framework-top-nav) {
      min-width: 0;
    }

    :deep(.framework-top-nav .logo) {
      width: 128px;
      margin-left: 8px;
    }

    :deep(.framework-top-nav .menu-container) {
      flex: 1;
      min-width: 0;
    }

    :deep(.framework-top-nav .ml20) {
      display: none;
    }

    :deep(.t-layout.t-layout--with-sider > .t-layout),
    :deep(.t-layout.t-layout--with-sider > .t-layout__content) {
      min-width: 0;
    }
  }
}
</style>
