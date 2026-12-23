<template>
  <!-- 复刻原版页签路由（tab-router）：首个页签固定为首页，其余可关闭；支持刷新/关闭其他/前后。 -->
  <div class="tab-strip">
    <div v-for="(tab, index) in tabs" :key="tab.path" class="tab-strip__tab" :class="{ active: tab.path === route.path }" @click="navigate(tab)">
      <span class="tab-strip__label">{{ tab.title }}</span>
      <el-popover v-if="index > 0" trigger="click" placement="bottom-end" :width="110" popper-style="padding: 4px 0">
        <template #reference>
          <MIcon name="chevron-down" class="tab-strip__more" @click.stop />
        </template>
        <div class="tab-strip__menu">
          <div class="tab-strip__menu-item" @click="refresh(tab)">刷新</div>
          <div v-if="index < tabs.length - 1" class="tab-strip__menu-item" @click="closeBehind(tab.path)">关闭右侧</div>
          <div v-if="index > 1" class="tab-strip__menu-item" @click="closeAhead(tab.path)">关闭左侧</div>
          <div class="tab-strip__menu-item" @click="closeOther(tab.path)">关闭其他</div>
        </div>
      </el-popover>
      <el-icon v-if="index > 0" class="tab-strip__close" @click.stop="close(tab.path)"><close-icon /></el-icon>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Close as CloseIcon } from '@element-plus/icons-vue';

interface TabItem {
  path: string;
  title: string;
}

const STORAGE_KEY = 'tabRouterList';
const route = useRoute();
const router = useRouter();
const tabs = ref<TabItem[]>([]);
const emit = defineEmits<{ refresh: [] }>();

function restore(): TabItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as TabItem[];
    return Array.isArray(raw) && raw.length ? raw : [];
  } catch {
    return [];
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs.value));
}

function currentTitle(): string {
  const leaf = route.matched[route.matched.length - 1];
  return (leaf?.meta?.title as string) || route.path;
}

function syncRoute() {
  if (route.path === '/manage/login' || route.path === '/manage/403') return;
  if (!tabs.value.length) tabs.value = restore();
  const home = tabs.value[0];
  if (!home || home.path !== '/manage/workbench') {
    tabs.value.unshift({ path: '/manage/workbench', title: '首页' });
  }
  if (!tabs.value.some((tab) => tab.path === route.path)) {
    tabs.value.push({ path: route.path, title: currentTitle() });
  } else if (route.path !== '/manage/workbench') {
    const found = tabs.value.find((tab) => tab.path === route.path);
    if (found) found.title = currentTitle();
  }
  persist();
}

watch(() => route.fullPath, syncRoute, { immediate: true });

function navigate(tab: TabItem) {
  if (tab.path !== route.path) router.push(tab.path);
}

function close(path: string) {
  const index = tabs.value.findIndex((tab) => tab.path === path);
  if (index <= 0) return;
  tabs.value.splice(index, 1);
  persist();
  if (route.path === path) {
    const next = tabs.value[index] || tabs.value[index - 1];
    if (next) router.push(next.path);
  }
}

function closeOther(path: string) {
  tabs.value = [tabs.value[0], tabs.value.find((tab) => tab.path === path)!].filter(Boolean);
  persist();
  if (route.path !== path) router.push(path);
}

function closeAhead(path: string) {
  const index = tabs.value.findIndex((tab) => tab.path === path);
  tabs.value = [tabs.value[0], ...tabs.value.slice(index)];
  persist();
}

function closeBehind(path: string) {
  const index = tabs.value.findIndex((tab) => tab.path === path);
  tabs.value = tabs.value.slice(0, index + 1);
  persist();
  if (!tabs.value.some((tab) => tab.path === route.path)) router.push(path);
}

function refresh(tab: TabItem) {
  if (tab.path === route.path) emit('refresh');
  else router.push(tab.path);
}
</script>

<style lang="less" scoped>
.tab-strip {
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  margin-bottom: 10px;
  overflow-x: auto;

  &::-webkit-scrollbar {
    height: 0;
  }

  &__tab {
    display: inline-flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
    padding: 4px 10px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
    background: #fff;
    border: 1px solid var(--td-component-border);
    border-radius: 3px;
    cursor: pointer;
    user-select: none;

    &.active {
      color: var(--td-brand-color);
      border-color: var(--td-brand-color);
    }

    &:hover {
      color: var(--td-brand-color);
    }
  }

  &__label {
    max-width: 160px;
    white-space: nowrap;
  }

  &__close {
    color: var(--td-text-color-placeholder);

    &:hover {
      color: var(--td-brand-color);
    }
  }

  &__more {
    color: var(--td-text-color-placeholder);
  }

  &__menu {
    min-width: 96px;

    &-item {
      padding: 6px 14px;
      cursor: pointer;

      &:hover {
        color: var(--td-brand-color);
        background: var(--td-gray-color-1);
      }
    }
  }
}
</style>
