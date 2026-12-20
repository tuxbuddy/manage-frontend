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
      <t-form-item label="时间范围">
        <div class="audit-range">
          <t-date-range-picker
            v-model="dateRange"
            enable-time-picker
            allow-input
            value-type="YYYY-MM-DD HH:mm:ss"
            clearable
            style="width: 340px"
            placeholder="开始 - 结束"
            :popup-props="{ onVisibleChange: onRangePopupVisibleChange }"
            @pick="onRangePick"
            @change="onRangeChange"
          />
          <div class="audit-range__quick">
            <t-button size="small" variant="text" @click="applyQuickRange('1h')">最近1小时</t-button>
            <t-button size="small" variant="text" @click="applyQuickRange('today')">今天</t-button>
            <t-button size="small" variant="text" @click="applyQuickRange('7d')">近7天</t-button>
            <t-button size="small" variant="text" @click="applyQuickRange('30d')">近30天</t-button>
          </div>
          <span class="audit-range__hint">
            面板点选：先选开始日期 → 点面板「确定」→ 再选结束日期 → 点「确定」；也可直接键入日期时间
          </span>
        </div>
      </t-form-item>
    </SearchBox>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="暂无记录" />
      <t-table v-else row-key="id" hover stripe table-layout="fixed" :data="tableRows" :columns="columns">
        <template #action_tag="{ row }">
          <t-tag :theme="row.action === 'write' ? 'primary' : row.action === 'read' ? 'warning' : 'default'" variant="light">{{ auditActionLabel(row.action) }}</t-tag>
        </template>
        <template #status_tag="{ row }">
          <t-tag :theme="row.status >= 200 && row.status < 300 ? 'success' : 'danger'" variant="light">
            {{ row.status }}
          </t-tag>
        </template>
        <!-- fixed 布局下列宽严格生效（时间列此前被压缩折行）；路径/详情 hover 全文 tooltip -->
        <template #path="{ row }">
          <t-tooltip :content="row.path">
            <span class="audit-cell-ellipsis">{{ row.path }}</span>
          </t-tooltip>
        </template>
        <template #detail_display="{ row }">
          <t-tooltip :content="row.detail_display">
            <span class="audit-cell-ellipsis">{{ row.detail_display }}</span>
          </t-tooltip>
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
import { buildQuickRange, toUnixSeconds, type AuditQuickRange } from '@/pages/manage/utils/audit-time-range';
import { auditActionLabel } from '@/pages/manage/utils/ops-labels';
import { formatTime } from '@/manage/format';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

const loading = ref(false);
const action = ref('');
const path = ref('');
const keyword = ref('');
// 时间范围对齐原版操作记录页的「时间」筛选（后端 audit/logs 支持 from/to）。
// 组件回填的是 "YYYY-MM-DD HH:mm:ss" 字符串，这里转成后端认的秒级 unix 时间。
// 起止各自独立：只填一端时只按那一端过滤，不静默忽略用户的输入。
const dateRange = ref<string[]>([]);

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
  { colKey: 'username', title: '用户', width: 110 },
  { colKey: 'method', title: '方法', width: 80 },
  // fixed 布局：路径给足宽度保证可读（hover 有全文 tooltip），时间列 168 严格生效不再折行。
  { colKey: 'path', title: '路径', width: 320 },
  { colKey: 'status_tag', title: '状态', width: 80 },
  { colKey: 'ip', title: 'IP', width: 120 },
  { colKey: 'detail_display', title: '详情', width: 160 },
  { colKey: 'created_display', title: '时间', width: 168 },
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
      from: toUnixSeconds(dateRange.value?.[0]), to: toUnixSeconds(dateRange.value?.[1]),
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

// TDesign 的日期范围面板在 enable-time-picker 下是「两段式确认」：
// 选开始日期 → 面板「确定」→ 选结束日期 → 面板「确定」。
// 如果不点中间的「确定」就连点两个日期，第二次会静默覆盖开始日期，
// 用户看到的是「选了两次只剩一个」而不知该点哪里，这里给出明确提示。
let lastPickPartial = '';
function onRangePick(_date: unknown, context: { partial?: string } = {}) {
  const partial = context.partial || '';
  if (partial === 'start' && lastPickPartial === 'start') {
    MessagePlugin.info('已重选开始日期：面板点选需先点「确定」，再选结束日期');
  }
  lastPickPartial = partial;
}
function onRangeChange() {
  lastPickPartial = '';
}
function onRangePopupVisibleChange(visible: boolean) {
  // 面板关闭后重置，避免下次打开时把上一次的选择误判成「连续点了两次」。
  if (!visible) lastPickPartial = '';
}
// 快捷范围：常见窗口一键命中，同时保留时分秒精度（最近1小时）。
function applyQuickRange(kind: AuditQuickRange) {
  const { from, to } = buildQuickRange(kind);
  dateRange.value = [from, to];
  lastPickPartial = '';
  reload();
}

function clearFilters() {
  action.value = '';
  path.value = '';
  keyword.value = '';
  dateRange.value = [];
  reload();
}

onMounted(load);
</script>
<style lang="less" scoped>
@import '@/manage/style/page';

// 路径/详情单元格省略：hover 由外层 t-tooltip 展示全文
.audit-cell-ellipsis {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audit-title {
  font-size: 18px;
  font-weight: 600;
}

.audit-range {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;

  &__quick {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: -2px;
  }

  &__hint {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
    line-height: 18px;
  }
}
</style>
