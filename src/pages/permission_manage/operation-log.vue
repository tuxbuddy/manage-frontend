<template>
  <div class="list-common-table">
    <!-- 条件选项 -->
    <search-box @submit="onSearch" @reset="onReset">
      <t-form labelAlign="left" layout="inline" :label-width="0" colon>
        <t-form-item name="staff_name">
          <t-input-adornment prepend="用户名：">
            <t-input
              v-model="searchData.staff_name"
              placeholder="请输入用户名"
              clearable
              @clear="onSearch"
              @enter="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="request_path">
          <t-input-adornment prepend="请求路径：">
            <t-input
              v-model="searchData.request_path"
              placeholder="请输入请求路径"
              clearable
              @clear="onSearch"
              @enter="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="permission_name">
          <t-input-adornment prepend="权限名：">
            <t-input
              v-model="searchData.permission_name"
              placeholder="请输入权限名"
              clearable
              @clear="onSearch"
              @enter="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="operation_type">
          <t-input-adornment prepend="操作类型：">
            <t-select
              clearable
              v-model="searchData.operation_type"
              :options="[
                { label: '其他', value: 0 },
                { label: '创建', value: 1 },
                { label: '更新', value: 2 },
                { label: '删除', value: 3 },
                { label: '查询', value: 4 },
              ]"
              placeholder="请选择操作类型"
              @clear="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="dateParams">
          <t-input-adornment prepend="时间：">
            <t-date-range-picker
              :value="dateParams"
              allow-input
              clearable
              enable-time-picker
              @change="onChange"
              @clear="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
      </t-form>
    </search-box>
    <div class="table-container">
      <t-table
        stripe
        hover
        verticalAlign="middle"
        :loading="dataLoading"
        :data="dataList"
        :columns="columns"
        rowKey="index"
        :max-height="tableHeight"
        :pagination="pagination"
        @page-change="rehandlePageChange"
      >
        <template #operation_type="{ row }">
          <span>{{ operationTypeLabel(row.operation_type) }}</span>
        </template>
        <template #created_at="{ row }">
          <span>{{ formatDate(row.created_at) }}</span>
        </template>
      </t-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { ref, onMounted } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { userApi } from '@/service/index';
import { formatDate } from '@/utils/func';
import SearchBox from '@/components/table-list/components/search-box.vue';
import { useDynamicTableHeight } from '@/hooks/useDynamicTableHeight';

const OPERATION_TYPE_LABEL: Record<number, string> = {
  0: '其他',
  1: '创建',
  2: '更新',
  3: '删除',
  4: '查询',
};

const operationTypeLabel = (type: number) => OPERATION_TYPE_LABEL[type] ?? '其他';

const columns = [
  { colKey: 'permission_name', title: '权限名', width: 300, ellipsis: true },
  { colKey: 'request_path', title: '请求路径', width: 400, ellipsis: true },
  { colKey: 'operation_type', title: '操作类型', width: 200, ellipsis: true },
  { colKey: 'staff_name', title: '用户名', width: 150, ellipsis: true },
  { colKey: 'http_body', title: '请求BODY', ellipsis: true },
  { colKey: 'created_at', title: '创建时间', width: 200, ellipsis: true },
];
const dataLoading = ref(false);
const { tableHeight } = useDynamicTableHeight(['.search-box', '.t-table__pagination'], 100);
const dateParams = ref([]);
const searchData = ref({
  staff_name: null,
  request_path: null,
  permission_name: null,
  operation_type: null,
});
const dataList = ref([]);
const pagination = ref({
  pageSize: 20,
  total: 0,
  current: 1,
});
const onChange = (val: any) => {
  dateParams.value = val;
};
const onSearch = () => {
  pagination.value.current = 1;
  queryData();
};
const onReset = () => {
  searchData.value = {
    staff_name: null,
    request_path: null,
    permission_name: null,
    operation_type: null,
  };
  dateParams.value = [];
  onSearch();
};
const queryData = async () => {
  dataLoading.value = true;
  const { current, pageSize } = pagination.value;
  const { staff_name, request_path, permission_name, operation_type } = searchData.value;
  const params = {
    page_request: {
      page_size: pageSize,
      page_number: current,
    },
    ...(staff_name ? { staff_name } : {}),
    ...(request_path ? { request_path } : {}),
    ...(operation_type !== null && operation_type !== undefined ? { operation_type } : {}),
    ...(permission_name ? { permission_name } : {}),
    ...(dateParams.value.length && dateParams.value[0]
      ? { start_time: dayjs(dateParams.value[0]).format('YYYY-MM-DDTHH:mm:ssZ') }
      : {}),
    ...(dateParams.value.length && dateParams.value[1]
      ? { end_time: dayjs(dateParams.value[1]).format('YYYY-MM-DDTHH:mm:ssZ') }
      : {}),
  };
  userApi
    .ListBrowseLog(params)
    .then((res) => {
      if (res) {
        dataLoading.value = false;
        const { data = [], page_response } = res;
        dataList.value = data;
        pagination.value.total = Number(page_response.count);
      }
    })
    .catch((error) => {
      dataLoading.value = false;
      dataList.value = [];
      pagination.value.total = 0;
      MessagePlugin.error(error.msg);
    });
};
const rehandlePageChange = (curr) => {
  const { current, pageSize } = curr;
  pagination.value.current = current;
  pagination.value.pageSize = pageSize;
  queryData();
};
onMounted(() => onSearch());
</script>

<style lang="less" scoped>
@import '@/style/variables.less';
.list-common-table {
  background-color: var(--td-bg-color-container);
  padding: 0 32px;
  border-radius: var(--td-radius-default);
}
.t-button + .t-button {
  margin-left: var(--td-comp-margin-s);
}
</style>
