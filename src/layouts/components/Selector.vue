<!-- 项目/应用切换 -->
<template>
  <div id="framework-left-selector-container" @mouseleave="visible = false" @mouseenter="visible = true">
    <t-popup overlayClassName="tdesign-demo__custom-popup" placement="bottom" destroyOnClose>
      <template #content>
        <div class="project-popup_content">
          <t-input
            v-model="searchVal"
            :placeholder="`搜索${GLOBAL_TERMS.PROJECT}`"
            clearable
            size="large"
            @change="onSearch"
            @clear="onClear"
          >
            <template #suffix><t-icon name="search" /></template>
          </t-input>
          <div class="header-tab-container" style="padding-top: 8px">
            <div class="header-tab-container" style="height: auto">
              <div class="header-list-container">
                <t-loading v-show="isLoading" />
                <template v-if="projectData && projectData.length > 0">
                  <div
                    v-for="(item, index) in projectData"
                    :key="index"
                    :class="['header-item proj-item', { active: item.id === currentProjectId }]"
                    @click="onItemClick(item)"
                  >
                    <p class="proj-name ellipsis pointer" :title="item.name">
                      {{ item.name }}
                    </p>
                  </div>
                </template>
                <div v-else class="item-nodata">没有数据~</div>
              </div>
            </div>
          </div>
        </div>
      </template>
      <div class="project-container">
        <div v-show="!isCollapsed" class="left">
          <div class="sign-line">
            <t-tooltip :content="currentProjectName" theme="light" placement="right">
              <span class="name ellipsis pointer">{{ currentProjectName }}</span>
            </t-tooltip>
          </div>
        </div>
        <div class="swap" />
      </div>
    </t-popup>
  </div>
</template>

<script>
import { findFirstRedirectPath } from '@/utils/func';
import { projectsApi } from '@/service/index';
import { getTabRouterStore } from '@/store/modules/tab-router';
import { GLOBAL_TERMS } from '@/config/global';

export default {
  inject: ['reload'],
  props: {
    isCollapsed: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      GLOBAL_TERMS,
      visible: false,
      searchVal: '',
      list: [], // 搜索结果 or 最近访问的list
      isLoading: false,
      // 搜索结果
      filterList: [],
      projectData: [],
      currentProjectId: this.$route.query.project_id,
      currentProjectName: '',
    };
  },
  // 放在mounted在服务端渲染期间不执行
  mounted() {
    if (
      this.$route.path !== '/project' &&
      this.$route.path !== '/home' &&
      this.$route.path.indexOf('/workbench') == -1 &&
      this.$route.path.indexOf('/feature') == -1
    ) {
      this.$nextTick(() => {
        this.onHandleProjectData();
      });
    }
  },
  methods: {
    onHandleProjectData() {
      const params = {
        page_request: {
          page_size: 999,
          page_number: 1,
        },
        keyword: this.searchVal || '',
        forme: true,
      };
      projectsApi
        .queryProjectList({ ...params })
        .then((data) => {
          if (data) {
            this.projectData = [data?.parent_project, ...data?.projects.filter((item) => item.id !== data?.parent_project?.id && !!item)] || [];
            const index = this.projectData.findIndex(
              (items) => items.id === (this.currentProjectId || this.$route.query.project_id),
            );
            if (this.projectData && this.projectData.length > 0 && index > -1) {
              this.currentProjectName = this.projectData[index].name;
            } else if (this.$route.path !== '/project' && this.$route.path !== '/project') {
              this.$router.push('/result/403');
            }
          }
        })
        .catch((error) => {
          this.$router.push('/result/403');
        });
    },
    async onItemClick(obj) {
      const tabRouterStore = getTabRouterStore();
      await tabRouterStore.removeTabRouterList();
      this.currentProjectId = obj.id;
      this.currentProjectName = obj.name;
      projectsApi
        .fetchMenusList({ module_id: obj.id })
        .then((data) => {
          if (data) {
            const { menus } = data;
            const redirectPath = findFirstRedirectPath(menus);
            if (this.$route.path === redirectPath) {
              this.$router.replace({ path: redirectPath, query: { project_id: obj.id } });
              setTimeout(() => window.location.reload(), 500);
            } else {
              this.$router.replace({ path: redirectPath, query: { project_id: obj.id } });
            }
          }
        })
        .catch((error) => {
          this.$message.error(error.msg);
        });
    },
    onClear() {},

    onSearch() {
      const params = {
        page_size: 999,
        page_number: 1,
        keyword: this.searchVal || '',
        forme: true,
      };
      this.$nextTick(() => {
        projectsApi
          .queryProjectList({ ...params })
          .then((data) => {
            if (data) {
              this.projectData = data?.projects.filter((item) => !!item) || [];
            }
          })
          .catch((error) => {
            this.$message.error(error.msg);
          });
      });
    },
  },
};
</script>
<style lang="less" src="../../style/reset.less"></style>
<style lang="less" src="../../style/selector.less"></style>
<style lang="less" scoped>
.scroller {
  max-height: 500px;
}
</style>
