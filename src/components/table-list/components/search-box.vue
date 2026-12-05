<template>
  <div class="search-box">
    <div
      class="search-box-content"
      :class="[props.autoShowMore ? '' : 'max-style', { collapsed: showMore && !expandMore }]"
      :style="{ height: contentHeight }"
    >
      <div ref="contentRef">
        <slot></slot>
      </div>
    </div>
    <div v-if="props.showSearch" class="search-box-btn">
      <template v-if="props.autoShowMore && showMore">
        <t-button id="table-list-search-more" v-if="!expandMore" variant="text" @click="expandMore = !expandMore">
          <span class="tdesign-demo-dropdown__text">
            更多条件
            <chevron-down-icon size="16" />
          </span>
        </t-button>
        <t-button id="table-list-search-expand" v-else variant="text" @click="expandMore = !expandMore">
          <span class="tdesign-demo-dropdown__text">
            收起
            <chevron-up-icon size="16" />
          </span>
        </t-button>
      </template>
      <t-button id="table-list-search" v-if="optionsLen" theme="primary" @click="emit('submit')">
        <template #icon><search-icon /></template>
        查询
      </t-button>
      <t-button id="table-list-search-3" v-if="optionsLen >= 3" variant="outline" @click="emit('reset')">清空</t-button>
    </div>
    <slot v-else name="search-btn"></slot>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import { SearchIcon, ChevronDownIcon, ChevronUpIcon } from 'tdesign-icons-vue-next';
import { getSettingStore } from '@/store/modules/setting';

const props = defineProps({
  showSearch: {
    type: Boolean,
    default: true,
  },
  autoShowMore: {
    type: Boolean,
    default: true,
  },
});
const emit = defineEmits(['submit', 'reset']);
const contentRef = ref(null);
const expandMore = ref(false);
const optionsLen = ref(0);
const showMore = ref(false);
const setting = computed(() => getSettingStore());
const collapsedRowHeight = 40;

const contentHeight = computed(() => {
  if (!optionsLen.value) return '0';
  if (!props.autoShowMore || !showMore.value || expandMore.value) return 'auto';
  return `${collapsedRowHeight}px`;
});

const autoComputed = () => {
  optionsLen.value = contentRef?.value
    ? contentRef.value.getElementsByClassName('t-form__item').length
    : 0;
  if (!props.autoShowMore) {
    showMore.value = false;
    expandMore.value = true;
    return;
  }
  const el = contentRef?.value;
  if (!el) {
    showMore.value = false;
    return;
  }
  // 仅当折叠为一行时确实有表单项被裁切，才展示「更多条件」
  el.style.maxHeight = `${collapsedRowHeight}px`;
  el.style.overflow = 'hidden';
  showMore.value = el.scrollHeight > el.clientHeight + 1;
  el.style.maxHeight = '';
  el.style.overflow = '';
  if (!showMore.value) expandMore.value = false;
};

onMounted(() => {
  nextTick(() => {
    autoComputed();
  });
  window.addEventListener('resize', autoComputed);
});

onBeforeUnmount(() => window.removeEventListener('resize', autoComputed));

watch(
  () => setting.value.isSidebarCompact,
  () => setTimeout(() => autoComputed(), 200),
);
</script>

<style lang="less" scoped>
// 全站列表页搜索栏：浅灰底卡片 + prepend 标签等宽对齐
// --search-prepend-width 控制 t-input-adornment 前缀标签的最小宽度，
// 用于让不同字数的 label（如"IP："/"Agent 状态："/"内核版本："）
// 起始位置严格对齐，解决"控件左边缘对不齐"的视觉问题。
.search-box {
  --search-prepend-width: 96px;
  width: 100%;
  position: relative;
  display: flex;
  padding: 16px 24px;
  justify-content: flex-start;
  align-items: center;
  flex-wrap: nowrap;
  gap: 12px;
  background: #fafbfc;
  margin-bottom: 16px;
  overflow: hidden;
  border-radius: var(--td-radius-default);
  &-content {
    position: relative;
    flex: 1;
    min-width: 0;
    max-width: calc(100% - 220px);
    &.collapsed {
      overflow: hidden;
    }
    &:deep(.t-form__item) {
      position: relative;
      min-width: 300px;
      margin-bottom: 0;
      .t-input-adornment {
        width: 100%;
      }
    }
    // 让 t-input-adornment 的前缀 label 等宽、右对齐到冒号
    &:deep(.t-input-adornment__prepend) {
      min-width: var(--search-prepend-width);
      box-sizing: border-box;
      padding: 0 8px 0 0;
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      color: var(--td-text-color-secondary);
      font-weight: 400;
      background: transparent;
      border: 0;
    }
    // 让所有控件（input / select / cascader / date-picker）填满 form-item 剩余宽度
    &:deep(.t-input),
    &:deep(.t-select),
    &:deep(.t-cascader),
    &:deep(.t-date-picker),
    &:deep(.t-date-range-picker) {
      width: 100% !important;
    }
  }
  @media (max-width: 1600px) {
    --search-prepend-width: 88px;
    &-content {
      max-width: calc(100% - 280px);
      &:deep(.t-form__item) {
        position: relative;
        min-width: 260px;
      }
    }
  }
  &-btn {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-shrink: 0;
    gap: 8px;
    min-height: 32px;
  }
}
.max-style {
  max-width: max-content;
}
.t-button + .t-button {
  margin-left: var(--td-comp-margin-s);
}
</style>
