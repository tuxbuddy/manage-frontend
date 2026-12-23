<template>
  <div class="cust-pagination-table">
    <t-table
      stripe
      hover
      verticalAlign="middle"
      :loading="dataLoading"
      :data="displayData"
      :columns="props.columns"
      rowKey="__custPaginationRowKey"
      :max-height="props.maxHeight"
      :pagination="pagination"
      @page-change="rehandlePageChange"
    >
    </t-table>
  </div>
</template>

<script setup lang="ts">
import { resolveErrorMessage } from '@/manage/notify';
import { ref, onMounted } from 'vue';
import type { PropType } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';

defineOptions({ name: 'PaginatedTable' });

const props = defineProps({
  data: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
  columns: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
  maxHeight: {
    type: Number,
    default: 400,
  },
});

const dataLoading = ref(false);
const displayData = ref([]);
const pagination = ref({
  pageSize: 20,
  total: 0,
  current: 1,
});

const queryData = async () => {
  try {
    const { current, pageSize } = pagination.value;
    dataLoading.value = true;
    displayData.value = [];
    setTimeout(() => {
      const start = (current - 1) * pageSize;
      displayData.value = props.data.slice(start, current * pageSize).map((row, index) => ({
        ...row,
        __custPaginationRowKey: start + index,
      }));
      pagination.value.total = props.data.length;
      dataLoading.value = false;
    }, 150);
  } catch (error) {
    displayData.value = [];
    pagination.value.total = 0;
    dataLoading.value = false;
    MessagePlugin.error(resolveErrorMessage(error));
  }
};

const rehandlePageChange = (curr) => {
  const { current, pageSize } = curr;
  pagination.value.current = current;
  pagination.value.pageSize = pageSize;
  queryData();
};

onMounted(() => queryData());
</script>
