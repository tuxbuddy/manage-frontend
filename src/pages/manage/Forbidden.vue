<template>
  <t-card :bordered="false">
    <div class="forbidden">
      <div class="forbidden-code">403</div>
      <h2>没有权限访问该页面</h2>
      <p class="manage-tip">当前账号无权访问，或项目/资源不在你的可见范围内。</p>
      <t-space>
        <t-button theme="primary" @click="back">返回控制台</t-button>
        <t-button variant="outline" @click="logout">退出登录</t-button>
      </t-space>
    </div>
  </t-card>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { manageApi, manageSession } from '@/manage/api';
import { resetProjectScope } from '@/manage/projectScope';

const router = useRouter();
function back() {
  router.push('/manage/projects');
}
function logout() {
  // cookie 模式必须让服务端吊销会话（与顶部用户菜单退出同口径）。
  manageApi.logout().catch(() => {});
  manageSession.clear();
  resetProjectScope();
  router.replace('/manage/login');
}
</script>

<style scoped>
.forbidden {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.forbidden-code {
  font-size: 96px;
  font-weight: 700;
  color: #0052d9;
  line-height: 1;
}
</style>