<template>
  <div class="manage-shell">
    <header class="manage-header">
      <div class="manage-brand">manage-service 控制台</div>
      <nav class="manage-nav">
        <router-link
          v-for="item in navs"
          :key="item.path"
          :to="item.path"
          class="manage-nav-link"
          :class="{ active: route.path === item.path || route.path.startsWith(`${item.path}/`) }"
        >
          {{ item.label }}
        </router-link>
      </nav>
      <div class="manage-who">
        <span v-if="user" class="manage-user">{{ user.username }}<em v-if="user.is_super_admin">（超管）</em></span>
        <t-button variant="text" size="small" @click="passwordVisible = true">改密</t-button>
        <t-button variant="text" size="small" @click="logout">退出</t-button>
      </div>
    </header>
    <main class="manage-main">
      <router-view />
    </main>

    <t-dialog v-model:visible="passwordVisible" header="修改密码" :footer="false" width="420px">
      <t-form :data="passwordForm" label-align="top" @submit="submitPassword">
        <t-form-item label="原密码">
          <t-input v-model="passwordForm.old_password" type="password" />
        </t-form-item>
        <t-form-item label="新密码">
          <t-input v-model="passwordForm.new_password" type="password" placeholder="至少 6 位" />
        </t-form-item>
        <div class="manage-dialog-actions">
          <t-button variant="outline" @click="passwordVisible = false">取消</t-button>
          <t-button theme="primary" type="submit" :loading="passwordSaving">保存</t-button>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, manageSession } from '@/manage/api';

const route = useRoute();
const router = useRouter();
const user = computed(() => manageSession.user());
const passwordVisible = ref(false);
const passwordSaving = ref(false);
const passwordForm = reactive({ old_password: '', new_password: '' });
const navs = computed(() => {
  const items = [
    { path: '/manage/dashboard', label: '总览' },
    { path: '/manage/projects', label: '项目' },
    { path: '/manage/instances', label: '实例' },
    { path: '/manage/clusters', label: '集群' },
    { path: '/manage/agents', label: '节点' },
    { path: '/manage/plugins', label: '插件' },
    { path: '/manage/monitoring', label: '监控' },
    { path: '/manage/repositories', label: '仓库' },
    { path: '/manage/repository-ops', label: '仓库运维' },
    { path: '/manage/commands', label: '命令' },
    { path: '/manage/organization', label: '组织' },
    { path: '/manage/operations', label: '运维' },
    { path: '/manage/artifacts', label: '物料' },
    { path: '/manage/ai', label: 'AI' },
  ];
  if (user.value?.is_super_admin) {
    items.push({ path: '/manage/audit', label: '审计' });
    items.push({ path: '/manage/users', label: '用户' });
  }
  return items;
});

onMounted(() => {
  if (!manageSession.token()) {
    router.replace('/manage/login');
  }
});

async function submitPassword() {
  if (passwordForm.new_password.length < 6) {
    MessagePlugin.warning('新密码至少 6 位');
    return;
  }
  passwordSaving.value = true;
  try {
    await manageApi.changePassword(passwordForm.old_password, passwordForm.new_password);
    MessagePlugin.success('密码已修改，请重新登录');
    passwordVisible.value = false;
    passwordForm.old_password = '';
    passwordForm.new_password = '';
    manageSession.clear();
    router.replace('/manage/login');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '修改失败');
  } finally {
    passwordSaving.value = false;
  }
}

function logout() {
  manageSession.clear();
  MessagePlugin.success('已退出登录');
  router.replace('/manage/login');
}
</script>

<style lang="less" scoped>
.manage-shell {
  min-height: 100vh;
  background: #f5f7fa;

  .manage-header {
    display: flex;
    align-items: center;
    gap: 24px;
    padding: 0 24px;
    height: 56px;
    background: #fff;
    border-bottom: 1px solid #e7e7e7;
  }

  .manage-brand {
    font-size: 16px;
    font-weight: 600;
  }

  .manage-nav {
    display: flex;
    gap: 4px;
    flex: 1;
  }

  .manage-nav-link {
    padding: 6px 12px;
    border-radius: 4px;
    color: #555;
    text-decoration: none;
    font-size: 14px;

    &.active,
    &:hover {
      color: #0052d9;
      background: #f2f3ff;
    }
  }

  .manage-who {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .manage-user {
    font-size: 13px;
    color: #666;
  }

  .manage-main {
    padding: 20px 24px 40px;
  }
}
</style>