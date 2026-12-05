<template>
  <div>
    <t-form
      labelAlign="left"
      ref="formRef"
      layout="inline"
      :data="searchData"
      :label-width="80"
      colon
      @submit="onSearch"
      :style="{ marginBottom: '8px' }"
    >
      <t-form-item v-if="type === '2'" label="arch" name="arch">
        <t-select
          v-model="searchData.arch"
          clearable
          placeholder="请选择arch"
          style="width: 200px"
          :popup-props="{ overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` }) }"
          @clear="onSearch"
        >
          <t-option v-for="(item, index) in ARCH_OPTIONS" :value="item.value" :label="item.label" :key="index">
          </t-option>
        </t-select>
      </t-form-item>
      <t-form-item label="关键字" name="keyword">
        <t-input
          v-model="searchData.keyword"
          :placeholder="placeholder"
          style="width: 200px"
          clearable
          @clear="onSearch"
        />
      </t-form-item>
      <t-button id="instance-table-search" variant="outline" type="submit" style="margin-right: 16px">
        <template #icon><search-icon /></template>
        查询
      </t-button>
    </t-form>
    <div class="table-container">
      <!-- 表格内容 -->
      <t-table
        hover
        stripe
        :loading="dataLoading"
        verticalAlign="middle"
        :data="displayData"
        :max-height="400"
        :columns="columns"
        :rowKey="`${rowKey}_${type}`"
        :pagination="pagination"
        @page-change="rehandlePageChange"
      >
        <template #下游模块="{ row }">
          <div class="flex-start-center" style="gap: 4px">
            下游模块
            <t-tooltip content="下游模块依赖上游模块才能运行">
              <t-icon name="help-circle" />
            </t-tooltip>
          </div>
        </template>
        <template #collect_time="{ row }">
          <span>{{ formatDate(row.collect_time) }}</span>
        </template>
      </t-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import dayjs from 'dayjs';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { projectsApi } from '@/service/index';
import { ARCH_OPTIONS } from '@/config/global';

// Props定义
const props = defineProps({
  type: {
    type: String,
    default: '2',
  },
});

// 路由
const route = useRoute();

// 响应式数据
const formRef = ref(null);
const dataLoading = ref(false);
const rowKey = ref('index');

const searchData = reactive({
  keyword: null,
  arch: null,
});

const data = ref([]);
const displayData = ref([]); // 用于显示的数据

const pagination = reactive({
  pageSize: 20,
  total: 0,
  current: 1,
});

// 表格列配置
const columns_package = [
  {
    width: 240,
    colKey: 'name',
    title: '包名',
    ellipsis: true,
  },
  {
    colKey: 'version',
    title: '版本',
    width: 160,
    ellipsis: true,
  },
  {
    colKey: 'release',
    title: 'Release',
    width: 160,
    ellipsis: true,
  },
  {
    width: 100,
    colKey: 'arch',
    title: 'arch',
    ellipsis: true,
  },
  {
    colKey: 'collect_time',
    title: '采集时间',
    width: 150,
    ellipsis: true,
  },
];

const columns_patch = [
  {
    width: 150,
    colKey: 'name',
    title: '模块名',
    ellipsis: true,
  },
  {
    width: 100,
    colKey: 'size',
    title: '大小（Byte）',
    ellipsis: true,
  },
  {
    width: 80,
    colKey: 'load_count',
    title: '使用数',
    ellipsis: true,
  },
  {
    width: 80,
    colKey: 'dependencies',
    title: '下游模块',
    ellipsis: true,
  },
  {
    width: 100,
    colKey: 'offset',
    title: '偏移地址',
    ellipsis: true,
  },
  {
    width: 80,
    colKey: 'status',
    title: '模块状态',
    ellipsis: true,
  },
  {
    colKey: 'collect_time',
    title: '采集时间',
    width: 100,
    ellipsis: true,
  },
];

const columns_kernel = [
  {
    colKey: 'name',
    title: '参数名',
    ellipsis: true,
  },
  {
    colKey: 'value',
    title: '值',
    ellipsis: true,
  },
];

// 计算属性
const columns = computed(() =>
  props.type === '2' ? columns_package : props.type === '3' ? columns_patch : columns_kernel,
);

const placeholder = computed(() =>
  props.type === '2' ? '请输入包名' : props.type === '3' ? '请输入模块名' : '请输入内核参数名',
);

const isSubSystem = false;

const formatDate = (value) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '');

// 软件包信息
const queryData = async () => {
  dataLoading.value = true;
  const { project_id, ip } = route.query;
  const { current, pageSize } = pagination;
  searchData.keyword = searchData.keyword?.trim();
  const { keyword, arch } = searchData;
  const params = {
    project_id,
    ...(keyword ? { keyword } : {}),
    ...(arch ? { arch } : {}),
    ...(ip ? { ip } : {}),
  };
  const request_item =
    props.type === '2'
      ? 'getInstancePackageInfo'
      : props.type === '3'
        ? 'getInstancePatchInfo'
        : 'fetchListInstanceSystemArgs';

  try {
    const responseData = await projectsApi[request_item]({ ...params });

    if (responseData) {
      const { packages = [], patches = [], system_args = [], page_response } = responseData;
      const rawData = props.type === '2' ? packages : props.type === '3' ? patches : system_args;

      // 对内核模块数据进行排序优化
      if (props.type === '3') {
        rawData.sort((a, b) => {
          if (a.name.startsWith('livepatch') && !b.name.startsWith('livepatch')) {
            return -1;
          }
          if (!a.name.startsWith('livepatch') && b.name.startsWith('livepatch')) {
            return 1;
          }
          return 0;
        });
      }

      data.value = rawData;
      displayData.value = rawData.slice((current - 1) * pageSize, current * pageSize);
      pagination.total = Number(page_response?.count || rawData.length);
    } else {
      data.value = [];
      displayData.value = [];
      pagination.total = 0;
    }
  } catch (error) {
    data.value = [];
    displayData.value = [];
    pagination.total = 0;
    MessagePlugin.error(error.msg);
  } finally {
    dataLoading.value = false;
  }
};

const onSearch = () => {
  pagination.current = 1;
  data.value = [];
  displayData.value = [];
  queryData();
};

const rehandlePageChange = (curr) => {
  dataLoading.value = true;
  const { current, pageSize } = curr;
  pagination.current = current;
  pagination.pageSize = pageSize;
  setTimeout(() => {
    displayData.value = data.value.slice((current - 1) * pageSize, current * pageSize);
    dataLoading.value = false;
  }, 150);
};

// 生命周期
onMounted(() => {
  onSearch();
});
</script>

<style lang="less" scoped>
// 优化表格性能
:deep(.t-table) {
  .t-table__content {
    // 启用硬件加速
    transform: translateZ(0);
    will-change: transform;
  }

  // 优化滚动性能
  .t-table__body {
    overflow-anchor: none;
  }

  // 减少重绘
  .t-table__row {
    contain: layout style paint;
  }
}
</style>
