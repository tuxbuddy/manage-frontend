<template>
  <div v-if="data" class="drawer-content">
    <t-collapse v-if="data?.is_run" defaultExpandAll>
      <t-collapse-panel header="命令内容">
        <t-form labelAlign="left" :labelWidth="90" colon ref="detailForm" class="form-with-tooltips" :data="data">
          <t-form-item label="命令名称" name="title">{{ data.title }}</t-form-item>
          <t-form-item label="命令类型" name="type">{{ data.type }}</t-form-item>
          <t-form-item label="作用范围" name="domain">{{ data.domain }}</t-form-item>
          <t-form-item label="命令描述" name="detail">{{ data.detail }}</t-form-item>
          <t-form-item label="命令语言" name="language">{{ data.language }}</t-form-item>
          <t-form-item label="示例命令" name="demo_code">
            <code-editor :value="data.demo_code" :scrollToBottom="false" class="my-editor" />
          </t-form-item>
          <t-form-item label="创建时间" name="create_time">{{ formatDate(data.create_time) }}</t-form-item>
          <t-form-item label="超时时间" name="timeout">{{ data.timeout }} min</t-form-item>
        </t-form>
      </t-collapse-panel>
      <t-collapse-panel v-if="paramsList.length" header="输入参数">
        <t-form
          v-for="(param, index) in paramsList"
          :key="index"
          labelAlign="left"
          :labelWidth="90"
          colon
          class="form-with-tooltips"
          :rules="rules(param)"
          :class="{ mt20: index }"
          :label-width="130"
          label-align="right"
          :data="param"
        >
          <t-form-item :label="param.name" :name="param.name">
            <template v-if="param.type === 'input'">
              <t-input v-model="param.value" :placeholder="param.describe" />
            </template>
            <template v-else-if="param.type === 'textarea'">
              <t-textarea v-model="param.value" :placeholder="param.describe" />
            </template>
            <template v-else-if="param.type === 'list'">
              <t-select v-model="param.value" filterable clearable :placeholder="param.describe">
                <t-option v-for="(item, index) in param.values" :value="item" :label="item" :key="index" />
              </t-select>
            </template>
            <template v-else>
              <t-switch size="large" v-model="param.value" :label="['是', '否']" />
            </template>
          </t-form-item>
        </t-form>
      </t-collapse-panel>
      <t-collapse-panel class="instance-table" v-if="data?.is_run && !initIp" :header="`选择${GLOBAL_TERMS.INSTANCE}`">
        <t-alert v-if="targetWarning" theme="warning" :message="targetWarning" class="mb16" />
        <div class="search-header">
          <t-form labelAlign="left" layout="inline" :data="searchData" :label-width="30" colon @submit="onSearch">
            <t-form-item label="IP" name="ip">
              <t-input-adornment :append="tldSelect">
                <t-select
                  v-model="searchData.ip"
                  clearable
                  filterable
                  :remote-methods="remoteMethods"
                  :loading="ipLoading"
                  :options="ipOptions"
                  :placeholder="`请输入/选择${GLOBAL_TERMS.INSTANCE}IP`"
                  @clear="onSearch"
                  @change="(val) => { searchData.ip = val; if (val) onSearch(); }"
                />
              </t-input-adornment>
            </t-form-item>
          </t-form>
        </div>
        <div class="table-container">
          <t-table
            border
            :data="tableData"
            :columns="columns"
            :loading="tableLoading || restoringTargets"
            rowKey="ip"
            v-model:selected-row-keys="selectedRowKeysPlain"
            :pagination="pagination"
            @page-change="rehandlePageChange"
            @select-change="rehandleSelectChange"
          >
          </t-table>
        </div>
      </t-collapse-panel>
    </t-collapse>
    <t-form v-else labelAlign="left" :labelWidth="90" colon ref="detailForm" class="form-with-tooltips" :data="data">
      <t-form-item label="命令名称" name="title">{{ data.title }}</t-form-item>
      <t-form-item label="命令类型" name="type">{{ data.type }}</t-form-item>
      <t-form-item label="作用范围" name="domain">{{ data.domain }}</t-form-item>
      <t-form-item label="命令描述" name="detail">{{ data.detail }}</t-form-item>
      <t-form-item label="命令语言" name="language">{{ data.language }}</t-form-item>
      <t-form-item label="命令内容" name="demo_code">
        <code-editor :value="data.demo_code" height="100%" :scrollToBottom="false" class="my-editor" />
      </t-form-item>
      <t-form-item label="创建时间" name="create_time">{{ formatDate(data.create_time) }}</t-form-item>
      <t-form-item label="超时时间" name="timeout">{{ data.timeout }} min</t-form-item>
    </t-form>
  </div>
