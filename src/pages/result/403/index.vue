<template>
  <result title="暂无权限" tip="抱歉，您暂无权限访问此页面，请联系管理员，分配组织权限" />
</template>

<script setup>
import result from '@/components/result/index.vue';

defineOptions({ name: 'ForbiddenPage' });

</script>
