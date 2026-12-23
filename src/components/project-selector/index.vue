
<!-- 项目选择器 -->
<template>
  <div id="framework-left-selector-container" @mouseleave="visible = false" @mouseenter="visible = true">
    <t-popup
      overlayClassName="tdesign-demo__custom-popup"
      placement="bottom"
      destroyOnClose
    >
      <template #content>
        <div class="project-popup_content">
          <t-input v-model="searchVal" placeholder="搜索项目" clearable size="large" @clear="onClear">
            <template #suffix><t-icon name="search" /></template>
          </t-input>
          <div class="header-tab-container" style="padding-top:8px;">
            <div class="header-tab-container" style="height: auto;">
              <div class="header-list-container">
                <t-loading v-show="isLoading" />
                <template v-if="displayProjectData && displayProjectData.length > 0">
                  <div v-for="(item, index) in displayProjectData" :key="index"
                    :class="['header-item proj-item', { 'active': item.id === currentProjectId }]"
                    @click="onItemClick(item)">
                    <p class="proj-name ellipsis pointer" :title="item.name">
                      {{ item.name }}
                    </p>
                  </div>
                </template>
                <div v-else class="item-nodata">
                  没有数据~
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
      <div class="project-container" style="width: 240px;padding: 8px 0;">
        <div class="left" style="width: 100%;">
          <div class="sign-line" >
            <t-input v-model="currentProjectName" class="name" readonly clearable>
              <template #suffixIcon>
                <t-icon name="swap" :style="{ cursor: 'pointer' }" />
              </template>
            </t-input>
          </div>
        </div>
      </div>
    </t-popup>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { projectsApi } from "@/service/index";
import { useRoute } from 'vue-router';
import resolveProjectSelection from './resolveProjectSelection';

defineOptions({ name: 'ProjectSelector' });

// 定义项目数据类型
interface ProjectItem {
  id: string
  name: string
};

const props = defineProps({
  defaultProjectData: {
    type: Array,
    default: () => []
  }
});

// 响应式数据
const route = useRoute();
const visible = ref<boolean>(false);
const searchVal = ref<string>('');
const isLoading = ref<boolean>(false);
const projectData = ref<ProjectItem[]>([]);
const currentProjectId = ref<string>('all'); // 默认选择全部项目
const currentProjectName = ref<string>("全部项目"); // 默认显示全部项目

// 计算属性：显示的项目数据，包含"全部项目"选项
const displayProjectData = computed<ProjectItem[]>(() => {
  const allProjectOption: ProjectItem = { id: 'all', name: '全部项目' };
  if (searchVal.value) {
    const filteredProjects = projectData.value.filter(project => project.name.toLowerCase().includes(searchVal.value.toLowerCase()));
    const includeAllOption = '全部项目'.includes(searchVal.value);
    return includeAllOption ? [allProjectOption, ...filteredProjects] : filteredProjects;
  }
  return [allProjectOption, ...projectData.value];
});

const onHandleProjectData = () => {
  const params = {
    page_request: {
      page_size: 999,
      page_number: 1,
    },
    keyword: searchVal.value || "",
    forme: true,
  };
  isLoading.value = true;
  projectsApi.queryProjectList({ ...params }).then((data: any) => {
    if (data) projectData.value = data?.projects || [];
  }).catch((err: any) => {
    projectData.value = [];
    MessagePlugin.error(err.msg);
  }).finally(() => {
    isLoading.value = false;
  });
};
const onItemClick = async (obj: ProjectItem) => {
  currentProjectId.value = obj.id;
  currentProjectName.value = obj.name;
};
const onClear = () => {
  searchVal.value = '';
  currentProjectId.value = 'all';
  currentProjectName.value = '全部项目';
};

onMounted(() => nextTick(async() => {
  if (props.defaultProjectData.length) {
    projectData.value = props.defaultProjectData;
  } else {
    await onHandleProjectData();
  }
  setTimeout(() => {
    const selection = resolveProjectSelection(route.query, projectData.value);
    currentProjectId.value = selection.id;
    currentProjectName.value = selection.name;
  }, 200);
}));
defineExpose({project_id: currentProjectId, project_name: currentProjectName });
</script>

<style lang="less" src="@/style/reset.less"></style>
<style lang="less" src="@/style/selector.less"></style>
<style lang="less" scoped>
.scroller {
  max-height: 500px;
}
</style>
