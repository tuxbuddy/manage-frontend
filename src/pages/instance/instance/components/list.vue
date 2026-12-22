<template>
  <div :class="{ 'list-common-table': !isHome }">
    <!-- 主机统计卡片（仅在主机列表页展示） -->
    <div v-if="!isHome && !isWorkbench" class="instance-stats-header">
      <div
        v-for="(item, index) in statsOptions"
        :key="index"
        class="instance-stats-item"
        :class="{ 'is-alert': index === 3 && Number(item.num) > 0 }"
        @click="jumpInstance(index)"
      >
        <div class="stats-title">{{ item.label }}</div>
        <div
          class="stats-num"
          :style="{ color: index === 3 && Number(item.num) > 0 ? '#f5222d' : 'var(--td-text-color-primary)' }"
        >
          {{ item.num }}
        </div>
        <div class="stats-tips">
          <span>{{ item.tips }}</span>
          <span :style="{ color: formatRate(item.rate, index), fontWeight: 600, marginLeft: '6px' }">
            {{ (!isFinite(item.rate as number) || isNaN(item.rate as number)) ? 0 : item.rate }}%
          </span>
        </div>
        <div v-if="item.status_count" class="status-count-block">
          <span class="status-count-item">
            <span class="status-dot" style="background:#0052d9" />初始化 {{ (item.status_count as any).init || 0 }}
          </span>
          <span class="status-count-item">
            <span class="status-dot" style="background:#008858" />在线 {{ (item.status_count as any).online || 0 }}
          </span>
          <span class="status-count-item">
            <span class="status-dot" style="background:#f5222d" />离线 {{ (item.status_count as any).offline || 0 }}
          </span>
        </div>
      </div>
    </div>
    <!-- 工具按钮栏 -->
    <tool-box
      :showExport="
        !isWorkbench &&
        true
      "
      showColumnController
      :showCreate="
        
        !isWorkbench &&
        true
      "
      :createBtn="`关联${GLOBAL_TERMS.INSTANCE}`"
      hideCreateIcon
      :tipsContent="`将${GLOBAL_TERMS.INSTANCE} IP 关联到指定${GLOBAL_TERMS.CLUSTER}。本步骤不会自动安装 Agent，Agent 在主机自行部署 oc-agent 后会自动上报状态`"
      :downloading="downloading"
      @create="isShowFormModal = true"
      @export="downloadList"
      @openController="columnControllerVisible = true"
    />
    <!-- 条件选项 -->
    <search-box :autoShowMore="false" @submit="onSearch" @reset="onReset">
      <t-form labelAlign="left" layout="inline" :label-width="0" colon>
        <template v-if="!isWorkbench">
          <t-form-item name="cluster_id">
            <t-input-adornment :prepend="`${GLOBAL_TERMS.CLUSTER}：`">
              <t-select
                clearable
                filterable
                v-model="searchData.cluster_id"
                :placeholder="`请选择${GLOBAL_TERMS.CLUSTER}`"
                @clear="onSearch"
              >
                <t-option v-for="(item, index) in clusterOptions" :value="item.id" :label="item.name" :key="index" />
              </t-select>
            </t-input-adornment>
          </t-form-item>
          <t-form-item name="asset_id">
            <t-input-adornment prepend="固资：">
              <t-input v-model="searchData.asset_id" placeholder="请输入固资" clearable @clear="onSearch" @enter="onSearch" />
            </t-input-adornment>
          </t-form-item>
          <t-form-item name="status">
            <t-input-adornment prepend="Agent 状态：">
              <t-select
                v-model="searchData.status"
                clearable
                placeholder="请选择 Agent 状态"
                @clear="onSearch"
                @change="(val) => { searchData.status = val; if (val) onSearch(); }"
              >
                <t-option :value="1" label="初始化" />
                <t-option :value="2" label="设备在线" />
                <t-option :value="3" label="设备离线" />
              </t-select>
            </t-input-adornment>
          </t-form-item>
          <t-form-item name="ip">
            <t-input-adornment prepend="IP：">
              <t-select
                v-model="searchData.ip"
                clearable
                filterable
                :remote-methods="remoteMethods"
                :loading="ipLoading"
                :options="ipOptions"
                placeholder="请选择 IP"
                @clear="onSearch"
                @change="(val) => { searchData.ip = val; if (val) onSearch(); }"
              />
            </t-input-adornment>
          </t-form-item>
          <t-form-item name="os_name">
            <t-input-adornment prepend="发行版：">
              <t-cascader
                check-strictly
                clearable
                :popupProps="{ overlayClassName: 'specCas' }"
                v-model="os_name"
                placeholder="请选择发行版"
                :options="OSoptions"
                :load="OSload"
                @focus="fetchOSNameList"
              />
            </t-input-adornment>
          </t-form-item>
          <t-form-item name="os_kernel">
            <t-input-adornment prepend="内核版本：">
              <t-cascader
                check-strictly
                clearable
                :popupProps="{ overlayClassName: 'specCas' }"
                v-model="os_kernel"
                placeholder="请选择内核版本"
                :options="KernelOptions"
                :load="KernelLoad"
                @focus="fetchListKernelReleases"
              />
            </t-input-adornment>
          </t-form-item>
        </template>
        <template v-else>
          <t-form-item name="asset_id">
            <t-input-adornment prepend="固资：">
              <t-input v-model="searchData.asset_id" placeholder="请输入固资" clearable @clear="onSearch" />
            </t-input-adornment>
          </t-form-item>
          <t-form-item name="ip">
            <t-input-adornment prepend="IP：">
              <t-select
                v-model="searchData.ip"
                clearable
                filterable
                :remote-methods="remoteMethods"
                :loading="ipLoading"
                :options="ipOptions"
                placeholder="请选择 IP"
                @clear="onSearch"
              />
            </t-input-adornment>
          </t-form-item>
          <template v-if="isHome">
            <t-form-item name="os_name">
              <t-input-adornment prepend="发行版：">
                <t-cascader
                  check-strictly
                  clearable
                  :popupProps="{ overlayClassName: 'specCas' }"
                  v-model="os_name"
                  placeholder="请选择发行版"
                  :options="OSoptions"
                  :load="OSload"
                  @focus="fetchOSNameList"
                />
              </t-input-adornment>
            </t-form-item>
            <t-form-item name="os_kernel">
              <t-input-adornment prepend="内核版本：">
                <t-cascader
                  check-strictly
                  clearable
                  :popupProps="{ overlayClassName: 'specCas' }"
                  v-model="os_kernel"
                  placeholder="请选择内核版本"
                  :options="KernelOptions"
                  :load="KernelLoad"
                  @focus="fetchListKernelReleases"
                />
              </t-input-adornment>
            </t-form-item>
          </template>
        </template>
      </t-form>
    </search-box>
    <!-- 表格部分 -->
    <div class="table-container">
      <t-table
        :loading="dataLoading"
        stripe
        hover
        verticalAlign="middle"
        :data="tableData"
        :columns="columns"
        rowKey="index"
        v-model:displayColumns="displayColumns"
        v-model:columnControllerVisible="columnControllerVisible"
        :rowHeight="40"
        :max-height="tableHeight"
        :columnController="columnController"
        :pagination="pagination"
        @page-change="rehandlePageChange"
      >
        <template #project_id="{ row }">
          <span>{{ row.projects.map((v) => v.project_name)?.join(' | ') || '' }}</span>
        </template>
        <template #cluster_id="{ row }">
          <span>{{ formatClusters(row) }}</span>
        </template>
        <template #business="{ row }">
          <div
            v-if="row.business && typeof row.business !== 'string'"
            style="
              max-height: 110px;
              max-width: 220px;
              overflow-y: auto;
              overflow-x: hidden;
              text-overflow: ellipsis;
              white-space: nowrap;
            "
          >
            <template v-for="(item, i) in row.business">
              <t-tooltip placement="top-left" :content="getBusinessText(row.business)">
                <span>
                  {{ item.business_level1_name ? `${item.business_level1_name} - ` : '' }}
                  {{ item.business_level2_name ? `${item.business_level2_name} - ` : '' }}
                  {{ item.business_level3_name ? `${item.business_level3_name} - ` : '' }}
                </span>
              </t-tooltip>
            </template>
          </div>
          <div v-else>...</div>
        </template>
        <template #agent="{ row }">
          <t-tag :theme="INSTANCE_AGENT_STATUS_OPTIONS[row.agent]?.theme ?? 'default'" variant="light-outline">
            {{ INSTANCE_AGENT_STATUS_OPTIONS[row.agent]?.label || '' }}
          </t-tag>
        </template>
        <template #status="{ row }">
          <span :style="{ color: INSTANCE_STATUS_OPTIONS[row?.status]?.color }">{{
            INSTANCE_STATUS_OPTIONS[row?.status]?.label
          }}</span>
        </template>
        <template #op="{ row }">
          <a id="instance-list-detail" class="t-button-link" @click="onLinkToDetail(row)">查看详情</a>
          <a id="instance-list-delete" v-if="canDeleteInstance(row) && true" class="t-button-link danger-link" @click="deleteInstance(row)">{{ `删除${GLOBAL_TERMS.INSTANCE}` }}</a>
        </template>
      </t-table>
    </div>
    <add-form
      ref="addForm"
      
      :isShow="isShowFormModal"
      @close="isShowFormModal = false"
      @confirm="onCreateSubmit"
      @refresh="onRefresh"
    >
    </add-form>
  </div>
