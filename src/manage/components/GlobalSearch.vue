<template>
  <!-- 复刻原版顶栏全局 IP 搜索：t-select-input + 结果下拉，点击跳主机详情。 -->
  <div class="global-search-input-wrap">
    <t-select-input
      allow-input
      :value="ipInput"
      :popup-visible="popupVisible"
      :popup-props="{ overlayInnerStyle: { padding: '6px', minWidth: 'calc(100% - 32px)' } }"
      class="global-search-input"
      placeholder="请输入IP"
      @input-change="onInputChange"
      @popup-visible-change="onPopupVisibleChange"
      @enter="onSearch"
    >
      <template #suffix>
        <close-icon v-if="ipInput" size="18px" style="cursor: pointer" @click="clearInput" />
        <div class="line" />
        <t-button size="small" shape="round" variant="base" @click="onSearch">
          <template #icon><search-icon /></template>
        </t-button>
      </template>
      <template #prefixIcon><search-icon size="large" /></template>
      <template #panel>
        <t-loading v-if="ipInput.length > 0" :loading="loading" size="small">
          <ul v-if="options.length > 0" class="global-search-ul">
            <li
              v-for="item in options"
              :key="item.value"
              class="global-search-li"
              @click="handlePick(item)"
            >
              <span>{{ item.label }}</span>
              <span>{{ item.project_name }}</span>
            </li>
          </ul>
          <div v-else class="no-data-tip">暂无数据</div>
        </t-loading>
      </template>
    </t-select-input>
  </div>
</template>

<script setup lang="ts">
import debounce from 'lodash/debounce';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { SearchIcon, CloseIcon } from 'tdesign-icons-vue-next';
import { instanceApi } from '@/manage/api';

interface SearchRow {
  value: string;
  label: string;
  project_name: string;
  project_id?: number;
}

const router = useRouter();
const ipInput = ref('');
const popupVisible = ref(false);
const loading = ref(false);
const options = ref<SearchRow[]>([]);

const VALID_IP = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

const remoteSearch = debounce(async (ip: string) => {
  loading.value = true;
  try {
    const data = await instanceApi.quickSearch(ip);
    options.value = (data.list || []).map((row: any) => ({
      value: row.ip,
      label: row.ip,
      project_name: row.project_name || '',
      project_id: row.project_id,
    }));
  } catch {
    options.value = [];
  } finally {
    loading.value = false;
  }
}, 300);

function onInputChange(value: string | number) {
  const text = String(value || '').trim();
  ipInput.value = text;
  if (!text) {
    options.value = [];
    return;
  }
  if (!VALID_IP.test(text)) {
    options.value = [];
    return;
  }
  remoteSearch(text);
}

function onPopupVisibleChange(visible: boolean) {
  popupVisible.value = visible;
}

function clearInput() {
  ipInput.value = '';
  options.value = [];
}

function onSearch() {
  const ip = ipInput.value.trim();
  if (!VALID_IP.test(ip)) return;
  popupVisible.value = false;
  router.push({ path: `/manage/instances/by-ip/${ip}`, query: { project_id: undefined } });
}

function handlePick(item: SearchRow) {
  popupVisible.value = false;
  router.push({ path: `/manage/instances/by-ip/${item.value}` });
}
</script>

<style lang="less" scoped>
.global-search-input-wrap {
  width: 260px;

  :deep(.t-input) {
    --td-input-border-color: rgba(255, 255, 255, 0.26);
    background: rgb(255 255 255 / 10%);
    color: #fff;
  }

  .line {
    display: inline-block;
    width: 1px;
    height: 16px;
    margin: 0 8px;
    background: rgb(255 255 255 / 30%);
  }
}

.global-search-ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.global-search-li {
  display: flex;
  justify-content: space-between;
  padding: 6px 10px;
  cursor: pointer;

  &:hover {
    background: var(--td-gray-color-1);
  }
}

.no-data-tip {
  padding: 16px 0;
  color: var(--td-text-color-placeholder);
  text-align: center;
}
</style>