</template>

<script lang="jsx">
import { projectsApi } from '@/service/index';
import dayjs from 'dayjs';
import { SearchIcon } from 'tdesign-icons-vue-next';
import debounce from 'lodash/debounce';
import CodeEditor from '@/components/code-editor/index.vue';
import { GLOBAL_TERMS } from '@/config/global';
import {
  commandErrorMessage, commandParameters, commandTargetIPs, loadCommandRerunTargets, selectedCommandInstances,
} from './rerun';

export default {
  name: 'DrawerContent',
  components: { CodeEditor, SearchIcon },
  props: {
    data: {
      type: Object,
      default: () => null,
    },
    initIp: {
      type: String,
      default: () => null,
    },
  },
  /** data：初始化组件需要的响应式数据。 */
  data() {
    return {
      GLOBAL_TERMS,
      tldSelect: () => (
        <t-button id="drawer-content-search" theme="default" variant="base" onClick={() => this.onSearch()}>
          <SearchIcon />
        </t-button>
      ),
      paramsList: [],
      searchData: {
        ip: null,
      },
      ipOptions: [],
      ipLoading: false,
      tableData: [],
      columns: [
        {
          colKey: 'row-select',
          type: 'multiple',
          checkProps: { allowUncheck: true },
          width: 50,
        },
        {
          colKey: 'ip',
          title: 'IP',
          width: 120,
          ellipsis: true,
        },
        {
          colKey: 'asset_id',
          title: '固资',
          width: 160,
          ellipsis: true,
        },
        {
          align: 'left',
          fixed: 'right',
          width: 120,
          colKey: 'agent_version',
          title: 'Agent版本',
        },
      ],
      pagination: {
        current: 1,
        pageSize: 20,
        total: 0,
      },
      selectedRowKeys: [],
      selectedRowKeysPlain: [],
      tableLoading: false,
      restoringTargets: false,
      targetWarning: '',
      contentGeneration: 0,
      queryGeneration: 0,
      contentClosed: false,
    };
  },
  watch: {
    data() {
      this.initializeContent();
    },
  },
  mounted() {
    this.initializeContent();
  },
  beforeUnmount() {
    this.contentGeneration += 1;
    this.queryGeneration += 1;
    this.contentClosed = true;
    this.remoteMethods.cancel?.();
  },
  methods: {
    initializeContent() {
      this.contentGeneration += 1;
      this.queryGeneration += 1;
      this.paramsList = commandParameters(this.data?.params || []);
      this.searchData.ip = this.initIp ?? null;
      this.pagination.current = 1;
      this.selectedRowKeys = [];
      this.selectedRowKeysPlain = [];
      this.targetWarning = '';
      this.restoringTargets = false;
      if (!this.data?.is_run) return;
      this.remoteMethods();
      this.queryData();
      this.restoreRerunTargets();
    },
    async restoreRerunTargets() {
      const ips = commandTargetIPs(this.data?.rerunIp);
      if (!ips.length || this.initIp) return;
      const generation = this.contentGeneration;
      this.restoringTargets = true;
      try {
        const { pageSize } = this.pagination;
        const result = await loadCommandRerunTargets(ips, (page) => projectsApi.getInstanceList({
          project_id: Number(this.$route.query.project_id), status: 2, ip_list: ips,
          page_request: { page_size: pageSize, page_number: page },
        }), pageSize);
        if (generation !== this.contentGeneration) return;
        this.selectedRowKeys = result.instances;
        this.selectedRowKeysPlain = result.instances.map((instance) => instance.ip);
        if (result.missing.length) this.targetWarning = `原任务目标当前不可用，请重新选择：${result.missing.join('、')}`;
      } catch (error) {
        if (generation === this.contentGeneration) {
          this.targetWarning = commandErrorMessage(error, '原任务目标加载失败，请重新选择');
        }
      } finally {
        if (generation === this.contentGeneration) this.restoringTargets = false;
      }
    },
    formatDate(value) {
      return value ? dayjs(value).format('YYYY年MM月DD日') : '';
    },
    rehandleSelectChange(value, { selectedRowData }) {
      this.selectedRowKeysPlain = value;
      this.selectedRowKeys = selectedCommandInstances(value, [
        ...this.selectedRowKeys, ...this.tableData, ...(selectedRowData || []),
      ]);
    },
    rehandlePageChange(curr) {
      const { current, pageSize } = curr;
      this.pagination.current = current;
      this.pagination.pageSize = pageSize;
      this.queryData();
    },
    onSearch() {
      this.pagination.current = 1;
      this.queryData();
    },
    /** remoteMethods：根据输入加载远程目标节点候选。 */
    remoteMethods: debounce(async function remoteMethods(keyword = '') {
      if (this.contentClosed) return;
      const generation = this.contentGeneration;
      try {
        this.ipLoading = true;
        const { project_id } = this.$route.query;
        const params = {
          project_id: Number(project_id),
          status: 2,
          ...(keyword ? { ip_like: keyword } : {}),
          page_request: {
            page_size: 50,
            page_number: 1,
          },
        };
        const { instances = [] } = await projectsApi.getInstanceList(params);
        if (this.contentClosed || generation !== this.contentGeneration) return;
        this.ipOptions = instances.map((item) => ({
          label: item.ip,
          value: item.ip,
        }));
        this.ipLoading = false;
      } catch (error) {
        if (this.contentClosed || generation !== this.contentGeneration) return;
        this.ipLoading = false;
        this.ipOptions = [];
        this.$message.error(error?.msg || '获取IP列表失败');
      }
    }, 300),
    async queryData() {
      this.queryGeneration += 1;
      const generation = this.queryGeneration;
      this.tableLoading = true;
      try {
        const { current, pageSize } = this.pagination;
        const { ip } = this.searchData;
        const params = {
          ...(ip
            ? {
                ip_list: ip
                  .trim()
                  .split(/[,\s;\\|/]+/)
                  .filter((ip) => ip !== ''),
              }
            : {}),
          project_id: Number(this.$route.query.project_id),
          status: 2,
          page_request: {
            page_size: pageSize,
            page_number: current,
          },
        };
        const request_item = 'getInstanceList';
        const { instances, page_response } = await projectsApi[request_item](params);
        if (generation !== this.queryGeneration) return;
        this.tableData = instances || [];
        this.pagination.total = Number(page_response?.count || 0);
      } catch (error) {
        if (generation !== this.queryGeneration) return;
        this.tableData = [];
        this.pagination.total = 0;
        this.$message.error(commandErrorMessage(error, '获取实例列表失败'));
      } finally {
        if (generation === this.queryGeneration) this.tableLoading = false;
      }
    },
    rules(param) {
      const { name, need } = param;

      const result = {};
      if (need) {
        result[name] = [
          {
            required: true,
            message: `${name}不能为空`,
            ...(name === '密码'
              ? [
                  { required: true, message: '新密码不能为空' },
                  { min: 8, message: '至少需要8个字符' },
                  { max: 30, message: '密码字符长度超出' },
                  {
                    pattern: /^(?!\/)(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[()~!@#$%^&*+\-=_I:<>?/]).+$/,
                    message: '密码不能以“/”开头，且必须包含小写字母、大写字母、数字和特殊符号。',
                  },
                ]
              : []),
          },
        ];
      }
      return result;
    },
  },
};
</script>

<style lang="less" scoped>
.my-editor {
  background: #2d2d2d;
  color: #ccc;
  font-family:
    Fira code,
    Fira Mono,
    Consolas,
    Menlo,
    Courier,
    monospace;
  font-size: 14px;
  line-height: 1.5;
  padding: 5px;
  white-space: pre-wrap;
  /* 保留换行符并自动换行 */
}

.drawer-content {
  &:deep(.t-form__item) {
    margin-bottom: 8px;

    .t-form__label {
      white-space: nowrap;
    }

    .t-form__controls-content {
      word-break: break-all;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
  }

  .instance-table {
    &:deep(.t-collapse-panel__content) {
      padding: 0;
    }
  }
}

.prism-editor__textarea:focus {
  outline: none;
}

.copy {
  position: absolute;
  top: -22px;
  right: 0;
}
</style>
