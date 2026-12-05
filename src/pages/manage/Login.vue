<template>
  <div class="manage-login">
    <t-card class="manage-login-card" :bordered="false">
      <h2 class="manage-login-title">manage-service 控制台</h2>
      <p class="manage-login-subtitle">登录以管理项目与受管节点</p>
      <t-form ref="formRef" :data="form" :rules="rules" label-align="top" @submit="onSubmit">
        <t-form-item label="用户名" name="username">
          <t-input v-model="form.username" placeholder="admin" autocomplete="username" />
        </t-form-item>
        <t-form-item label="密码" name="password">
          <t-input v-model="form.password" type="password" placeholder="请输入密码" autocomplete="current-password" />
        </t-form-item>
        <t-form-item>
          <t-button theme="primary" type="submit" block :loading="loading">登录</t-button>
        </t-form-item>
      </t-form>
      <p class="manage-login-hint">首次启动会自动创建 admin，初始密码见服务端 auth.admin_initial_password（缺省 admin123）</p>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, manageSession } from '@/manage/api';

const router = useRouter();
const formRef = ref();
const loading = ref(false);
const form = reactive({ username: 'admin', password: '' });
const rules = {
  username: [{ required: true, message: '请输入用户名', type: 'error' as const }],
  password: [{ required: true, message: '请输入密码', type: 'error' as const }],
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
    await router.replace('/manage/projects');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style lang="less" scoped>
.manage-login {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;

  .manage-login-card {
    width: 380px;
    padding: 8px 12px 4px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 8%);
  }

  .manage-login-title {
    margin: 0 0 4px;
    font-size: 20px;
  }

  .manage-login-subtitle {
    margin: 0 0 20px;
    color: #888;
    font-size: 13px;
  }

  .manage-login-hint {
    margin: 12px 0 0;
    color: #999;
    font-size: 12px;
    line-height: 1.6;
  }
}
</style>