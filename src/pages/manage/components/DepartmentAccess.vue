<template>
  <section class="department-access" role="status" aria-live="polite">
    <span class="department-access__icon" aria-hidden="true"><MIcon :name="failed ? 'refresh' : 'secured'" /></span>
    <h1>{{ failed ? '暂时无法读取部门' : '当前账号尚未加入部门' }}</h1>
    <p v-if="failed">部门列表加载失败，请检查网络后重试。</p>
    <template v-else>
      <p>请联系部门管理员，将账号 <strong>{{ username }}</strong> 添加到相应部门。</p>
      <p>加入后即可查看该部门的主机、告警和运维任务。</p>
    </template>
    <el-button type="primary" :loading="loading" @click="$emit('refresh')">
      <template #icon><MIcon name="refresh" /></template>
      {{ failed ? '重新加载' : '刷新部门权限' }}
    </el-button>
  </section>
</template>

<script setup lang="ts">
defineProps<{ username: string; failed: boolean; loading: boolean }>();
defineEmits<{ refresh: [] }>();
</script>

<style lang="less" scoped>
.department-access {
  max-width: 580px;
  padding: 52px 32px;
  margin: clamp(44px, 12vh, 136px) auto;
  text-align: center;
  color: var(--el-text-color-regular);

  &__icon {
    display: inline-flex;
    padding: 16px;
    border-radius: 50%;
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-size: 30px;
  }

  h1 {
    margin: 20px 0 12px;
    color: var(--el-text-color-primary);
    font-size: 22px;
    font-weight: 600;
  }

  p {
    margin: 0;
    line-height: 1.9;
    overflow-wrap: anywhere;
  }

  .el-button {
    margin-top: 24px;
  }
}

@media (max-width: 660px) {
  .department-access {
    margin: 8vh auto;
    padding: 20px 4px;

    h1 { font-size: 19px; }
  }
}
</style>
