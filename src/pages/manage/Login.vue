<template>
  <!-- 登录页：复刻原版 login（背景图 + logo + 账号/密码 + 块级登录按钮 + 版权页脚）。 -->
  <div class="login-wrapper">
    <div class="login-panel">
      <img class="login-logo" src="@/assets/ai-logo.png" alt="管理控制台" />
      <t-form ref="formRef" :data="form" :rules="rules" label-width="0" @submit="onSubmit">
        <t-form-item name="username">
          <t-input v-model="form.username" size="large" clearable placeholder="请输入账号" autocomplete="username">
            <template #prefix-icon><t-icon name="user" /></template>
          </t-input>
        </t-form-item>
        <t-form-item name="password">
          <t-input
            v-model="form.password"
            size="large"
            type="password"
            clearable
            placeholder="请输入登录密码"
            autocomplete="current-password"
          >
            <template #prefix-icon><t-icon name="lock-on" /></template>
          </t-input>
        </t-form-item>
        <t-form-item>
          <t-button theme="primary" type="submit" block size="large" :loading="loading">
            {{ loading ? '正在登录' : '登录' }}
          </t-button>
        </t-form-item>
      </t-form>
    </div>
    <footer class="login-footer">Copyright © 2025 旧系统 Authors. All Rights Reserved.</footer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, manageSession } from '@/manage/api';

const router = useRouter();
const formRef = ref();
const loading = ref(false);
const form = reactive({ username: 'admin', password: '' });
const rules = {
  username: [{ required: true, message: '账号必填', type: 'error' as const }],
  password: [{ required: true, message: '密码必填', type: 'error' as const }],
};

async function onSubmit() {
  const valid = await formRef.value?.validate();
  if (valid !== true) {
    return;
  }
  loading.value = true;
  try {
    const data = await manageApi.login(form.username.trim(), form.password);
    manageSession.save(data.token, data.user);
    MessagePlugin.success('登录成功');
    await router.replace('/manage/dashboard');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style lang="less" scoped>
.login-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background:
    url('@/assets/login-bg-web.jpg') center / cover no-repeat,
    #0b1735;

  .login-panel {
    width: 400px;
    padding: 40px 36px 28px;
    background: rgb(255 255 255 / 96%);
    border-radius: 10px;
    box-shadow: 0 12px 40px rgb(9 20 50 / 35%);
  }

  .login-logo {
    display: block;
    height: 56px;
    margin: 0 auto 28px;
    object-fit: contain;
  }

  .login-footer {
    position: fixed;
    bottom: 16px;
    color: rgb(255 255 255 / 55%);
    font-size: 12px;
  }
}
</style>
