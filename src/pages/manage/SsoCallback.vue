<template>
  <sso-shell :role="phase === 'error' ? 'alert' : 'status'">
    <template v-if="phase === 'working'">
      <div class="sso-spinner" aria-hidden="true" />
      <h1 class="sso-title">正在完成统一身份登录</h1>
      <p class="sso-subtitle">正在确认身份并建立会话，请稍候…</p>
    </template>

    <template v-else-if="phase === 'success'">
      <div class="sso-icon sso-icon--success" aria-hidden="true">
        <t-icon name="check-circle-filled" />
      </div>
      <h1 class="sso-title">登录成功</h1>
      <p class="sso-subtitle">正在进入控制台…</p>
    </template>

    <template v-else>
      <div class="sso-icon sso-icon--error" aria-hidden="true">
        <t-icon name="error-circle-filled" />
      </div>
      <h1 class="sso-title">统一身份登录未完成</h1>
      <p class="sso-subtitle">{{ errorMessage }}</p>
      <p v-if="errorCode" class="sso-error-code">错误码：{{ errorCode }}</p>
      <div class="sso-actions">
        <t-button theme="primary" block size="large" @click="retrySSO">重新使用统一身份登录</t-button>
        <t-button variant="outline" block size="large" @click="useLocal">使用本地账号登录</t-button>
      </div>
    </template>
  </sso-shell>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { restoreSession } from '@/manage/auth';
import { oidcErrorMessage, safePostLoginTarget, sanitizeReturnTo, ssoRedirectLocation } from '@/manage/oidc';
import { resetProjectScope } from '@/manage/projectScope';
import SsoShell from './SsoShell.vue';

const route = useRoute();
const router = useRouter();
const redirect = computed(() => sanitizeReturnTo(route.query.redirect));
const phase = ref<'working' | 'success' | 'error'>('working');
const errorMessage = ref('');
const errorCode = ref('');
let alive = true;

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function run() {
  const ssoErr = typeof route.query.sso_error === 'string' ? route.query.sso_error : '';
  if (ssoErr) {
    errorCode.value = ssoErr;
    errorMessage.value = oidcErrorMessage(ssoErr);
    phase.value = 'error';
    return;
  }
  phase.value = 'working';
  const user = await restoreSession({ redirectOnFail: false });
  if (!alive) return;
  if (!user) {
    errorCode.value = 'internal_error';
    errorMessage.value = '统一身份登录已完成，但会话恢复失败，请重试或改用本地账号。';
    phase.value = 'error';
    return;
  }
  // 与本地登录保持一致：换账号登录必须丢弃上一个身份的部门列表/作用域缓存。
  resetProjectScope();
  phase.value = 'success';
  await sleep(350);
  if (!alive) return;
  await router.replace(safePostLoginTarget(redirect.value));
}

onMounted(() => {
  run().catch(() => {});
});

onBeforeUnmount(() => {
  alive = false;
});

function retrySSO() {
  router.push(ssoRedirectLocation(redirect.value)).catch(() => {});
}

function useLocal() {
  router
    .replace(redirect.value ? { path: '/manage/login', query: { redirect: redirect.value } } : '/manage/login')
    .catch(() => {});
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

.sso-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  margin: 4px auto 16px;
  border-radius: 50%;
  font-size: 34px;

  &--success {
    color: var(--td-success-color, #2ba471);
  }

  &--error {
    color: var(--td-error-color, #d54941);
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
  margin: 0 0 12px;
  color: var(--td-text-color-secondary, #6b7280);
  font-size: 14px;
  line-height: 22px;
}

.sso-error-code {
  margin: 0 0 20px;
  color: var(--td-text-color-placeholder, #9ca3af);
  font-size: 12px;
}

.sso-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
}
</style>
