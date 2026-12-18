<template>
  <!-- SSO 发起/回调过渡页共用壳：沿用登录页全屏底图与品牌，中央白色卡片 -->
  <div class="sso-wrapper">
    <header class="sso-header">
      <img class="sso-header__logo" src="/tuxbuddy-logo.svg" alt="TuxBuddy" />
    </header>
    <main class="sso-main">
      <div class="sso-card" :role="role" :aria-live="role === 'alert' ? 'assertive' : 'polite'">
        <slot />
      </div>
    </main>
    <footer class="sso-copyright">Copyright © 2025 TuxBuddy. All Rights Reserved.</footer>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ role?: 'status' | 'alert' }>(), { role: 'status' });
</script>

<style lang="less" scoped>
.sso-wrapper {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 100vh;
  padding: 0 16px;
  background: url('@/assets/login-bg-tuxbuddy.jpg') no-repeat;
  background-position: 100%;
  background-size: cover;
  overflow: hidden;
}

.sso-header {
  display: flex;
  align-items: center;
  align-self: stretch;
  height: 56px;
  padding: 0 24px;
  backdrop-filter: blur(5px);
}

.sso-header__logo {
  width: 220px;
  height: 44px;
  object-fit: contain;
}

.sso-main {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 24px 0 72px;
}

.sso-card {
  width: min(420px, 100%);
  padding: 40px 36px 32px;
  border: 1px solid var(--td-border-level-2-color, #e7e7e7);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 12px 40px rgba(11, 27, 62, 0.14);
  text-align: center;
}

.sso-copyright {
  position: absolute;
  left: 50%;
  bottom: 24px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  transform: translateX(-50%);
}
</style>
