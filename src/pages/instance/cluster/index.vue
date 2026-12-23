<template>
  <div class="list-common-table">
    <!-- 工具按钮栏 -->
    <tool-box
      :showCreate="
        true
      "
      :createBtn="`创建${GLOBAL_TERMS.CLUSTER}`"
      @create="isShowFormModal = true"
    />
    <!-- 条件选项 -->
    <search-box :autoShowMore="false" @submit="onSearch">
      <t-form labelAlign="left" layout="inline" :label-width="0" colon>
        <t-form-item name="creator">
          <t-input-adornment prepend="创建人：">
            <t-input
              v-model="searchData.creator"
              placeholder="请输入创建人"
              clearable
              @clear="onSearch"
              @enter="onSearch"
            />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="name">
          <t-input-adornment :prepend="`${GLOBAL_TERMS.CLUSTER}名称：`">
            <t-input
              v-model="searchData.name"
              :placeholder="`请输入${GLOBAL_TERMS.CLUSTER}名称`"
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
        :loading="dataLoading"
        :data="data"
        :columns="columns"
        rowKey="index"
        :max-height="tableHeight"
        :pagination="pagination"
        @page-change="rehandlePageChange"
      >
        <template #op="{ row }">
          <a id="cluster-link" v-if="
              row.id !== '2' &&
              true
            " @click="handlerRename(row)">修改名称</a>
          <a id="cluster-link" v-if="
              row.id !== '2' &&
              true
            "
            style="color: #e02f44"
            @click="handlerDelete(row)"
            >删除</a
          >
        </template>
        <template #created_at="{ row }">
          <span>{{ formatDate(row.created_at) }}</span>
        </template>
      </t-table>
    </div>
    <add-form
      ref="addForm"
      v-if="isShowFormModal"
      :isShow="isShowFormModal"
      @close="isShowFormModal = false"
      @confirm="onCreateSubmit"
    >
    </add-form>
    <t-dialog
      :header="`删除${GLOBAL_TERMS.CLUSTER}`"
      mode="modal"
      destroy-on-close
      :closeOnOverlayClick="false"
      :footer="false"
      :visible="deleteShow"
      @close="deleteClose"
    >
      <p>
        <b
          >这将永久删除您的{{ GLOBAL_TERMS.CLUSTER }}，包括{{ GLOBAL_TERMS.CLUSTER }}下的机器，所有关联{{
            GLOBAL_TERMS.CLUSTER
          }}或{{ GLOBAL_TERMS.CLUSTER }}下机器的功能将受到影响，确定要继续吗？</b
        >
      </p>
      <br />
      <t-input v-model="deleteClusterName" :placeholder="`请确认你要删除的${GLOBAL_TERMS.CLUSTER}名`" />
      <div class="delete-box-btn">
        <t-space size="10px">
          <t-button id="cluster-cancel2" theme="primary"
            :disabled="!deleteItem || deleteClusterName !== deleteItem.name"
            @click="confirmDelete">确认</t-button
          >
          <t-button id="cluster-cancel" theme="default" variant="base" @click="deleteClose">取消</t-button>
        </t-space>
      </div>
    </t-dialog>
    <t-dialog
      :header="`${GLOBAL_TERMS.CLUSTER}名称修改`"
      mode="modal"
      destroy-on-close
      :closeOnOverlayClick="false"
      :footer="false"
      :visible="renameShow"
      @close="renameClose"
    >
     <t-form ref="renameForm" :data="formData" :rules="renameRules" @submit="confirmRename">
      <t-form-item name="name" :label="`${GLOBAL_TERMS.CLUSTER}名称`">
        <t-input v-model="formData.name" :placeholder="`请输入${GLOBAL_TERMS.CLUSTER}名称`" />
      </t-form-item>
      <t-form-item class="modal-footer-btns">
        <div class="delete-box-btn">
          <t-space size="10px">
            <t-button id="cluster-cancel2" theme="primary" type="submit">确认</t-button>
            <t-button id="cluster-cancel" theme="default" variant="base" @click="renameClose">取消</t-button>
          </t-space>
        </div>
      </t-form-item>
     </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { projectsApi } from '@/service/index';
