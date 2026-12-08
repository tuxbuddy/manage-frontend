<template>
  <!-- 登录页：复刻原版 login（背景图 + logo + 账号/密码 + 块级登录按钮 + 版权页脚）。 -->
  <div class="login-wrapper">
    <div class="login-panel">
      <img class="login-logo" src="/tuxmanage-logo.svg" alt="TuxManage" />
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
    <footer class="login-footer">Copyright © 2025 TuxManage. All Rights Reserved.</footer>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, manageSession } from '@/manage/api';
import { resetProjectScope } from '@/manage/projectScope';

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
    // 换账号登录必须丢弃上一个身份的部门列表/作用域缓存。
    resetProjectScope();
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
/* 登录页 premium 视觉：实拍底图之上叠加极光光斑与暗色晕影，玻璃拟态卡片。 */
.login-wrapper {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  overflow: hidden;
  background:
    url('@/assets/login-bg-web.jpg') center / cover no-repeat,
    #0b1735;

  /* 暗色晕影：保证卡片可读性 */
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(120% 90% at 50% 42%, rgba(11, 23, 53, 0.18) 0%, rgba(11, 23, 53, 0.62) 100%);
  }

  /* 极光光斑 ×2：缓慢漂移 */
  &::after {
    content: '';
    position: absolute;
    inset: -20%;
    background:
      radial-gradient(42% 46% at 18% 28%, rgba(99, 102, 241, 0.5) 0%, transparent 70%),
      radial-gradient(38% 42% at 82% 68%, rgba(34, 211, 238, 0.36) 0%, transparent 72%),
      radial-gradient(30% 34% at 64% 22%, rgba(139, 92, 246, 0.4) 0%, transparent 70%);
    filter: blur(46px);
    animation: login-aurora 24s ease-in-out infinite alternate;
  }

  @keyframes login-aurora {
    0% { transform: translate(0, 0) rotate(0deg) scale(1); }
    50% { transform: translate(3%, -2%) rotate(2deg) scale(1.06); }
    100% { transform: translate(-2%, 3%) rotate(-2deg) scale(1.03); }
  }

  .login-panel {
    position: relative;
    z-index: 1;
    width: 400px;
    padding: 40px 36px 28px;
    background: rgba(255, 255, 255, 0.88);
    backdrop-filter: blur(18px) saturate(1.4);
    border: 1px solid rgba(255, 255, 255, 0.65);
    border-radius: 18px;
    box-shadow:
      0 24px 70px rgba(9, 20, 50, 0.45),
      0 2px 10px rgba(9, 20, 50, 0.18);
    animation: login-panel-in 0.5s cubic-bezier(0.22, 0.8, 0.3, 1) both;
  }

  @keyframes login-panel-in {
    from { opacity: 0; transform: translateY(14px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .login-logo {
    display: block;
    height: 56px;
    margin: 0 auto 28px;
    object-fit: contain;
    filter: drop-shadow(0 4px 14px rgba(79, 124, 255, 0.35));
  }

  :deep(.t-input__wrap) {
    transition: box-shadow 0.2s ease;
  }

  :deep(.t-input:focus-within) {
    box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
    border-radius: 6px;
  }

  :deep(.t-button--variant-base) {
    background: linear-gradient(135deg, #4f7cff 0%, #8b5cf6 100%);
    border: none;
    transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease;
  }

  :deep(.t-button--variant-base:hover) {
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(99, 102, 241, 0.45);
    filter: brightness(1.06);
  }

  .login-footer {
    position: fixed;
    bottom: 16px;
    z-index: 1;
    color: rgba(255, 255, 255, 0.6);
    font-size: 12px;
    letter-spacing: 0.04em;
  }
}
</style>
