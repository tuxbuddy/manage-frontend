<template>
  <!-- 主机和业务归属共享同一列表及其筛选条件。 -->
  <host-list />
</template>

<script setup lang="ts">
import HostList from '@/pages/manage/HostList.vue';

defineOptions({ name: 'ManageInstances' });

</script>
