<template>
  <div class="instance-container">
    <t-tabs
      v-model="curTab"
      size="large"
      theme="normal"
      class="tab-scroll"
      :style="{ height: curTab === '0' ? 'auto' : 'auto' }"
      @change="handChange"
    >
      <t-tab-panel value="0" :label="`${GLOBAL_TERMS.INSTANCE}信息`">
        <div v-if="curTab === '0'" style="width: 100%; display: flex">
          <div id="anchor-container" style="flex: 1; overflow-y: auto; height: calc(100vh - 240px)">
            <div v-if="!showEmpty" class="tab-content">
              <instance-info
                v-if="detailData"
                :detailData="detailData"
                :detailLoading="detailLoading"
                :isSubSystem="isSubSystem"
                :cpu_info="cpu_info"
              />
            </div>
            <div v-else class="empty" style="height: 400px">暂无数据</div>
          </div>
          <div style="padding: 24px">
            <t-anchor size="small" :bounds="100" container="#anchor-container" @click="handleClick">
              <t-anchor-item href="#基础信息" title="基础信息" />
              <t-anchor-item href="#硬件信息" title="硬件信息" />
              <t-anchor-item href="#网络信息" title="网络信息" />
              <t-anchor-item href="#系统信息" title="系统信息" />
              <t-anchor-item href="#软件包" title="软件包" />
              <t-anchor-item href="#内核模块" title="内核模块" />
              <t-anchor-item href="#内核参数" title="内核参数" />
            </t-anchor>
          </div>
        </div>
      </t-tab-panel>
      <t-tab-panel value="1" label="整机监控">
        <div v-if="curTab === '1'" style="width: 100%; padding-top: 8px">
          <os-portrait />
        </div>
      </t-tab-panel>
      <t-tab-panel value="5" label="命令助手">
        <command-helper />
      </t-tab-panel>
    </t-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { projectsApi } from '@/service/index';
import InstanceInfo from './instanceInfo.vue';
import CommandHelper from './commandHelper.vue';
import OsPortrait from '@/pages/osportrait/index.vue';
import ResultTipsIcon from '@/assets/assets-tips.svg';
import { GLOBAL_TERMS } from '@/config/global';

const route = useRoute();
const router = useRouter();
const curTab = ref('0');
const detailData = ref(null);
const detailLoading = ref(false);
const showEmpty = ref(false);
const hasData = ref(true);


const isSubSystem = false;
const cpu_info = computed(() => detailData.value?.cpu_info || null);
const dynamicComponent = computed(() => ResultTipsIcon);

const handleClick = ({ e, href, title }) => e.preventDefault();
const handleGoCmd = () => {
  const { ip, project_id } = route.query;
  router.push({ path: '/ipDetail', query: { ...(project_id ? { project_id } : {}), ip, tab: '5', id: '31' } });
  setTimeout(() => window.location.reload(true), 200);
};
const handChange = (val) => {
  curTab.value = val;
  if (val === '0') {
    onQueryDetailData();
  }
  const { path, query } = route;
  // 只有当 tab 参数不存在或值不同时才更新路由，避免无限重定向
  if (query.tab !== val) {
    router.replace({ path, query: { ...query, tab: val } });
  }
};
// 基础信息
const onQueryDetailData = async () => {
  const { ip, project_id } = route.query;
  detailLoading.value = true;
  projectsApi
    .getInstanceDetail({ ip, project_id })
    .then((data) => {
      showEmpty.value = false;
      if (data) {
        const { instance = {} } = data;
        detailData.value = instance;
        const projectData = (instance.projects || []).map((p) => p.project_name);
        const allProjectData = (
          project_id ? (instance.projects || []).filter((v) => v.project_id === project_id) : (instance.projects || [])
        ).map((p) => ({
          project_name: p.project_name,
          project_id: p.project_id,
        }));
        const clusterData = [];
        (instance.projects || []).map((p) => (p.clusters || []).map((item) => clusterData.push(item.cluster_name)));
        detailData.value = instance;
        detailData.value.clusters = clusterData;
        detailData.value.projects = projectData;
        detailData.value.allProjectData = allProjectData; // 所有项目信息(只有快速入口需要)
        detailLoading.value = false;
      }
    })
    .catch((error) => {
      showEmpty.value = false;
      detailLoading.value = false;
      if (curTab.value === '1') {
        showEmpty.value = false;
        MessagePlugin.error(error.msg);
      }
    });
};

onMounted(() => {
  const { tab } = route.query;
  if (tab) {
    curTab.value = Array.isArray(tab) ? tab[0] : tab;
  }
  // 如果URL中没有tab参数，且当前tab不是默认值，才需要更新URL
  if (!tab && curTab.value !== '0') {
    const { path, query } = route;
    router.replace({ path, query: { ...query, tab: curTab.value } });
  }
  nextTick(async () => {
    // 只在需要时调用handChange，避免重复触发
    if (curTab.value === '0') {
      await onQueryDetailData();
    }
    const layout: any = document.querySelector('.tdesign-starter-layout');
    if (layout) layout.scrollTop = 0;
  });
});
</script>

<style lang="less" scoped>
.t-button + .t-button {
  margin-left: var(--td-comp-margin-s);
}
.instance-container {
  position: relative;
  background: #fff;

  .spec-title {
    font-size: 16px;
    margin: 12px 0;
  }

  .tab-scroll {
    overflow-y: auto;
    height: 95%;
    margin-bottom: 20px;
    &:deep(.t-badge) {
      font: var(--td-font-body-large);
      color: var(--td-text-color-secondary);
    }
  }

  .tab-content {
    padding: 24px 0;
  }
  .close-icon {
    position: absolute;
    top: 16px;
    right: 30px;
    cursor: pointer;
  }
}
.point {
  display: block;
  margin-left: 6px;
  &::before {
    position: absolute;
    top: 18px;
    left: 6px;
    content: '';
    display: block;
    height: 10px;
    width: 10px;
    border-radius: 5px;
    background: #e02f44;
  }
}
.empty {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
}
.result {
  &-container {
    min-height: 400px;
    height: 75vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  &-bg-img {
    width: 400px;
    color: var(--td-brand-color);
  }
  &-tip {
    margin: 8px 0 32px;
    text-align: center;
    font: var(--td-font-body-medium);
    color: var(--td-text-color-secondary);
  }
}
</style>
