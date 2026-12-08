<template>
  <!-- 主机列表：与部门总览共用同一视图（复刻原版 overview = instance/list 同组件）。 -->
  <HostList />
</template>

<script setup lang="ts">
import HostList from '@/pages/manage/HostList.vue';
</script>