</template>

<script setup lang="tsx">
import { resolveErrorMessage } from '@/manage/notify';
import { ref, computed, onMounted, watch } from 'vue';
import debounce from 'lodash/debounce';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin, DialogPlugin } from 'tdesign-vue-next';
import { projectsApi } from '@/service/index';
import { INSTANCE_STATUS_OPTIONS, INSTANCE_AGENT_STATUS_OPTIONS, GLOBAL_TERMS } from '@/config/global';
import AddForm from './addForm.vue';
import { getUserStore } from '@/store/modules/user';
import { DEFAULT_COLUMNS, DYNAMIC_COLUMNS } from './columns';
import { useDynamicTableHeight } from '@/hooks/useDynamicTableHeight';
import ToolBox from '@/components/table-list/components/tool-box.vue';
import SearchBox from '@/components/table-list/components/search-box.vue';
import getDownloadFilename from './downloadFilename';

const { tableHeight } = useDynamicTableHeight(['.instance-stats-header', '.tool-box', '.search-box', '.pagination-part'], 220);
const route = useRoute();
const router = useRouter();
const userStore = getUserStore();
const addForm = ref(null);
const isShowFormModal = ref(false);
const hasAuth = ref(false);
const downloading = ref(false);
const columnControllerVisible = ref(false);
const projectOptions = ref(userStore.allProjectList || []);
const clusterOptions = ref([]);
const OSoptions = ref([]);
const KernelOptions = ref([]);
const os_name = ref(null);
const os_kernel = ref(null);
const ipLoading = ref(false);
const ipOptions = ref([]);
const searchData = ref({
  os_name: null,
  os_kernel: null,
  status: null,
  cluster_id: null,
  project_id: null,
  ip: null,
  asset_id: null,
});
const dataLoading = ref(false);
let tableData = [];
const columns = [
  { colKey: 'ip', title: 'IP', width: 120, ellipsis: true },
  { colKey: 'cluster_id', title: `${GLOBAL_TERMS.CLUSTER}`, width: 120, ellipsis: true },
  { colKey: 'asset_id', title: '固资', width: 120, ellipsis: true },
  { colKey: 'os_name', title: '发行版', width: 250, ellipsis: true },
  { colKey: 'os_kernel', title: '内核版本', width: 200, ellipsis: true },
  { colKey: 'status', title: 'Agent状态', width: 120, ellipsis: true },
  { colKey: 'agent_version', title: 'Agent版本', width: 120, ellipsis: true },
  // 动态字段
  { colKey: 'server_sub_type', title: '设备类型', width: 100, ellipsis: true },
  { colKey: 'agent', title: '是否安装Agent', width: 120, ellipsis: true },
  { align: 'left', fixed: 'right', width: 140, colKey: 'op', title: '操作' },
];
const displayColumns = ref(DEFAULT_COLUMNS);
const pagination = ref({
  current: 1,
  pageSize: 50,
  total: 0,
  pageEllipsisMode: 'both-ends',
  foldedMaxPageBtn: 10,
});
const columnController = computed(() => ({
  hideTriggerButton: true,
  fields: [...DEFAULT_COLUMNS, ...DYNAMIC_COLUMNS],
  dialogProps: { preventScrollThrough: true },
}));
const isWorkbench = computed(() => route.path.indexOf('/workbench') > -1 || route.path === '/home');
const isHome = computed(() => route.path === '/home');

