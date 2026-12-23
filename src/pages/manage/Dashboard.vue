<template>
  <!-- 部门总览：复刻原版 /overview/dashboard —— 与主机列表同一视图组件。 -->
  <host-list />
</template>

<script setup lang="ts">
import HostList from '@/pages/manage/HostList.vue';

defineOptions({ name: 'ManageDashboard' });

</script>
