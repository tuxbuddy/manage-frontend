<template>
  <sso-shell role="status">
    <div class="sso-spinner" aria-hidden="true" />
    <h1 class="sso-title">正在前往统一身份登录</h1>
    <p class="sso-subtitle">即将跳转到企业统一身份认证平台，请稍候…</p>
    <t-button variant="text" class="sso-cancel" @click="cancel">取消，改用本地账号</t-button>
  </sso-shell>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { oidcLoginUrl, sanitizeReturnTo } from '@/manage/oidc';
import SsoShell from './SsoShell.vue';

const route = useRoute();
const router = useRouter();
const redirect = computed(() => sanitizeReturnTo(route.query.redirect));
let timer: ReturnType<typeof setTimeout> | null = null;
let cancelled = false;

function clearTimer() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

onMounted(() => {
  // 先渲染一帧过渡页再跳转，避免白屏一闪；卸载/取消时取消跳转。
  timer = setTimeout(() => {
    if (cancelled) return;
    window.location.assign(oidcLoginUrl(redirect.value));
  }, 250);
});

onBeforeUnmount(() => {
  cancelled = true;
  clearTimer();
});

function cancel() {
  cancelled = true;
  clearTimer();
  router.replace(redirect.value ? { path: '/manage/login', query: { redirect: redirect.value } } : '/manage/login');
}
</script>

<style lang="less" scoped>
.sso-spinner {
  width: 44px;
  height: 44px;
  margin: 8px auto 20px;
  border: 3px solid var(--td-brand-color-light, #d9e8ff);
  border-top-color: var(--td-brand-color, #0052d9);
  border-radius: 50%;
  animation: sso-spin 0.9s linear infinite;
}

@keyframes sso-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sso-spinner {
    animation: none;
  }
}

.sso-title {
  margin: 0 0 10px;
  color: var(--td-text-color-primary, #1f2329);
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
}

.sso-subtitle {
  margin: 0 0 24px;
  color: var(--td-text-color-secondary, #6b7280);
  font-size: 14px;
  line-height: 22px;
}

.sso-cancel {
  color: var(--td-brand-color, #0052d9);
}
</style>
