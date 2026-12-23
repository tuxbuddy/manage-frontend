<template>
  <div id="app" style="position: relative">
    <router-view :class="[mode]" v-if="isRouterAlive" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, provide, nextTick, onMounted } from 'vue';
import config from '@/config/style';
import { getSettingStore } from '@/store/modules/setting';

const isRouterAlive = ref(true);
const settingStore: any = computed(() => getSettingStore());
const mode = computed(() => settingStore.value.mode);
const reload = () => {
  isRouterAlive.value = false;
  nextTick(() => {
    isRouterAlive.value = true;
  });
};
onMounted(() => settingStore.value.changeTheme({ ...config }));
provide('reload', reload); // 提供方法
</script>
