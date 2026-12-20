<template>
  <!-- 登录页：对齐原版 login（左上 logo、左侧贴边表单、右侧 3D 插画、蓝色主按钮、左下版权） -->
  <div class="login-wrapper">
    <header class="login-header">
      <img class="login-header__logo" src="/tuxbuddy-logo.svg" alt="TuxBuddy" />
    </header>

    <div class="login-container">
      <div class="login-title">
        <img src="/tuxbuddy-logo.svg" alt="TuxBuddy" />
      </div>

      <div v-if="ssoError" class="login-error" role="alert">
        <span>{{ ssoError }}</span>
        <a v-if="ssoEnabled" class="login-error__retry" @click="startSSO">重新使用统一身份登录</a>
      </div>

      <div v-if="ssoEnabled" class="login-sso">
        <el-button type="primary" block size="large" @click="startSSO">
          <template #icon><MIcon name="secured"/></template>
          统一身份登录（SSO）
        </el-button>
        <p class="login-sso__sub">使用企业统一身份账号登录</p>
        <p class="login-sso__hint">未开通统一身份时可继续使用本地账号</p>
      </div>
      <div v-if="ssoEnabled" class="login-divider"><span>或使用本地账号</span></div>

      <el-form ref="formRef" class="login-form" :model="form" :rules="rules" label-width="0" @submit.prevent="onSubmit">
        <el-form-item name="username">
          <el-input v-model="form.username" size="large" clearable placeholder="请输入账号" autocomplete="username">
            <template #prefix-icon><MIcon name="user"/></template>
          </el-input>
        </el-form-item>
        <el-form-item name="password">
          <el-input
            v-model="form.password"
            size="large"
            type="password"
            clearable
            placeholder="请输入登录密码"
            autocomplete="current-password">
            <template #prefix-icon><MIcon name="lock-on"/></template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-button :type="ssoEnabled ? 'default' : 'primary'" native-type="submit" block size="large" :loading="loading">
            {{ loading ? '正在登录' : '登录' }}
          </el-button>
        </el-form-item>
      </el-form>
    </div>

    <footer class="login-copyright">Copyright © {{ new Date().getFullYear() }} TuxBuddy. All Rights Reserved.</footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage as MessagePlugin } from 'element-plus';
import { manageApi, manageSession } from '@/manage/api';
import { oidcErrorMessage, sanitizeReturnTo, ssoRedirectLocation } from '@/manage/oidc';
import { resetProjectScope } from '@/manage/projectScope';

const route = useRoute();
const router = useRouter();
const formRef = ref();
const loading = ref(false);
const ssoEnabled = ref(false);
const ssoError = ref('');
const form = reactive({ username: '', password: '' });
const rules = {
  username: [{ required: true, message: '账号必填', type: 'error' as const }],
  password: [{ required: true, message: '密码必填', type: 'error' as const }],
};
const redirect = computed(() => sanitizeReturnTo(route.query.redirect));

onMounted(async () => {
  // 回调失败落回登录页时 URL 带 ?sso_error=<code>：展示可读文案并清理查询串。
  const errCode = typeof route.query.sso_error === 'string' ? route.query.sso_error : '';
  if (errCode) {
    ssoError.value = oidcErrorMessage(errCode);
    const query = { ...route.query };
    delete query.sso_error;
    await router.replace({ path: route.path, query });
  }
  // status 探测：失败静默视为 disabled（本地口令登录零影响）；返回前不渲染 SSO 按钮。
  try {
    const status = await manageApi.oidcStatus();
    ssoEnabled.value = !!status?.enabled;
  } catch {
    ssoEnabled.value = false;
  }
});

function startSSO() {
  // 先进独立 SSO 发起过渡页，由过渡页完成跳转（可取消改用本地账号）。
  router.push(ssoRedirectLocation(redirect.value)).catch(() => {});
}

async function onSubmit() {
  const valid = await formRef.value?.validate();
  if (valid !== true) {
    return;
  }
  loading.value = true;
  try {
    const data = await manageApi.login(form.username.trim(), form.password);
    manageSession.save(data.token, data.user);
    // 换账号登录必须丢弃上一个身份的部门列表/作用域缓存。
    resetProjectScope();
    MessagePlugin.success('登录成功');
    await router.replace(redirect.value || '/manage/dashboard');
  } catch (error: any) {
    notifyError(error, '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style lang="less" scoped>
/* 原版登录版式：整屏 3D 底图（靠右），左上 logo，表单绝对定位在 22% / 5%。 */
.login-wrapper {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  overflow: hidden;
  background: url('@/assets/login-bg-tuxbuddy.jpg') no-repeat;
  background-position: 100%;
  background-size: cover;
}

.login-header {
  display: flex;
  align-items: center;
  height: 56px;
  padding: 0 24px;
  backdrop-filter: blur(5px);
}

.login-header__logo {
  width: 220px;
  height: 44px;
  object-fit: contain;
}

.login-container {
  position: absolute;
  top: 22%;
  left: 5%;
  min-height: 500px;
  line-height: 22px;
}

.login-title img {
  display: block;
  height: 56px;
  width: auto;
}

.login-form {
  width: 400px;
  margin: 24px 0 0 16px;
}

.login-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 400px;
  margin: 32px 0 0 16px;
  padding: 10px 14px;
  border: 1px solid var(--td-error-color-3, #fbc4c4);
  border-radius: 6px;
  background: var(--td-error-color-1, #fff0ed);
  color: var(--td-error-color-6, #d54941);
  font-size: 14px;
  line-height: 20px;
}

.login-error__retry {
  flex-shrink: 0;
  color: var(--td-brand-color, #0052d9);
  cursor: pointer;
}

.login-sso {
  width: 400px;
  margin: 32px 0 0 16px;
}

.login-sso__sub {
  margin: 10px 0 0;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 20px;
  text-align: center;
}

.login-sso__hint {
  margin: 4px 0 0;
  color: var(--td-text-color-placeholder);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}

.login-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 400px;
  margin: 24px 0 0 16px;
  color: var(--td-text-color-secondary);
  font-size: 12px;

  &::before,
  &::after {
    flex: 1;
    height: 1px;
    background: var(--td-border-level-2-color, #e7e7e7);
    content: '';
  }
}

.login-copyright {
  position: absolute;
  left: 74px;
  bottom: 24px;
  color: var(--td-text-color-secondary);
  font-size: 14px;
}
</style>
