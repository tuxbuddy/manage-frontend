<template>
  <header class="login-header">
    <div class="logo" title="点击回到首页" />
  </header>
</template>

<script setup lang="ts">
import { getSettingStore } from '@/store/modules/setting';

const toggleSettingPanel = (): void => {
  const settingStore = getSettingStore();
  settingStore.toggleSettingPanel(true);
};
</script>
<style lang="less" scoped>
@import '@/style/variables.less';

.login-header {
  height: var(--td-comp-size-xxxl);
  padding: 0 24px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  backdrop-filter: blur(5px);
  color: var(--td-text-color-primary);

  .logo {
    width: 220px;
    height: 42px;
    background: url('@/assets/旧系统-logo.png') no-repeat;
    background-size: contain;
  }

  .operations-container {
    display: flex;
    align-items: center;

    .t-button {
      margin-left: 16px;
    }

    .icon {
      height: 20px;
      width: 20px;
      padding: 6px;
      box-sizing: content-box;

      &:hover {
        cursor: pointer;
      }
    }
  }
}
</style>
