<template>
  <common-header
    v-if="setting.showHeader"
    :show-logo="setting.showHeaderLogo"
    :theme="setting.mode"
    :layout="setting.layout"
    :is-fixed="setting.isHeaderFixed"
    :menu="headerMenu"
    :is-compact="setting.isSidebarCompact"
    :max-level="setting.splitMenu ? 1 : 3"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { getPermissionStore } from '@/store/modules/permission';
import { getSettingStore } from '@/store/modules/setting';
import CommonHeader from './Header.vue';
import type { SettingType } from '@/interface';

// 获取设置和权限存储
const setting = computed<SettingType>(() => getSettingStore());
const menuRouters = computed(() => getPermissionStore().routers);

// 计算头部菜单
const headerMenu = computed(() => {
  const { layout, splitMenu } = setting.value;

  if (layout === 'mix') {
    if (splitMenu) {
      return menuRouters.value.map((menu) => ({
        ...menu,
        children: [],
      }));
    }
    return [];
  }

  return menuRouters.value;
});
</script>
