<template>
  <router-view v-slot="{ Component }">
    <transition name="fade" mode="out-in">
      <keep-alive :include="aliveViews">
        <component :is="Component" />
      </keep-alive>
    </transition>
  </router-view>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { getTabRouterStore } from '@/store/modules/tab-router';

const tabRouterList = computed(() => getTabRouterStore().tabRouterList);
const aliveViews = computed(() => tabRouterList.value.filter((route) => route?.keepAlive).map((route) => route.name));
</script>
<style lang="less" scoped>
@import '@/style/variables';

.fade-leave-active,
.fade-enter-active {
  transition: opacity @anim-duration-slow @anim-time-fn-easing;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
