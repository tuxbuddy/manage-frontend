<template>
  <div class="login-wrapper">
    <header class="login-header">
      <img src="/tuxbuddy-logo.svg" alt="TuxBuddy" />
    </header>
    <main class="login-container">
      <h1>登录控制台</h1>
      <p class="login-caption">{{ ssoEnabled ? '使用企业统一身份账号登录' : '使用本地账号登录' }}</p>

      <div v-if="ssoError" class="login-error" role="alert">
        {{ ssoError }}
      </div>
      <div v-if="ssoEnabled" class="login-sso">
        <el-button type="primary" size="large" :disabled="loading" @click="startSSO">
          <template #icon><MIcon name="secured" /></template>
          {{ ssoError ? '重新使用统一身份登录' : '统一身份登录（SSO）' }}
        </el-button>
      </div>
      <div v-if="ssoEnabled" class="login-divider">或使用本地账号</div>

      <el-form ref="formRef" class="login-form" :model="form" :rules="rules" @submit.prevent="onSubmit">
        <el-form-item prop="username">
          <el-input v-model="form.username" size="large" clearable aria-label="账号" name="username"
            placeholder="请输入账号" autocomplete="username">
            <template #prefix><MIcon name="user" /></template>
          </el-input>
        </el-form-item>
        <el-form-item prop="password">
          <el-input v-model="form.password" size="large" type="password" show-password aria-label="密码" name="password"
            placeholder="请输入登录密码" autocomplete="current-password">
            <template #prefix><MIcon name="lock-on" /></template>
          </el-input>
        </el-form-item>
        <el-button :type="ssoEnabled ? 'default' : 'primary'" native-type="submit" size="large" :loading="loading">
          {{ loading ? '正在登录' : ssoEnabled ? '本地账号登录' : '登录' }}
        </el-button>
      </el-form>
    </main>
    <footer>© {{ new Date().getFullYear() }} TuxBuddy</footer>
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

defineOptions({ name: 'ManageLogin' });

const route = useRoute();
const router = useRouter();
const formRef = ref();
const loading = ref(false);
const ssoEnabled = ref(false);
const ssoError = ref('');
const form = reactive({ username: '', password: '' });
const rules = {
  username: [{ required: true, message: '请输入账号', whitespace: true, trigger: 'blur' }],
  password: [{ required: true, message: '请输入登录密码', trigger: 'blur' }],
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
  if (loading.value) return;
  const valid = await formRef.value?.validate().catch(() => false);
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
    await router.replace(redirect.value || '/manage/workbench');
  } catch (error: any) {
    notifyError(error, '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style lang="less" scoped>
.login-wrapper {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  box-sizing: border-box;
  padding: 0 clamp(32px, 8vw, 164px);
  color: #172e52;
  background: #f7faff url('@/assets/login-bg-tuxbuddy.jpg') no-repeat center right / cover;
}

.login-header {
  padding: 34px 0;

  img {
    display: block;
    height: 44px;
    width: auto;
  }
}

.login-container {
  width: min(386px, 100%);
  margin: auto 0;
  padding: 24px 0 52px;

  h1 {
    margin: 0;
    font-size: 32px;
    line-height: 1.4;
    font-weight: 650;
  }

  .login-caption {
    margin: 8px 0 26px;
    color: #536782;
    font-size: 15px;
  }

  .el-button {
    width: 100%;
    height: 46px;
    border-radius: 8px;
    font-size: 15px;
    font-weight: 500;
  }
}

.login-error {
  margin-bottom: 16px;
  color: #b42318;
  font-size: 14px;
}

.login-divider {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 24px 0;
  color: #62728b;
  font-size: 13px;

  &::before,
  &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: #d7dfea;
  }
}

.login-form {
  :deep(.el-form-item) {
    margin-bottom: 22px;
  }

  :deep(.el-input__wrapper) {
    min-height: 46px;
    border-radius: 8px;
  }
}

footer {
  padding: 24px 0 30px;
  color: #5b6d84;
  font-size: 13px;
}

@media (max-width: 960px), (max-aspect-ratio: 6/5) {
  .login-wrapper {
    align-items: center;
    padding: 0 24px;
    background: linear-gradient(165deg, #edf4ff, #fff 60%);
  }

  .login-header {
    width: min(386px, 100%);
    padding: 26px 0;
  }

  .login-container {
    padding: 20px 0;
  }
}
</style>
