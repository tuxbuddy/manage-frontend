<template>
  <div class="project-container">
    <t-tabs v-model="curTab" size="large" theme="normal" class="tab-scroll" style="width: 100%">
      <t-tab-panel value="1" :label="`${GLOBAL_TERMS.PROJECT}信息`">
        <div class="left-operation-container">
          <t-button id="project-button" v-if="
              true
            "
            @click="onFixProject"
            >修改{{ `${GLOBAL_TERMS.PROJECT}` }}</t-button
          >
        </div>
        <div class="info-container">
          <div class="info-content">
            <div class="header-container">
              <p class="title">{{ `${GLOBAL_TERMS.PROJECT}信息` }}</p>
            </div>
            <div class="item">
              <div class="label">{{ `${GLOBAL_TERMS.PROJECT}ID` }}</div>
              <p class="value">{{ detailData?.id || '' }}</p>
            </div>
            <div class="item">
              <div class="label">{{ `${GLOBAL_TERMS.PROJECT}名称` }}</div>
              <p class="value">{{ detailData?.name || '' }}</p>
            </div>
            <div class="item">
              <div class="label">英文简称</div>
              <p class="value">{{ detailData?.en_name || '' }}</p>
            </div>
            <div class="item">
              <div class="label">所属组织</div>
              <p class="value">{{ detailData?.organization || '' }}</p>
            </div>
            <div class="item">
              <div class="label">创建人</div>
              <p class="value">{{ detailData?.creator || '' }}</p>
            </div>
            <div class="item">
              <div class="label">创建时间</div>
              <p class="value">{{ formatDate(detailData?.created_at) }}</p>
            </div>
          </div>
        </div>
      </t-tab-panel>
    </t-tabs>
    <create-form
      ref="createForm"
      :isShow="isShowFormModal"
      :isEdit="true"
      :editForm="editForm"
      @confirm="onCreateSubmit"
      @close="isShowFormModal = false"
    />
  </div>
</template>

<script>
import { projectsApi } from '@/service/index';
import CreateForm from './components/CreateFrom.vue';
import dayjs from 'dayjs';
import { GLOBAL_TERMS } from '@/config/global';

export default {
  name: 'ProjectSettings',
  components: { CreateForm },
  data() {
    return {
      GLOBAL_TERMS,
      project_id: this.$route.query.project_id,
      curTab: '1',
      detailData: {},
      isShowFormModal: false,
      editForm: null,
    };
  },
  computed: {
  },
  mounted() {
    this.onQueryDetailData();
  },
  methods: {
    formatDate(value) {
      return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '';
    },
    async onQueryDetailData() {
      projectsApi
        .queryProjectDetail({ project_id: this.project_id })
        .then((data) => {
          if (data) {
            const { project = {} } = data;
            this.detailData = project;
          }
        })
        .catch((error) => {
          this.$message.error(error.msg);
        });
    },
    async onCreateSubmit(data) {
      const { formData } = data;
      this.dataLoading = true;
      projectsApi
        .modifyProjects({ ...formData })
        .then((data) => {
          if (data) {
            this.dataLoading = false;
            this.isShowFormModal = false;
            this.$message.success('修改成功！');
            setTimeout(() => {
              window.location.reload(true);
            }, 200);
          }
        })
        .catch((error) => {
          this.dataLoading = false;
          this.$message.error(error.msg);
        });
    },
    onFixProject() {
      this.editForm = JSON.parse(JSON.stringify(this.detailData));
      this.isShowFormModal = true;
    },
  },
};
</script>

<style lang="less" scoped>
.project-container {
  background: #fff;

  .left-operation-container {
    position: absolute;
    right: 0;
    top: 24px;
  }

  .info-container {
    .info-content {
      padding: 24px 0;

      .header-container {
        display: flex;
        justify-content: space-between;
        min-height: 32px;

        .title {
          font-size: 16px;
          font-weight: 700;
          color: var(--td-font-gray-1);
        }
      }
    }

    .item {
      display: flex;
      min-height: 40px;
      align-items: center;
      .label {
        width: 140px;
        color: var(--td-font-gray-3);
        text-align: left;
      }
      .value {
        width: 600px;
        color: var(--td-font-gray-1);
      }
    }
    .tab-scroll {
      position: relative;
      overflow-y: auto;
      height: 95%;
      margin-bottom: 20px;
    }

    .tab-content {
      padding: 24px 0;
    }
  }
}
</style>
