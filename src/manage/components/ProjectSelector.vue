<template>
  <!-- 复刻原版侧栏项目(部门)选择器：hover 弹出搜索+列表，点击切换并记忆 LAST_PROJECT_ID。 -->
  <div class="project-selector" @mouseenter="visible = true" @mouseleave="visible = false">
    <t-popup :visible="visible" placement="bottom" :overlay-style="{ minWidth: '260px' }">
      <template #content>
        <div class="project-selector__popup">
          <t-input v-model="keyword" :placeholder="`搜索${TERMS.PROJECT}`" clearable>
            <template #suffix><t-icon name="search" /></template>
          </t-input>
          <div class="project-selector__list">
            <t-loading v-show="isLoading" />
            <template v-if="filteredList.length > 0">
              <div
                v-for="item in filteredList"
                :key="item.id"
                class="project-selector__item"
                :class="{ active: item.id === projectId }"
                @click="onPick(item)"
              >
                <p class="project-selector__name" :title="item.name">{{ item.name }}</p>
              </div>
            </template>
            <div v-else class="project-selector__empty">没有数据~</div>
          </div>
        </div>
      </template>
      <div class="project-selector__trigger">
        <t-tooltip :content="projectName || '选择部门'" theme="light" placement="right">
          <span class="project-selector__current">{{ projectName || '全部' }}</span>
        </t-tooltip>
        <div class="project-selector__swap" />
      </div>
    </t-popup>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { TERMS } from '@/manage/terms';
import { useProjectScope } from '@/manage/projectScope';
import type { Project } from '@/manage/api';

const router = useRouter();
const { projects, projectId, projectName, ensureProjects, bindScope, switchProject } = useProjectScope();

const visible = ref(false);
const keyword = ref('');
const isLoading = ref(false);

const filteredList = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return projects.value;
  return projects.value.filter((item) => item.name.toLowerCase().includes(kw));
});

onMounted(async () => {
  isLoading.value = true;
  try {
    await ensureProjects();
    await bindScope();
  } catch {
    // 拉取失败不阻塞壳层；页面各自有错误提示。
  } finally {
    isLoading.value = false;
  }
});

function onPick(item: Project) {
  visible.value = false;
  if (item.id === projectId.value && router.currentRoute.value.path === '/manage/dashboard') return;
  switchProject(item.id);
}
</script>

<style lang="less" scoped>
.project-selector {
  &__popup {
    max-height: 480px;
    padding: 16px;
    overflow-y: auto;
  }

  &__list {
    margin-top: 8px;
  }

  &__item {
    padding: 6px 8px;
    margin-bottom: 4px;
    border: 1px solid #d9dce4;
    border-radius: 4px;
    cursor: pointer;

    &:hover,
    &.active {
      background: #e5edfb;
      border-color: #0052d9;
    }

    &.active .project-selector__name {
      color: #0052d9;
    }
  }

  &__name {
    margin: 0;
    overflow: hidden;
    color: #6b7597;
    font-size: 14px;
    line-height: 20px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__empty {
    padding: 16px 0;
    color: var(--td-text-color-placeholder);
    text-align: center;
  }

  &__trigger {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    cursor: pointer;

    &:hover {
      background: var(--td-gray-color-2);
    }
  }

  &__current {
    max-width: 160px;
    overflow: hidden;
    color: #0052d9;
    font-size: 15px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__swap {
    width: 16px;
    height: 16px;
    background: url('@/assets/images/swap.svg') no-repeat;
    background-size: 100% 100%;
  }
}
</style>
