<template>
  <!-- 复刻原版 TextEllipsis：多行截断 + 「…展开/收起」，ResizeObserver 判断溢出。 -->
  <div class="manage-text-ellipsis">
    <div
      ref="contentRef"
      class="manage-text-ellipsis__content"
      :style="{ lineHeight: `${lineHeight}px`, maxHeight: expanded ? 'none' : `${maxLines * lineHeight}px` }"
    >
      <slot />
    </div>
    <span v-if="overflowed" class="manage-text-ellipsis__toggle" @click="expanded = !expanded">
      {{ expanded ? '收起' : '…展开' }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  maxLines: { type: Number, default: 3 },
  lineHeight: { type: Number, default: 24 },
});

const contentRef = ref<HTMLElement>();
const expanded = ref(false);
const overflowed = ref(false);

let observer: ResizeObserver | null = null;
function measure() {
  if (!contentRef.value) return;
  overflowed.value = contentRef.value.scrollHeight > props.maxLines * props.lineHeight + 1;
  if (!overflowed.value) expanded.value = false;
}
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  if (contentRef.value) observer.observe(contentRef.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style lang="less" scoped>
.manage-text-ellipsis {
  width: 100%;

  &__content {
    overflow: hidden;
    word-break: break-all;
    transition: max-height 0.2s ease;
  }

  &__toggle {
    margin-top: 2px;
    color: var(--td-brand-color);
    font-size: 13px;
    white-space: nowrap;
    cursor: pointer;
  }
}
</style>