// 主机统计卡片
const statsOptions = ref([
  { label: `${GLOBAL_TERMS.INSTANCE}总数`, key: 'machine_count', num: 0, tips: 'Agent覆盖率', rate: 0, color: '#0052d9', status_count: null as any },
  { label: '物理机', key: 'physical_machine_count', num: 0, tips: 'Agent覆盖率', rate: 0, color: '#0052d9', status_count: null },
  { label: '虚拟机', key: 'virtual_machine_count', num: 0, tips: 'Agent覆盖率', rate: 0, color: '#0052d9', status_count: null },
  { label: 'Agent离线主机', key: 'offline_count', num: 0, tips: '占比', rate: 0, color: '#f5222d', status_count: null },
]);
const formatRate = (rate: number, index: number) => {
  if (rate > 0) return index === 3 ? '#f5222d' : '#008858';
  return 'rgba(0, 0, 0, 0.4)';
};
const jumpInstance = (index: number) => {
  const { project_id, cluster_id } = route.query;
  const base = `/instance/instance`;
  const query: Record<string, any> = {};
  if (project_id) query.project_id = project_id;
  if (cluster_id) query.cluster_id = cluster_id;
  if (index === 1) query.machine_type = 1;
  else if (index === 2) query.machine_type = 2;
  else if (index === 3) query.status = 3;
  router.push({ path: base, query });
};
const fetchStats = async () => {
  try {
    const { project_id } = route.query;
    const res: any = await projectsApi.fetchOverview({ project_id });
    const total = Number(res?.machine_count || 0);
    const agentInstalled = Number(res?.agent_installed_count || 0);
    const physicalTotal = Number(res?.physical_machine_count || 0);
    const virtualTotal = Number(res?.virtual_machine_count || 0);
    const physicalAgent = Number(res?.physical_agent_installed_count || 0);
    const virtualAgent = Number(res?.virtual_agent_installed_count || 0);
    const offline = Number(res?.offline_count || 0);
    statsOptions.value.forEach((item) => {
      let num = 0;
      let rate = 0;
      if (item.key === 'machine_count') {
        num = total;
        rate = total > 0 ? Number(((agentInstalled / total) * 100).toFixed(2)) : 0;
      } else if (item.key === 'physical_machine_count') {
        num = physicalTotal;
        rate = physicalTotal > 0 ? Number(((physicalAgent / physicalTotal) * 100).toFixed(2)) : 0;
      } else if (item.key === 'virtual_machine_count') {
        num = virtualTotal;
        rate = virtualTotal > 0 ? Number(((virtualAgent / virtualTotal) * 100).toFixed(2)) : 0;
      } else if (item.key === 'offline_count') {
        num = offline;
        rate = total > 0 ? Number(((offline / total) * 100).toFixed(2)) : 0;
      }
      item.num = num;
      item.rate = rate;
      if (item.key === 'machine_count') {
        item.status_count = {
          init: Number(res?.init_count || 0),
          online: Number(res?.online_count || 0),
          offline: Number(res?.offline_count || 0),
        };
      }
    });
  } catch {
    // 统计数据加载失败不影响列表
  }
};
const canDeleteInstance = (row: any) => {
  if (row.project_id === '1' && row.cluster_id === '2' && row.status === 2) return false;
  return true;
};
// 查询
const onSearch = () => {
  pagination.value.current = 1;
  queryData();
};
const queryData = async (isFirst = false) => {
  dataLoading.value = true;
  searchData.value.asset_id = searchData.value.asset_id?.trim();
  const { current, pageSize } = pagination.value;
  const { cluster_id, project_id, os_name, os_kernel, status, ip, asset_id } = searchData.value;
  const query_os_kernel_version = route.query?.os_kernel_version;
  const real_project_id = route.query.project_id;
  const params = {
    ...(cluster_id ? { cluster_id } : {}),
    ...(ip ? { ip_list: ip.split(/[,\s;\\|/]+/) } : {}),
    ...(status ? { status: Number(status) } : {}),
    ...(asset_id ? { asset_id } : {}),
    ...(real_project_id ? { project_id: real_project_id } : {}),
    ...(os_name
      ? OSoptions.value.findIndex((v) => v.value === os_name) > -1
        ? { os_name_version: [os_name] }
        : { os_name: [os_name] }
      : {}),
    ...(os_kernel
      ? KernelOptions.value.findIndex((v) => v.value === os_kernel) > -1 || isFirst
        ? { os_kernel_version: [os_kernel] }
        : query_os_kernel_version
          ? { os_kernel_version: [os_kernel] }
          : { os_kernel: [os_kernel] }
      : {}),
    page_request: { page_size: pageSize, page_number: current }
  };
  projectsApi
      .getClusterInstanceMappingsList({ ...params })
      .then((data) => {
        if (data) {
          dataLoading.value = false;
          const { instances = [], page_response } = data;
          tableData = instances;
          pagination.value.total = Number(page_response.count);
        }
      })
      .catch((error) => {
        dataLoading.value = false;
        MessagePlugin.error(resolveErrorMessage(error));
      });
};
const onQueryClusterData = () => {
  try {
    const real_project_id = route.query.project_id;
    clusterOptions.value = projectOptions.value.find((v) => v.id === real_project_id)?.cluster_info || [];
    hasAuth.value = true;
  } catch (error) {
    clusterOptions.value = [];
    hasAuth.value = false;
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
const rehandlePageChange = (pageInfo) => {
  const { current, pageSize } = pageInfo;
  pagination.value.current = current;
  pagination.value.pageSize = pageSize;
  queryData();
};
const onReset = () => {
  searchData.value = {
    os_name: null,
    os_kernel: null,
    status: null,
    cluster_id: null,
    project_id: null,
    ip: null,
    asset_id: null,
  };
  os_name.value = null;
  os_kernel.value = null;
  onSearch();
};
// 获取发行版列表
const fetchOSNameList = () => {
  const { project_id, cluster_id, os_name } = searchData.value;
  if (os_name) return;
  const real_project_id = route.query.project_id;
  const method = 'getOSNameList';
  projectsApi[method]({
    ...(cluster_id ? { cluster_id } : {}),
    ...(real_project_id ? { project_id: real_project_id } : {}),
  })
    .then((data) => {
      const { versions = [] } = data;
      const list = versions.map((v) => ({
        label: v.name,
        value: v.name,
        children: v.releases.length > 0,
      }));
      OSoptions.value = list.filter((v) => v.value);
    })
    .catch((error) => {
      OSoptions.value = [];
      MessagePlugin.error(resolveErrorMessage(error));
    });
};
// 获取内核版列表
const fetchListKernelReleases = () => {
  const { project_id, cluster_id, os_kernel } = searchData.value;
  if (os_kernel) return;
  const real_project_id = route.query.project_id;
  const method = 'getListKernelReleases';
  projectsApi[method]({
    ...(cluster_id ? { cluster_id } : {}),
    ...(real_project_id ? { project_id: real_project_id } : {}),
  })
    .then((data) => {
      const { versions = [] } = data;
      const list = versions.map((v) => ({
        label: v.name,
        value: v.name,
        children: v.releases.length > 0,
      }));
      KernelOptions.value = list.filter((v) => v.value);
    })
    .catch((error) => {
      KernelOptions.value = [];
      MessagePlugin.error(resolveErrorMessage(error));
    });
};
// 获取发行版二级
const OSload = async (node) => {
  const { project_id, cluster_id } = searchData.value;
  const real_project_id = route.query.project_id;
  const method = 'getOSNameList';
  const { versions = [] } = await projectsApi[method]({
    version: node.value,
    ...(cluster_id ? { cluster_id } : {}),
    ...(real_project_id ? { project_id: real_project_id } : {}),
  });
  return (versions[0]?.releases || []).map((v) => ({
    label: v,
    value: v,
  }));
};
// 获取内核版二级
const KernelLoad = async (node) => {
  const { project_id, cluster_id } = searchData.value;
  const real_project_id = route.query.project_id;
  const method = 'getListKernelReleases';
  const { versions = [] } = await projectsApi[method]({
    version: node.value,
    ...(cluster_id ? { cluster_id } : {}),
    ...(real_project_id ? { project_id: real_project_id } : {}),
  });
  return (versions[0]?.releases || []).map((v) => ({
    label: v,
    value: v,
  }));
};
// 集群字段整形
const formatClusters = (data) => {
  if (typeof data?.projects === 'string') {
    return '...';
  }
  if (data?.projects && data?.projects?.length) {
    const one = data?.projects[0].clusters.find((v) => v.cluster_id == data.cluster_id);
    return one?.cluster_name || '';
  }
  return '';
};
// 业务字段整形
const getBusinessText = (business) => {
  if (typeof business !== 'string') {
    const text = business.map((b) => (
      <div>
        {b.business_level1_name || ''} - {b.business_level2_name || ''} - {b.business_level3_name || ''}
      </div>
    ));
    return () => <div style={{ maxHeight: '400px', overflow: 'auto' }}>{text}</div>;
  }
  return '...';
};
// 查看详情
const onLinkToDetail = (row) => {
  const { ip } = row;
  const {
    query: { project_id },
  } = router.currentRoute.value;
  const route = router.resolve({
    path: '/ipDetail',
    query: { ...(project_id ? { project_id } : {}), ip },
  });
  router.push(route.fullPath);
};
const onCreateSubmit = async (formData) => {
  dataLoading.value = true;
  projectsApi
    .createInstance({ ...formData })
    .then((data) => {
      if (data) {
        dataLoading.value = false;
        isShowFormModal.value = false;
        queryData();
        MessagePlugin.success(`关联成功，${GLOBAL_TERMS.INSTANCE}已绑定到所选${GLOBAL_TERMS.CLUSTER}。`);
      }
    })
    .catch((error) => {
      dataLoading.value = false;
      MessagePlugin.error(resolveErrorMessage(error));
    });
};
const downloadList = async () => {
  downloading.value = true;
  let columns = displayColumns.value;
  columns = columns.filter((c) => !['project_id', 'cluster_id', 'business', 'op'].includes(c));
  try {
    searchData.value.asset_id = searchData.value.asset_id?.trim();
    const query_os_kernel_version = route.query?.os_kernel_version;
    const { cluster_id, os_name, os_kernel, status, ip, asset_id } = searchData.value;
    const ipIndex = columns.indexOf('ip');
    ipIndex !== -1 ? columns.splice(ipIndex + 1, 0, 'cluster') : columns.push('cluster'); // 集群字段默认放在ip后面
    const params = {
      fields: [...columns],
      ...(ip ? { ip_list: ip.split(/,|\s/) } : {}),
      ...(status ? { status: Number(status) } : {}),
      ...(asset_id ? { asset_id } : {}),
      ...(os_name
        ? OSoptions.value.findIndex((v) => v.value === os_name) > -1
          ? { os_name_version: [os_name] }
          : { os_name: [os_name] }
        : {}),
      ...(os_kernel
        ? KernelOptions.value.findIndex((v) => v.value === os_kernel) > -1
          ? { os_kernel_version: [os_kernel] }
          : query_os_kernel_version
            ? { os_kernel_version: [os_kernel] }
            : { os_kernel: [os_kernel] }
        : {}),
      ...(cluster_id ? { cluster_id } : {}),
    };
    if (true) {
      (params as any).project_id = route.query.project_id;
    }
    const method = 'exportProjectInstanceList';
    const res = await projectsApi[method]({ ...params });
    if (res && res.data) {
      const blob = new Blob([res.data], { type: 'application/zip' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = downloadUrl;
      link.download = getDownloadFilename(res.headers?.['content-disposition']);
      link.style.display = 'none';
      link.click();
    }
    downloading.value = false;
  } catch (error) {
    downloading.value = false;
    MessagePlugin.error(resolveErrorMessage(error));
  }
};

const deleteInstance = (row) => {
  const confirmDia = DialogPlugin.confirm({
    header: `删除${GLOBAL_TERMS.INSTANCE}`,
    body: `你确定要删除该${GLOBAL_TERMS.INSTANCE}？`,
    confirmBtn: '确定',
    cancelBtn: '取消',
    onConfirm: ({ e }: any) => {
      const { instance_id, project_id, cluster_id, ip } = row;
      const params = { instance_id, project_id: Number(project_id), cluster_id: Number(cluster_id), ip };
      // 请求成功后，销毁弹框
      projectsApi
        .deleteInstance(params)
        .then(() => {
          MessagePlugin.success('删除成功！');
          confirmDia.destroy();
          setTimeout(() => {
            queryData();
          });
        })
        .catch((error: any) => {
          MessagePlugin.error(resolveErrorMessage(error));
          confirmDia.destroy();
        });
    },
    onClose: () => {
      confirmDia.destroy();
    },
  });

};

const remoteMethods = debounce(async (keyword = '') => {
  try {
    ipLoading.value = true;
    const { project_id } = route.query;
    const { cluster_id } = searchData.value;
    const params = {
      project_id: Number(project_id),
      ...(cluster_id ? { cluster_id: Number(cluster_id) } : {}),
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
const onRefresh = () => {
  isShowFormModal.value = false;
  onSearch();
};

watch(
  () => searchData.value.cluster_id,
  (val) => {
    searchData.value.ip = null;
    ipOptions.value = [];
    remoteMethods();
    if (val) {
      onSearch();
    }
  },
);
watch(
  () => os_name.value,
  (val) => {
    searchData.value.os_name = val;
    if (!val) {
      onSearch();
    }
  },
);
watch(
  () => os_kernel.value,
  (val) => {
    searchData.value.os_kernel = val;
    if (!val) {
      onSearch();
    }
  },
);

onMounted(() => {
  queryData(true);
  remoteMethods();
  onQueryClusterData();
  fetchStats();
});
</script>

<style lang="less">
.specCas {
  .t-cascader__menu {
    max-width: 320px !important;
    width: auto !important;
  }
}
</style>

<style lang="less" scoped>
@import '@/style/variables.less';
.list-common-table {
  background-color: var(--td-bg-color-container);
  padding: 0 32px;
  border-radius: var(--td-radius-default);
}
.instance-stats-header {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.instance-stats-item {
  position: relative;
  padding: 14px 18px;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-component-stroke);
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
  &:hover {
    border-color: var(--td-brand-color);
    box-shadow: 0 4px 12px rgba(0, 82, 217, 0.08);
  }
  &.is-alert::before {
    content: '';
    position: absolute;
    left: 0;
    top: 14px;
    bottom: 14px;
    width: 3px;
    border-radius: 0 2px 2px 0;
    background: #f5222d;
  }
  .stats-title {
    font-size: 14px;
    font-weight: 500;
    line-height: 1;
    color: var(--td-text-color-secondary);
    letter-spacing: 0.2px;
  }
  .stats-num {
    font-size: 34px;
    font-weight: 600;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.5px;
  }
  .stats-tips {
    margin-top: auto;
    font-size: 13px;
    line-height: 1;
    color: var(--td-text-color-placeholder);
    display: inline-flex;
    align-items: center;
  }
  .status-count-block {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin-top: 4px;
    padding-top: 8px;
    border-top: 1px dashed var(--td-component-stroke);
    .status-count-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      color: var(--td-text-color-secondary);
      .status-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        flex-shrink: 0;
      }
    }
  }
}
.flex-between-center {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.t-button + .t-button {
  margin-left: var(--td-comp-margin-s);
}
.pagination-part {
  margin-top: 20px;
  margin-left: 16px;
  display: flex;
  align-items: center;
}
.operation-select {
  &:deep(.t-tag) {
    span {
      display: inline-block;
      max-width: 70px;
      text-overflow: ellipsis;
      word-break: break-word;
      overflow: hidden;
    }
  }
}
.danger-link {
  color: #e02f44;
}
</style>
