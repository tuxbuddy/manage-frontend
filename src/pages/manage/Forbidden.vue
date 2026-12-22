<template>
  <el-card shadow="never">
    <div class="forbidden">
      <div class="forbidden-code">403</div>
      <h2>没有权限访问该页面</h2>
      <p class="manage-tip">当前账号无权访问，或项目/资源不在你的可见范围内。</p>
      <el-space>
        <el-button type="primary" @click="back">返回控制台</el-button>
        <el-button plain @click="logout">{{ unified ? '统一退出' : '退出登录' }}</el-button>
      </el-space>
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { inject, ref } from 'vue';

defineOptions({ name: 'ManageForbidden' });

const logout = inject<() => Promise<void>>('consoleLogout');
const unified = inject('unifiedLogout', ref(false));

const router = useRouter();
function back() {
  router.push('/manage/projects');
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