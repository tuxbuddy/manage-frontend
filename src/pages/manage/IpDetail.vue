<template>
  <!-- 按 IP 查主机：复刻原版 /ipDetail 语义（唯一命中直接进详情，多命中列选）。 -->
  <div class="page-container">
    <div class="ip-detail-header">
      <span class="ip-detail-header__ip">{{ ip }}</span>
      <span class="ip-detail-header__hint">唯一命中会自动进入主机详情；多命中时请在此选择。</span>
      <el-button plain @click="reload">
        <template #icon><MIcon name="refresh"/></template>
        重新查询
      </el-button>
    </div>
    <div v-loading="loading">
      <el-empty v-if="!loading && rows.length === 0" description="没有找到该 IP 对应的主机"/>
      <MTable v-else row-key="id" size="small" :data="rows" :columns="columns">
        <template #ip="{ row }">
          <el-link underline="never" theme="primary" @click="open(row)">{{ row.ip }}</el-link>
        </template>
        <template #action="{ row }">
          <el-link underline="never" theme="primary" @click="open(row)">查看详情</el-link>
        </template>
      </MTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { usePublishSelection } from '@/manage/pageContext';
import { ElMessage as MessagePlugin } from 'element-plus';
import { instanceApi, type Agent } from '@/manage/api';

const route = useRoute();
const router = useRouter();
const ip = String(route.params.ip || '');
const rows = ref<Agent[]>([]);
usePublishSelection(() => {
  const a = rows.value[0];
  if (!a) return null;
  return { kind: '按 IP 查主机', name: a.hostname, ip: a.ip, status: a.status, os: a.os_name };
});
const loading = ref(false);
const columns = [
  { colKey: 'id', title: 'ID', width: 80 },
  { colKey: 'hostname', title: '主机名', width: 180 },
  { colKey: 'ip', title: 'IP', width: 140 },
  { colKey: 'project_id', title: '项目 ID', width: 100 },
  { colKey: 'asset_id', title: '固资', width: 140 },
  { colKey: 'maintainer', title: '负责人', width: 140 },
  { colKey: 'action', title: '操作', width: 110 },
];

function open(row: Agent) {
  router.push(instanceQuery(row));
}
// 保留（或按主机归属修正）项目作用域，否则跳转后项目会回落到默认项目。
function instanceQuery(row: Agent) {
  const projectId = row.project_id || Number(route.query.project_id || 0);
  return {
    path: `/manage/instances/${row.id}`,
    query: projectId ? { project_id: String(projectId) } : {},
  };
}
async function query() {
  loading.value = true;
  try {
    const data = await instanceApi.quickSearch(ip);
    rows.value = data.list || [];
    if (rows.value.length === 1) {
      router.replace(instanceQuery(rows.value[0]));
    }
  } catch (error: any) {
    notifyError(error, '查询失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  query();
}
onMounted(query);
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.ip-detail-header {
  display: flex;
  gap: 14px;
  align-items: center;
  padding: 4px 0 14px;

  &__ip {
    padding: 2px 12px;
    color: #003cab;
    font-size: 16px;
    font-weight: 600;
    background: #e0ebff;
    border-radius: 3px;
  }

  &__hint {
    flex: 1;
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }
}
</style>
