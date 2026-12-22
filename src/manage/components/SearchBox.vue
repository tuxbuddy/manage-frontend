<template>
  <!-- 复刻原版 table-list/search-box：灰底筛选区，超过一行自动折叠为「更多条件/收起」。 -->
  <div ref="boxRef" class="manage-search-box">
    <div class="manage-search-box__items" :class="{ collapsed: collapsed && canCollapse }" ref="itemsRef">
      <slot />
    </div>
    <div class="manage-search-box__actions">
      <span
        v-if="canCollapse && overflowCount > 0"
        class="manage-search-box__more"
        @click="collapsed = !collapsed"
      >
        {{ collapsed ? `更多条件 (${overflowCount})` : '收起' }}
        <MIcon name="chevron-down" class="chevron" :class="{ flipped: !collapsed }" />
      </span>
      <el-button v-if="showQuery" type="primary" @click="$emit('query')">查询</el-button>
      <el-button v-if="showReset" @click="$emit('reset')">清空</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  collapsible: { type: Boolean, default: true },
  showQuery: { type: Boolean, default: true },
  showReset: { type: Boolean, default: false },
});
defineEmits<{ query: []; reset: [] }>();

const boxRef = ref<HTMLElement>();
const itemsRef = ref<HTMLElement>();
// 默认展开：与原版 search-box 一致，多行条件全部可见。
const collapsed = ref(false);
const rowCount = ref(1);

// 统计子项换行行数：按 offsetTop 分组。
const canCollapse = computed(() => props.collapsible && rowCount.value > 1);
const overflowCount = computed(() => {
  if (!itemsRef.value || rowCount.value <= 1) return 0;
  const tops = new Map<number, number>();
  Array.from(itemsRef.value.children).forEach((child) => {
    const top = Math.round((child as HTMLElement).getBoundingClientRect().top);
    tops.set(top, (tops.get(top) || 0) + 1);
  });
  const rows = Array.from(tops.keys()).sort((a, b) => a - b);
  let count = 0;
  rows.slice(1).forEach((top) => {
    count += tops.get(top) || 0;
  });
  return count;
});

let observer: ResizeObserver | null = null;
function measure() {
  if (!itemsRef.value) return;
  const tops = new Set<number>();
  Array.from(itemsRef.value.children).forEach((child) => {
    tops.add(Math.round((child as HTMLElement).getBoundingClientRect().top));
  });
  rowCount.value = Math.max(1, tops.size);
  if (rowCount.value <= 1) collapsed.value = true;
}
onMounted(() => {
  measure();
  observer = new ResizeObserver(() => measure());
  if (boxRef.value) observer.observe(boxRef.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style lang="less" scoped>
.manage-search-box {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 24px;
  margin-bottom: 12px;
  background: #fafbfc;
  border-radius: 6px;

  &__items {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 0 12px;

    &.collapsed {
      // 折叠时保留两行（表单标签 + 输入框不会被裁切）。
      max-height: 76px;
      overflow: hidden;
    }

    :deep(.el-form-item) {
      margin: 0 0 8px;
    }
  }

  &__actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    padding-top: 2px;
  }

  &__more {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0 4px;
    color: var(--td-brand-color);
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;

    .chevron {
      transition: transform 0.2s ease;

      &.flipped {
        transform: rotate(180deg);
      }
    }
  }
}
</style>
