<template>
  <div v-if="detailData" v-loading="detailLoading">
    <card-info :cardTitle="'基础信息'" id="基础信息" :isDoubleRow="true">
      <base-table :max-lines="3" :line-height="24" :reserve-space="28">
        <tr class="table-row" v-if="isSubSystem || $route.path === '/ipDetail'">
          <td class="is-odd">所属{{ GLOBAL_TERMS.PROJECT }}:</td>
          <td>
            <a id="instance-info-project" style="margin-right: 0"
              v-for="(items, index) in detailData?.allProjectData"
              @click="handleProjectJump(items?.project_id)">
              {{ items?.project_name ?? '' }}
              <template v-if="index !== detailData?.allProjectData.length - 1">, </template>
            </a>
          </td>
          <td class="is-odd">IP:</td>
          <td>{{ detailData?.ip }}</td>
        </tr>
        <tr v-else>
          <td class="is-odd">IP:</td>
          <td colspan="3">{{ detailData?.ip }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">所属{{ GLOBAL_TERMS.CLUSTER }}:</td>
          <td>
            {{ detailData?.clusters?.toString() || '' }}
          </td>
          <td class="is-odd">内核:</td>
          <td>
            {{ detailData?.os_kernel || '' }}
          </td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">发行版:</td>
          <td>
            <div style="display: flex; flex-direction: row; align-items: center; gap: 8px">
              {{ detailData?.os_name || '' }}
            </div>
          </td>
          <td class="is-odd">UUID:</td>
          <td>{{ base_info?.uuid || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">设备类型:</td>
          <td>
            {{ INSTANCE_SERVER_TYPE_OPTIONS[base_info?.server_type] || '' }}
          </td>
          <td class="is-odd">OpenCloudOS:</td>
          <td>
            {{ base_info?.isOc ? '是' : '否' }}
          </td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">运行时间:</td>
          <td>{{ base_info?.uptime }}</td>
          <td class="is-odd">具体机型:</td>
          <td>{{ base_info?.server_sub_type || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">Agent状态:</td>
          <td>
            <span v-if="agent_info?.agent === 2" :style="{ color: INSTANCE_STATUS_OPTIONS[agent_info?.status]?.color }">
              {{ INSTANCE_STATUS_OPTIONS[agent_info?.status]?.label || '' }}
            </span>
            <span v-else style="color: #D54941;">未安装</span>
          </td>
          <td class="is-odd">Agent版本:</td>
          <td>
            {{ agent_info?.agent_version || '--' }}
          </td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">最近监控上报时间:</td>
          <td colspan="3">
            <span v-if="is_offline_or_stale" style="color: #D54941; background-color: #FEE8E6; padding: 2px 8px; border-radius: 3px; display: inline-block;">
              {{ last_monitor_time }} (监控已离线)
            </span>
            <span v-else>
              {{ last_monitor_time }}
            </span>
          </td>
        </tr>
      </base-table>
    </card-info>

    <card-info class="mt20" :cardTitle="'硬件信息'" id="硬件信息" :isDoubleRow="true">
      <base-table :max-lines="3" :line-height="24" :reserve-space="28">
        <tr class="table-row">
          <td class="is-odd">CPU 架构:</td>
          <td>
            {{ hardware_info?.arch || '' }}
          </td>
          <td class="is-odd">CPU 核数:</td>
          <td>{{ hardware_info?.cpus || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">CPU 型号:</td>
          <td>{{ hardware_info?.model || '' }}</td>
          <td class="is-odd">CPU 主频:</td>
          <td>{{ hardware_info?.mhz || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">内存总量:</td>
          <td>
            {{ hardware_info?.mem_total || '' }}
          </td>
          <td class="is-odd">内存插槽数:</td>
          <td>
            {{ hardware_info?.mem_mem_sockets || '' }}
          </td>
        </tr>

        <tr class="table-row">
          <td class="is-odd">BIOS厂商:</td>
          <td>{{ hardware_info?.bios_vendor || '' }}</td>
          <td class="is-odd">BIOS版本:</td>
          <td>{{ hardware_info?.bios_ver || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">BIOS发布日期:</td>
          <td>
            {{ hardware_info?.bios_release_date || '' }}
          </td>
          <td class="is-odd">主板名:</td>
          <td>{{ hardware_info?.baseboard_product_name || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">主板序列号:</td>
          <td>{{ hardware_info?.baseboard_serial_number || '' }}</td>
          <td class="is-odd">主板制造商:</td>
          <td>{{ hardware_info?.baseboard_manufacturer || '' }}</td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">主板版本:</td>
          <td colspan="3">{{ hardware_info?.baseboard_version || '' }}</td>
        </tr>
      </base-table>
      <card-info class="sub-table" borderLess cardTitle="磁盘信息">
        <pagination-table :data="hardware_info?.disk" :columns="disk_columns" :max-height="300" />
      </card-info>
      <card-info class="sub-table" borderLess cardTitle="PCI编号">
        <pagination-table :data="hardware_info?.pci" :columns="pci_columns" :max-height="300" />
      </card-info>
    </card-info>
    <card-info class="mt20" cardTitle="网络信息" id="网络信息" :isDoubleRow="true">
      <card-info class="sub-table" borderLess cardTitle="网卡">
        <t-table
          row-key="name"
          max-height="300"
          :loading="dataLoading"
          :columns="device_columns"
          :data="displayData"
          :expandIcon="expandIcon"
          :expanded-row="expandedRow"
          :pagination="pagination"
          @page-change="rehandlePageChange"
        />
      </card-info>
    </card-info>
    <card-info class="mt20" cardTitle="系统信息" id="系统信息" :isDoubleRow="true">
      <base-table :max-lines="3" :line-height="24" :reserve-space="28">
        <tr class="table-row">
          <td class="is-odd">启动参数:</td>
          <td>
            <text-ellipsis :content="base_info?.cmdline || ''">
              {{ base_info?.cmdline || '' }}
            </text-ellipsis>
          </td>
          <td class="is-odd">grub配置:</td>
          <td>
            <text-ellipsis :content="base_info?.cmdline">
              {{ base_info?.cmdline || '' }}
            </text-ellipsis>
          </td>
        </tr>
        <tr class="table-row">
          <td class="is-odd">Systemd Version:</td>
          <td colspan="3">{{ system_info?.systemd_version || '' }}</td>
        </tr>
      </base-table>
      <card-info class="sub-table" borderLess cardTitle="用户信息">
        <pagination-table :data="system_info?.users" :columns="user_columns" :max-height="300" />
      </card-info>
    </card-info>

    <card-info class="mt20" cardTitle="软件包" id="软件包">
      <table-card type="2" />
    </card-info>
    <card-info class="mt20" cardTitle="内核模块" id="内核模块">
      <table-card type="3" />
    </card-info>
    <card-info class="mt20" cardTitle="内核参数" id="内核参数">
      <table-card type="4" />
    </card-info>
  </div>
</template>

<script setup lang="tsx">
import { ref, reactive, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import dayjs from 'dayjs';
import { ChevronRightIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import { INSTANCE_SERVER_TYPE_OPTIONS, INSTANCE_STATUS_OPTIONS, GLOBAL_TERMS } from '@/config/global';
import CardInfo from '@/components/card-info/index.vue';
import TableCard from './tableCard.vue';
import BaseTable from '@/components/table-ellipsis/BaseTable.vue';
import TextEllipsis from '@/components/table-ellipsis/TextEllipsis.vue';
import PaginationTable from '@/components/cust-pagination-table/index.vue';
import OSUpdate from '@/assets/os-update.svg';

// 定义 props 类型
interface Props {
  detailData?: any;
  cpu_info?: any;
  isSubSystem?: boolean;
  detailLoading?: boolean;
}

// 定义 props
const props = withDefaults(defineProps<Props>(), {
  detailData: () => null,
  cpu_info: () => null,
  isSubSystem: false,
  detailLoading: false,
});

// 获取路由实例
const route = useRoute();
const router = useRouter();

// 响应式数据
const loading = ref(false);
const displayData = ref([]);
const dataLoading = ref(false);

const pagination = reactive({
  pageSize: 20,
  total: 0,
  current: 1,
});

// 表格列配置
const user_columns = [
  { colKey: 'name', title: '用户名' },
  { colKey: 'group', title: '用户组' },
  { colKey: 'last_login', title: '最后一次登录' },
];

const device_columns = [
  { colKey: 'name', title: '网卡名', width: 100 },
  { colKey: 'mac', title: 'mac地址', width: 100 },
  { colKey: 'ip', title: 'IP', width: 200, ellipsis: true },
];

const pci_columns = [
  { colKey: 'name', title: '名称', width: 200, ellipsis: true },
  { colKey: 'number', title: 'PCI编号', width: 100, ellipsis: true },
  { colKey: 'vendor', title: 'PCI厂商', width: 100, ellipsis: true },
];

const disk_columns = [
  { colKey: 'device', title: '磁盘名', width: 160, ellipsis: true },
  { colKey: 'name', title: '挂载点', width: 100, ellipsis: true },
  { colKey: 'total', title: '总大小', width: 100, ellipsis: true },
  { colKey: 'available', title: '剩余量', width: 100, ellipsis: true },
  { colKey: 'filesystem', title: '文件系统', width: 100, ellipsis: true },
];

// 表格渲染函数
const expandIcon = () => <ChevronRightIcon />;

const expandedRow = (h: any, { row }: any) => (
  <div class="more-detail">
    <p>
      <b style="color: #7e7c7c;">接收数据：</b>
      <span>{row.rcv_bytes}</span>
    </p>
    <p>
      <b style="color: #7e7c7c;">发送数据：</b>
      <span>{row.snd_bytes}</span>
    </p>
    <p>
      <b style="color: #7e7c7c;">发送数据包：</b>
      <span>{row.snd_packets}</span>
    </p>
    <p>
      <b style="color: #7e7c7c;">接收丢包：</b>
      <span>{row.rcv_drops}</span>
    </p>
    <p>
      <b style="color: #7e7c7c;">发送丢包：</b>
      <span>{row.snd_drops}</span>
    </p>
  </div>
);

// 计算属性
const base_info = computed(() => props.detailData?.base || null);
const asset_info = computed(() => props.detailData?.asset || null);
const hardware_info = computed(() => props.detailData?.hardware || null);
const network_info = computed(() => props.detailData?.network || null);
const system_info = computed(() => props.detailData?.system || null);
const agent_info = computed(() => props.detailData?.agent || null);
const last_monitor_time = computed(() =>
  agent_info.value?.last_monitor_at
    ? dayjs(agent_info.value.last_monitor_at).format('YYYY-MM-DD HH:mm:ss')
    : '--'
);
const is_offline_or_stale = computed(() => agent_info.value?.agent === 2 && agent_info.value?.status === 3);
const instance_ip = computed(() => props.detailData?.ip || route.query?.ip || '');
const dynamicComponent = computed(() => OSUpdate);

// 方法
const formatDate = (value: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '');

const handleProjectJump = (id: string) => {
  if (id && id !== '-1') {
    const routeData = router.resolve({
      path: '/instance/instance',
      query: { project_id: id },
    });
    router.push(routeData.fullPath);
  }
};

const rehandlePageChange = (curr: any) => {
  const { current, pageSize } = curr;
  pagination.current = current;
  pagination.pageSize = pageSize;
  queryData();
};

const queryData = () => {
  try {
    dataLoading.value = true;
    displayData.value = [];
    if (network_info.value?.net_device) {
      const { current, pageSize } = pagination;
      pagination.total = (network_info.value?.net_device || []).length;
      setTimeout(() => {
        displayData.value = (network_info.value?.net_device || []).slice((current - 1) * pageSize, current * pageSize);
        dataLoading.value = false;
      }, 150);
    } else {
      dataLoading.value = false;
      displayData.value = [];
      pagination.total = 0;
    }
  } catch (error: any) {
    dataLoading.value = false;
    displayData.value = [];
    pagination.total = 0;
    MessagePlugin.error(error.msg);
  }
};

// 监听器
watch(
  () => network_info.value?.net_device,
  () => queryData(),
  { immediate: true },
);
</script>
<style lang="less" scoped>
.double-rows-container {
  display: flex;
  .rows-container {
    &:nth-child(1) {
      background-color: red;
    }
  }
}
.sub-table {
  &:deep(.card-info-title) {
    font-weight: 500 !important;
    &:before {
      display: none;
    }
  }
}
</style>
