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
          :class="{ active: route.path === item.path }"
        >
          {{ item.label }}
        </router-link>
      </nav>
      <div class="manage-who">
        <span v-if="user" class="manage-user">{{ user.username }}<em v-if="user.is_super_admin">（超管）</em></span>
        <t-button variant="text" size="small" @click="logout">退出</t-button>
      </div>
    </header>
    <main class="manage-main">
      <router-view />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageSession } from '@/manage/api';

const route = useRoute();
const router = useRouter();
const user = computed(() => manageSession.user());
const navs = computed(() => {
  const items = [
    { path: '/manage/projects', label: '项目' },
    { path: '/manage/agents', label: '节点' },
    { path: '/manage/repositories', label: '仓库' },
  ];
  if (user.value?.is_super_admin) {
    items.push({ path: '/manage/users', label: '用户' });
  }
  return items;
});

onMounted(() => {
  if (!manageSession.token()) {
    router.replace('/manage/login');
  }
});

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