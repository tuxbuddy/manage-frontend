<template>
  <t-card :bordered="false" title="操作记录">
    <template #actions>
      <t-button variant="outline" :loading="loading" @click="load">刷新</t-button>
    </template>

    <div class="manage-toolbar">
      <t-select v-model="action" style="width: 140px" @change="reload">
        <t-option value="" label="全部动作" />
        <t-option value="write" label="写操作" />
        <t-option value="read" label="读操作" />
        <t-option value="browse" label="浏览" />
      </t-select>
      <t-input v-model="path" placeholder="路径前缀，如 /api/v1/repositories" clearable style="width: 280px" @enter="reload" />
      <t-input v-model="keyword" placeholder="用户 / 路径 / 详情" clearable style="width: 220px" @enter="reload" />
      <t-button variant="outline" @click="reload">查询</t-button>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="暂无记录" />
      <t-table v-else row-key="id" hover stripe :data="rows" :columns="columns">
        <template #action_tag="{ row }">
          <t-tag :theme="row.action === 'write' ? 'primary' : row.action === 'read' ? 'warning' : 'default'" variant="light">{{ row.action }}</t-tag>
        </template>
        <template #status_tag="{ row }">
          <t-tag :theme="row.status >= 200 && row.status < 300 ? 'success' : 'danger'" variant="light">
            {{ row.status }}
          </t-tag>
        </template>
      </t-table>
    </t-loading>
    <div v-if="total > 0" class="manage-pager">
      <t-pagination v-model="page" v-model:pageSize="pageSize" :total="total" @change="load" />
    </div>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { auditApi, type AuditLog } from '@/manage/api';
import { formatTime } from '@/manage/format';

const loading = ref(false);
const action = ref('');
const path = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const rows = ref<AuditLog[]>([]);

const columns = [
  { colKey: 'id', title: 'ID', width: 80 },
  { colKey: 'action_tag', title: '类型', width: 90 },
  { colKey: 'username', title: '用户', width: 120 },
  { colKey: 'method', title: '方法', width: 90 },
  { colKey: 'path', title: '路径', ellipsis: true },
  { colKey: 'status_tag', title: '状态', width: 90 },
  { colKey: 'ip', title: 'IP', width: 130 },
  { colKey: 'created_display', title: '时间', width: 170 },
];
const tableRows = computed(() => rows.value.map((row) => ({ ...row, created_display: formatTime(row.created_at) })));

async function load() {
  loading.value = true;
  try {
    const data = await auditApi.list({
      page: page.value, page_size: pageSize.value,
      action: action.value || undefined, path: path.value || undefined,
      keyword: keyword.value || undefined,
    });
    rows.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载审计日志失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

onMounted(load);
</script>