import { formatDate } from '@/utils/func';
import AddForm from './components/addForm.vue';
import ToolBox from '@/components/table-list/components/tool-box.vue';
import SearchBox from '@/components/table-list/components/search-box.vue';
import useDynamicTableHeight from '@/hooks/useDynamicTableHeight';
import { GLOBAL_TERMS } from '@/config/global';

defineOptions({ name: 'InstanceClusterPage' });

const columns = [
  { width: 200, colKey: 'name', title: `${GLOBAL_TERMS.CLUSTER}名称`, ellipsis: true },
  { colKey: 'instance_count', title: `${GLOBAL_TERMS.INSTANCE}数量`, width: 150, ellipsis: true },
  { colKey: 'creator', title: '创建人', width: 250, ellipsis: true },
  { colKey: 'created_at', title: '创建时间', width: 250, ellipsis: true },
  { align: 'left', fixed: 'right', width: 100, colKey: 'op', title: '操作' },
];
const route = useRoute();
const dataLoading = ref(false);
const { tableHeight } = useDynamicTableHeight(['.tool-box', '.search-box', '.t-table__pagination'], 160);
const searchData = ref({
  creator: null,
  name: null,
});
const data = ref([]);
const pagination = ref({
  pageSize: 20,
  total: 0,
  current: 1,
});
const isShowFormModal = ref(false);
const deleteShow = ref(false);
const renameShow = ref(false);
const deleteClusterName = ref('');
const deleteItem = ref(null);
const renameItem = ref(null);
const formData = ref({
  name: '',
});
const renameRules = ref({
  name: [{ required: true, message: `${GLOBAL_TERMS.CLUSTER}名称不能为空` }],
});

const queryData = async () => {
  dataLoading.value = true;
  const { current, pageSize } = pagination.value;
  const { creator, name } = searchData.value;
  const params = {
    page_request: {
      page_size: pageSize,
      page_number: current,
    },
    project_id: route.query.project_id,
    ...(creator ? { creator } : {}),
    ...(name ? { name } : {}),
  };
  projectsApi
    .getClusterList({ ...params })
    .then((res) => {
      if (res) {
        dataLoading.value = false;
        const { clusters = [], page_response } = res;
        data.value = clusters;
        pagination.value.total = Number(page_response.count);
      }
    })
    .catch((error) => {
      dataLoading.value = false;
      MessagePlugin.error(error.msg);
    });
};

const onSearch = () => {
  pagination.value.current = 1;
  queryData();
};

const rehandlePageChange = (curr) => {
  const { current, pageSize } = curr;
  pagination.value.current = current;
  pagination.value.pageSize = pageSize;
  queryData();
};
const onCreateSubmit = (formData) => {
  dataLoading.value = true;
  projectsApi
    .createCluster({ ...formData })
    .then((data) => {
      if (data) {
        dataLoading.value = false;
        isShowFormModal.value = false;
        queryData();
        MessagePlugin.success('创建成功！');
      }
    })
    .catch((error) => {
      dataLoading.value = false;
      MessagePlugin.error(error.msg);
    });
};
const handlerDelete = (row) => {
  deleteItem.value = row;
  deleteShow.value = true;
};
const handlerRename = (row) => {
  renameShow.value = true;
  renameItem.value = row;
  formData.value.name = JSON.parse(JSON.stringify(row.name));
};

const renameClose = () => {
  renameShow.value = false;
};

const confirmRename = async ({ validateResult }) => {
  if (validateResult === true) {
    try {
      const params = {
        project_id: renameItem.value.project_id,
        cluster_id: renameItem.value.id,
        name: formData.value.name,
      };
      await projectsApi.updateClusterInfo(params);
      MessagePlugin.success('修改成功！');
      queryData();
      renameClose();
    } catch (error) {
      MessagePlugin.error(error.msg);
    }
  }
};
const deleteClose = () => {
  deleteItem.value = null;
  deleteClusterName.value = '';
  deleteShow.value = false;
};

const confirmDelete = async () => {
  try {
    const params = {
      project_id: deleteItem.value.project_id,
      cluster_id: deleteItem.value.id,
    };
    await projectsApi.deleteCluster(params);
    MessagePlugin.success('删除成功！');
    queryData();
    deleteClose();
  } catch (error) {
    MessagePlugin.error(error.msg);
  }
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
.delete-box-btn {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}
</style>
