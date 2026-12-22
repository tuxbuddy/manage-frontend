<template>
  <div class="list-common-table">
    <!-- 条件选项 -->
    <search-box @submit="onSearch" @reset="onReset">
      <t-form labelAlign="left" layout="inline" :label-width="0" colon>
        <t-form-item name="type">
          <t-input-adornment prepend="命令标题：">
            <t-input
              v-model="searchData.type"
              clearable
              filterable
              placeholder="命令标题"
              @enter="onSearch"
              @clear="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="ip">
          <t-input-adornment prepend="IP：">
            <t-input
              v-if="!!props.initIp"
              :disabled="!!props.initIp"
              v-model="searchData.ip"
              placeholder="请输入IP"
              clearable
              @clear="onSearch"
              @enter="onSearch"
            />
						<t-select v-else v-model="searchData.ip" clearable filterable :remote-methods="remoteMethods" :loading="ipLoading" :options="ipOptions" placeholder="请选择IP" @clear="onSearch" @change="(val) => {
							searchData.ip = val;
							if (val) onSearch();
						}" />
					</t-input-adornment>
        </t-form-item>
        <t-form-item name="状态">
          <t-input-adornment prepend="状态：">
            <t-select
              v-model="searchData.status"
              placeholder="请选择状态"
              clearable
              filterable
              :options="statusOptions"
              @clear="onSearch"
              @change="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="操作人">
          <t-input-adornment prepend="操作人：">
            <t-input
              v-model="searchData.operator"
              placeholder="请输入操作人"
              clearable
              @clear="onSearch"
              @enter="onSearch"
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
        :data="data"
        :columns="columns"
        :loading="dataLoading"
        :max-height="tableHeight"
        rowKey="index"
        :pagination="pagination"
        @page-change="rehandlePageChange"
      >
        <template #create_time="{ row }">
          <span>{{ formatDate(row.create_time) }}</span>
        </template>
        <template #status="{ row }">
          <t-tag v-if="row.status === 'success'" theme="success" variant="light">已完成</t-tag>
          <t-tag v-else-if="row.status === 'running'" theme="primary" variant="light">
            <template #icon>
              <loading-icon />
            </template>
            执行中
          </t-tag>
          <t-tag v-else theme="danger" variant="light">{{ row.status === 'failed' ? '执行失败' : '执行超时' }}</t-tag>
        </template>
        <template #op="{ row }">
          <a id="command-helper-logs" class="t-button-link" @click="jump(row)">查看详情</a>
          <a class="t-button-link" style="margin-left: 10px;" @click="handleRerunClick(row)">重跑</a>
        </template>
      </t-table>
    </div>
  </div>
</template>
<script setup lang="tsx">
import { resolveErrorMessage } from '@/manage/notify';
import { debounce } from 'lodash';
import { ref, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { formatDate } from '@/utils/func';
import { LoadingIcon } from 'tdesign-icons-vue-next';
import { monitorApi, projectsApi } from '@/service/index';
import SearchBox from '@/components/table-list/components/search-box.vue';
import { useDynamicTableHeight } from '@/hooks/useDynamicTableHeight';

const dataLoading = ref(false);
const columns = [
  { colKey: 'serial-number', width: 80, title: '序号' },
  { colKey: 'type', title: '命令标题', width: 100, ellipsis: true },
  { colKey: 'ip', title: 'IP', width: 100, ellipsis: true },
  { colKey: 'operator', title: '操作人', width: 100, ellipsis: true },
  { colKey: 'create_time', title: '操作时间', width: 160, ellipsis: true },
  { colKey: 'status', title: '状态', width: 100 },
  { align: 'left', fixed: 'right', width: 150, colKey: 'op', title: '操作' },
];
const props = defineProps({
  initIp: {
    type: String,
    default: () => null,
  },
});
const emit = defineEmits(['rerun']);
const { tableHeight } = useDynamicTableHeight(['.search-box', '.t-table__pagination'], 300);
const route = useRoute();
const router = useRouter();
const data = ref([]);
const ipLoading = ref(false);
const ipOptions = ref([]);
const searchData = ref({
  type: null,
  ip: null,
  status: null,
  operator: null,
});
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
});
const statusOptions = [
  {
    label: '执行中',
    value: 'running',
  },
  {
    label: '已完成',
    value: 'success',
  },
  {
    label: '执行失败',
    value: 'failed',
  },
  {
    label: '执行超时',
    value: 'timeout',
  },
];

