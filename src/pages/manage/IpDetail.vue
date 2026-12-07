<template>
  <t-card :bordered="false" :title="`实例 · ${ip}`">
    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="没有找到该 IP 对应的实例" />
      <t-table v-else row-key="id" size="small" :data="rows" :columns="columns">
        <template #action="{ row }">
          <t-button variant="text" size="small" @click="open(row)">查看详情</t-button>
        </template>
      </t-table>
    </t-loading>
  </t-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { instanceApi, type Agent } from '@/manage/api';

const route = useRoute();
const router = useRouter();
const ip = String(route.params.ip || '');
const rows = ref<Agent[]>([]);
const loading = ref(false);
const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'hostname', title: '主机名', width: 160 },
  { colKey: 'ip', title: 'IP', width: 130 },
  { colKey: 'project_id', title: '项目', width: 90 },
  { colKey: 'asset_id', title: '固资', width: 120 },
  { colKey: 'action', title: '操作', width: 100 },
];

function open(row: Agent) {
  router.push(`/manage/instances/${row.id}`);
}
onMounted(async () => {
  loading.value = true;
  try {
    const data = await instanceApi.quickSearch(ip);
    rows.value = data.list || [];
    if (rows.value.length === 1) {
      router.replace(`/manage/instances/${rows.value[0].id}`);
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '查询失败');
  } finally {
    loading.value = false;
  }
});
</script>