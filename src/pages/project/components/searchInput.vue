<template>
  <div class="input-wrap">
    <div class="input-wrap-content">
      <t-select-input
        allowInput
        :value="ipInput"
        :popup-visible="popupVisible"
        :popup-props="{ overlayInnerStyle: { padding: '6px', minWidth: 'calc(100% - 32px)' } }"
        class="global-search-input"
        placeholder="请输入IP"
        @input-change="onInputChange"
        @popup-visible-change="onPopupVisibleChange"
      >
        <template #suffix>
          <close-icon v-if="ipInput" size="24px" style="cursor: pointer" @click="clearInput" />
          <div class="line"></div>
          <t-button id="search-input" size="small" shape="round" variant="base">
            <template #icon>
              <search-icon />
            </template>
          </t-button>
        </template>
        <template #prefixIcon>
          <search-icon size="large" />
        </template>
        <template #panel>
          <t-loading v-if="ipInput.length > 0" :loading="loading" size="small">
            <div class="tdesign-demo__select-empty-width">
              <ul v-if="instanceOptions.length > 0" class="tdesign-demo__select-input-ul-single">
                <li v-for="item in instanceOptions" :key="item.value" class="flex-between-center instance-option-item" @click="handleInstanceOptionClick(item)">
                  <span>{{ item.label }}</span>
                  <span>{{ item.project_name }}</span>
                </li>
              </ul>
              <div v-else class="no-data-tip">暂无数据</div>
            </div>
          </t-loading>

        </template>
      </t-select-input>
    </div>
  </div>
</template>

<script setup lang="ts">
import debounce from 'lodash/debounce';
import { ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { projectsApi } from '@/service/index';
import { SearchIcon, CloseIcon } from 'tdesign-icons-vue-next';
import { validateIP } from '@/utils/func';
import { useRouter } from 'vue-router';
// 定义事件
const emit = defineEmits<{
  search: [ip: string | string[]];
}>();

const router = useRouter();
// 响应式数据
const ipInput = ref<string>('');
const loading = ref<boolean>(false);
const popupVisible = ref<boolean>(false);
const instanceOptions = ref<any[]>([]);

// 清除输入
const clearInput = (): void => {
  ipInput.value = '';
};
const onInputChange = debounce(async(keyword) => {
  try {
    loading.value = true;
    ipInput.value = keyword;
    const { instances = [] } = await projectsApi.fetchListQuickSearchInstance({ ip: keyword });
    instanceOptions.value = instances.map((item) => ({
      label: item.ip,
      value: `${item.ip} - ${item.project_id}`,
      ...item,
    }));
    loading.value = false;
  } catch (error) {
    instanceOptions.value = [];
    MessagePlugin.error(error.msg);
    loading.value = false;
  }
});
const onPopupVisibleChange = (val: boolean) => {
  popupVisible.value = val;
};

const handleInstanceOptionClick = (item: any) => {
  if (router.currentRoute.value.path === '/ipDetail') {
    const { ip, project_id } = router.currentRoute.value.query;
    if (ip === item.ip && project_id === item.project_id) return popupVisible.value = false;
    router.replace({ path: '/ipDetail', query: { ip: item.ip, project_id: item.project_id } });
    setTimeout(() => window.location.reload(), 500);
  } else {
    router.push(`/ipDetail?ip=${item.ip}&project_id=${item.project_id}`);
  }
  popupVisible.value = false;
};

// 暴露给父组件的方法
defineExpose({
  clearInput,
  setLoading: (value: boolean) => {
    loading.value = value;
  },
});
</script>

<style lang="less" scoped>
.input-wrap {
  width: 100%;
  display: flex;
  flex-direction: row;
  justify-content: center;

  &-content {
    width: 100%;
    min-width: 440px;
  }
}

.global-search-input {
  .line {
    margin: 0 12px 0 8px;
    width: 1px;
    height: 16px;
    border: 0.5px solid var(--td-border-level-2-color);
  }

  &:deep(.t-input) {
    padding-right: 4px;
    border-radius: 24px;

    .t-input__prefix > .t-icon {
      font-size: 24px;
    }
  }
}
.instance-option-item {
  padding: 8px 12px;
  font-size: 14px;
  color: var(--td-text-color-primary);
  cursor: pointer;
  &:hover {
    background-color: #d8dae1 !important;
  }
}
.no-data-tip {
  height: 60px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}
</style>
