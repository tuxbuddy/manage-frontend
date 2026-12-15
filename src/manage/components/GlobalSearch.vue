<template>
  <!-- 顶栏全局主机搜索：支持 IP / 主机名 / MAC / 固资关键字，结果点击直达主机详情。 -->
  <div class="global-search-input-wrap">
    <t-select-input
      allow-input
      :value="ipInput"
      :popup-visible="popupVisible"
      :popup-props="{ overlayInnerStyle: { padding: '6px', minWidth: 'calc(100% - 32px)' } }"
      class="global-search-input"
      placeholder="搜索主机 IP / 主机名 / MAC"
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
              <span class="global-search-li__main">
                <span>{{ item.label }}</span>
                <span v-if="item.ip && item.ip !== item.label" class="global-search-li__ip">{{ item.ip }}</span>
              </span>
              <span v-if="item.project_name">{{ item.project_name }}</span>
            </li>
          </ul>
          <div v-else class="no-data-tip">未找到匹配的主机</div>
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
  /** 主机 id 字符串；缺失时回退 IP，供旧接口数据兼容。 */
  value: string;
  id?: number;
  label: string;
  hostname: string;
  ip: string;
  project_name: string;
  project_id?: number;
}

const router = useRouter();
const ipInput = ref('');
const popupVisible = ref(false);
const loading = ref(false);
const options = ref<SearchRow[]>([]);

const VALID_IP = /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

// 仅接受最后一次搜索的响应，避免慢请求覆盖新关键字的结果。
let searchSeq = 0;
// 记录最近一次已完成搜索的关键字：同关键字回车命中空结果时无需重复请求。
let lastSearchedKeyword = '';
async function fetchHosts(keyword: string): Promise<SearchRow[]> {
  const seq = ++searchSeq;
  loading.value = true;
  try {
    const data = await instanceApi.quickSearch(keyword);
    if (seq !== searchSeq) return options.value;
    const rows: SearchRow[] = (data.list || []).map((row: any) => {
      const hostname = String(row.hostname || '').trim();
      const ip = String(row.ip || '').trim();
      return {
        value: String(row.id ?? ip),
        id: typeof row.id === 'number' ? row.id : undefined,
        label: hostname || ip,
        hostname,
        ip,
        project_name: row.project_name || '',
        project_id: row.project_id,
      };
    });
    options.value = rows;
    lastSearchedKeyword = keyword;
    return rows;
  } catch {
    if (seq === searchSeq) {
      options.value = [];
      lastSearchedKeyword = keyword;
    }
    return [];
  } finally {
    if (seq === searchSeq) loading.value = false;
  }
}

const remoteSearch = debounce((keyword: string) => {
  void fetchHosts(keyword);
}, 300);

function onInputChange(value: string | number) {
  const text = String(value ?? '').trim();
  ipInput.value = text;
  if (!text) {
    remoteSearch.cancel();
    searchSeq += 1;
    lastSearchedKeyword = '';
    loading.value = false;
    options.value = [];
    popupVisible.value = false;
    return;
  }
  if (text !== lastSearchedKeyword) lastSearchedKeyword = '';
  popupVisible.value = true;
  remoteSearch(text);
}

function onPopupVisibleChange(visible: boolean) {
  popupVisible.value = visible;
}

function clearInput() {
  ipInput.value = '';
  options.value = [];
  popupVisible.value = false;
  loading.value = false;
  remoteSearch.cancel();
  searchSeq += 1;
  lastSearchedKeyword = '';
}

function handlePick(item: SearchRow) {
  popupVisible.value = false;
  // 新接口返回 id 时直达主机详情，无需再按 IP 二次查询；无 id 的老数据回退到 IP 查询页。
  if (item.id) {
    router.push({
      path: `/manage/instances/${item.id}`,
      query: item.project_id ? { project_id: String(item.project_id) } : {},
    });
    return;
  }
  if (item.ip) {
    router.push({ path: `/manage/instances/by-ip/${item.ip}` });
  }
}

async function onSearch() {
  const keyword = ipInput.value.trim();
  if (!keyword) return;
  remoteSearch.cancel();
  // 完整 IPv4 仍走原 IP 详情页：支持同一 IP 映射多台主机时先选择再进入。
  if (VALID_IP.test(keyword)) {
    popupVisible.value = false;
    router.push({ path: `/manage/instances/by-ip/${keyword}`, query: { project_id: undefined } });
    return;
  }
  let rows = options.value;
  if (!rows.length && lastSearchedKeyword !== keyword) {
    rows = await fetchHosts(keyword);
  }
  if (rows.length === 1) {
    handlePick(rows[0]);
    return;
  }
  // 多结果让用户在列表中点选；无结果也保持下拉展示「未找到匹配的主机」作为反馈。
  popupVisible.value = true;
}
</script>

<style lang="less" scoped>
.global-search-input-wrap {
  width: 460px;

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
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 10px;
  cursor: pointer;

  &:hover {
    background: var(--td-gray-color-1);
  }

  &__main {
    display: inline-flex;
    gap: 8px;
    align-items: baseline;
    min-width: 0;
  }

  &__ip {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }
}

.no-data-tip {
  padding: 16px 0;
  color: var(--td-text-color-placeholder);
  text-align: center;
}
</style>
