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

      <t-form ref="formRef" class="login-form" :data="form" :rules="rules" label-width="0" @submit="onSubmit">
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

    <footer class="login-copyright">Copyright © 2025 TuxBuddy. All Rights Reserved.</footer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, manageSession } from '@/manage/api';
import { resetProjectScope } from '@/manage/projectScope';

const router = useRouter();
const formRef = ref();
const loading = ref(false);
const form = reactive({ username: '', password: '' });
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
    // 换账号登录必须丢弃上一个身份的部门列表/作用域缓存。
    resetProjectScope();
    MessagePlugin.success('登录成功');
    await router.replace('/manage/dashboard');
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
  margin: 48px 0 0 16px;
}

.login-copyright {
  position: absolute;
  left: 74px;
  bottom: 24px;
  color: var(--td-text-color-secondary);
  font-size: 14px;
}
</style>
