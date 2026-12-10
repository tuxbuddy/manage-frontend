<template>
  <div class="page-container">
    <ToolBox>
      <template #left>
        <span class="audit-title">操作记录</span>
      </template>
      <template #right>
        <t-button variant="outline" :loading="loading" @click="load">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
      </template>
    </ToolBox>

    <SearchBox show-reset @query="reload" @reset="clearFilters">
      <t-form-item label="动作类型">
        <t-select v-model="action" style="width: 140px">
          <t-option value="" label="全部动作" />
          <t-option value="write" label="写操作" />
          <t-option value="browse" label="浏览" />
          <!-- 控制台只记录写操作与浏览日志（读取类请求不进审计），
               原先保留「读操作」选项会永远返回 0 条，容易误判成功能故障。 -->
        </t-select>
      </t-form-item>
      <t-form-item label="路径前缀">
        <t-input v-model="path" placeholder="如 /api/v1/repositories" clearable style="width: 260px" @enter="reload" />
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" placeholder="用户 / 路径 / 详情" clearable style="width: 220px" @enter="reload" />
      </t-form-item>
    </SearchBox>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="暂无记录" />
      <t-table v-else row-key="id" hover stripe :data="tableRows" :columns="columns">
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
    <t-pagination
      v-if="total > 0"
      v-model="page"
      v-model:page-size="pageSize"
      :total="total"
      style="margin-top: 12px; justify-content: flex-end"
      @change="load"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { auditApi, type AuditLog } from '@/manage/api';
import { formatTime } from '@/manage/format';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

const loading = ref(false);
const action = ref('');
const path = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const rows = ref<AuditLog[]>([]);

usePublishSelection(() => {
  const filter: Record<string, unknown> = { kind: '操作记录', total: total.value };
  if (action.value) filter.action = action.value;
  if (path.value) filter.path = path.value;
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});

const columns = [
  { colKey: 'id', title: 'ID', width: 80 },
  { colKey: 'action_tag', title: '类型', width: 90 },
  { colKey: 'username', title: '用户', width: 120 },
  { colKey: 'method', title: '方法', width: 90 },
  { colKey: 'path', title: '路径', ellipsis: true },
  { colKey: 'status_tag', title: '状态', width: 90 },
  { colKey: 'ip', title: 'IP', width: 130 },
  { colKey: 'detail_display', title: '详情', ellipsis: true },
  { colKey: 'created_display', title: '时间', width: 170 },
];
const tableRows = computed(() =>
  rows.value.map((row) => ({
    ...row,
    // 原版「请求 BODY / 详情」列：展示审计 detail（请求体摘要）。
    detail_display: row.detail || '-',
    created_display: formatTime(row.created_at),
  })),
);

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
    notifyError(error, '加载审计日志失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

function clearFilters() {
  action.value = '';
  path.value = '';
  keyword.value = '';
  reload();
}

onMounted(load);
</script>
<style lang="less" scoped>
@import '@/manage/style/page';

.audit-title {
  font-size: 18px;
  font-weight: 600;
}
</style>
