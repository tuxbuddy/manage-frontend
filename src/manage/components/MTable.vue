<template>
  <!--
    MTable：控制台 Element Plus 迁移（r48）的表格适配层。
    接口与 TDesign t-table 对齐（columns 配置数组 + colKey 命名插槽 +
    selected-row-keys/@select-change + :empty 文案），内部落到 el-table：
      - ellipsis → show-overflow-tooltip（EP 自带 hover 全文 tooltip，替代
        此前手写的 audit-cell-ellipsis 模式）
      - fixed 列、width、align、className 原样透传
      - 选择列：传 :selected-row-keys 即自动插入，勾选变化经 @select-change
        以 key 数组回传（与 TDesign 回调签名一致），外部清选经内部 watch 同步
      - :empty → el-table empty-text；默认 fixed 布局（与 TDesign 行为一致）
    页面迁移只需把 <t-table> 换成 <MTable>（全局注册，无需 import）。
  -->
  <el-table
    ref="tableRef"
    v-loading="loading"
    element-loading-text="加载中…"
    :data="data"
    :stripe="stripe"
    :border="border"
    :size="size"
    table-layout="fixed"
    :row-key="rowKey || undefined"
    :empty-text="empty || undefined"
    v-bind="$attrs"
    @selection-change="onSelectionChange"
    @row-click="(...args: any[]) => emit('row-click', ...args)"
    @sort-change="(sort: unknown) => emit('sort-change', sort)"
  >
    <template v-if="$slots.empty" #empty><slot name="empty" /></template>
    <el-table-column v-if="selectedRowKeys !== undefined" type="selection" width="44" :reserve-selection="reserveSelection" />
    <el-table-column
      v-for="col in columns"
      :key="col.colKey"
      :prop="col.colKey"
      :label="typeof col.title === 'string' ? col.title : ''"
      :width="col.width"
      :min-width="col.minWidth"
      :fixed="col.fixed === true ? true : col.fixed"
      :align="col.align"
      :sortable="col.sorter ? 'custom' : false"
      :show-overflow-tooltip="col.ellipsis === true"
    >
      <template v-if="$slots[col.colKey]" #default="scope">
        <slot :name="String(col.colKey)" :row="scope.row" :row-index="scope.$index" :col="col" />
      </template>
    </el-table-column>
  </el-table>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type { PropType } from 'vue';

interface TdColumn {
  colKey: string;
  title: string | unknown;
  width?: number | string;
  minWidth?: number | string;
  ellipsis?: boolean;
  fixed?: 'left' | 'right' | boolean;
  align?: 'left' | 'center' | 'right';
  className?: string;
  sorter?: boolean | ((a: any, b: any) => number);
}

const props = defineProps({
  data: { type: Array as PropType<Record<string, any>[]>, default: () => [] },
  columns: { type: Array as PropType<TdColumn[]>, required: true },
  rowKey: { type: String, default: 'id' },
  loading: { type: Boolean, default: false },
  stripe: { type: Boolean, default: false },
  border: { type: Boolean, default: false },
  size: { type: String as PropType<'large' | 'default' | 'small'>, default: 'default' },
  /** TDesign 语义：非空字符串作为空态文案 */
  empty: { type: String, default: '' },
  /** 仅在调用方管理跨页选择且提供稳定 row-key 时开启。 */
  reserveSelection: { type: Boolean, default: false },
  /** 传入即启用选择列，值始终为选中 key 数组 */
  selectedRowKeys: { type: Array as PropType<Array<string | number>> },
});

const emit = defineEmits<{
  (e: 'select-change', keys: Array<string | number>): void;
  (e: 'row-click', ...args: any[]): void;
  (e: 'sort-change', sort: unknown): void;
}>();

interface TableSelection {
  toggleRowSelection: (row: Record<string, any>, selected?: boolean) => void;
  getSelectionRows: () => Record<string, any>[];
}
const tableRef = ref<TableSelection | null>(null);

function keyOf(row: Record<string, any>): string | number {
  return row?.[props.rowKey] ?? (row?.id as string | number);
}

// 回显和外部清选只更新表格，不能把中间状态当成用户勾选再发回父组件。
let syncing = false;
function syncSelection() {
  const table = tableRef.value;
  if (!table || props.selectedRowKeys === undefined) return;
  const want = new Set(props.selectedRowKeys);
  const selected = table.getSelectionRows();
  const selectedKeys = new Set(selected.map(keyOf));
  syncing = true;
  try {
    selected.forEach((row) => {
      if (!want.has(keyOf(row))) table.toggleRowSelection(row, false);
    });
    props.data.forEach((row) => {
      if (want.has(keyOf(row)) && !selectedKeys.has(keyOf(row))) table.toggleRowSelection(row, true);
    });
  } finally {
    syncing = false;
  }
}

watch(() => props.selectedRowKeys, syncSelection, { deep: true, flush: 'post' });
watch([tableRef, () => props.reserveSelection ? props.data : undefined], syncSelection, { flush: 'post' });

function onSelectionChange(rows: Record<string, any>[]) {
  if (!syncing) emit('select-change', rows.map(keyOf));
}
</script>