// 定时器相关变量
const pollingTimer = ref(null);
const isPolling = ref(false);

// 清除定时器
const clearPollingTimer = () => {
  if (pollingTimer.value) {
    clearInterval(pollingTimer.value);
    pollingTimer.value = null;
    isPolling.value = false;
  }
};

const remoteMethods = debounce(async (keyword = '') => {
  try {
    ipLoading.value = true;
    const { project_id } = route.query;
    const params = {
      project_id: Number(project_id),
      ...(keyword ? { keyword } : {}),
    };
    const { ips = [] } = await projectsApi.fetchListInstanceIPs(params);
    ipOptions.value = ips.map((item) => ({
      label: item,
      value: item,
    }));
    ipLoading.value = false;
  } catch (error) {
    ipLoading.value = false;
    MessagePlugin.error(resolveErrorMessage(error));
  }
});

// 检查是否有运行中的任务
const hasRunningTasks = (actions) => actions && actions.some((item) => item.status === 'running');

// 启动定时器
const startPolling = () => {
  if (isPolling.value) return; // 避免重复启动定时器

  isPolling.value = true;
  pollingTimer.value = setInterval(async () => {
    await queryData();
  }, 5000); // 每10秒查询一次
};

const queryData = async () => {
  try {
    dataLoading.value = true;
    const { type, ip, status, operator } = searchData.value;
    const { project_id } = route.query;
    const { current, pageSize } = pagination.value;
    const params = {
      ...(type ? { type } : {}),
      ...(ip ? { ip } : {}),
      ...(status ? { status } : {}),
      ...(operator ? { operator } : {}),
      ...(project_id && route.path.indexOf('ipDetail') === -1 ? { project_id } : {}),
      page_request: {
        page_size: pageSize,
        page_number: current,
      },
    };
    const { actions, page_response } = await monitorApi.fetchListActions(params);
    data.value = actions;
    pagination.value.total = Number(page_response.count);

    // 检查是否有运行中的任务，如果有则启动定时器
    if (hasRunningTasks(actions)) {
      startPolling();
    } else {
      clearPollingTimer();
    }
    dataLoading.value = false;
  } catch (error) {
    data.value = [];
    pagination.value.total = 0;
    dataLoading.value = false;
    MessagePlugin.error(resolveErrorMessage(error));
    clearPollingTimer(); // 出错时清除定时器
  }
};
const onSearch = () => {
  pagination.value.current = 1;
  queryData();
};
const onReset = () => {
  searchData.value = {
    type: null,
    ip: props.initIp ?? null,
    status: null,
    operator: null,
  };
  onSearch();
};
const rehandlePageChange = (curr) => {
  const { current, pageSize } = curr;
  pagination.value.current = current;
  pagination.value.pageSize = pageSize;
  queryData();
};
const jump = (row) => {
  const { ip, task_id } = row;
  const { project_id } = route.query;
  if (route.path.indexOf('ipDetail') > -1) {
    router.push(`/ipDetailCommandLog?task_id=${task_id || 0}&ip=${ip}`);
  } else {
    router.push(`/monitor/commandHelper/log?task_id=${task_id || 0}&ip=${ip}&project_id=${project_id}`);
  }
};
const handleRerunClick = (row) => {
  emit('rerun', row);
};
onMounted(async () => {
  searchData.value.ip = props.initIp ?? null;
  await onSearch();
  if (!props.initIp) {
    remoteMethods();
  }
});

// 组件卸载时清除定时器，防止内存泄漏
onUnmounted(() => {
  clearPollingTimer();
});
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
