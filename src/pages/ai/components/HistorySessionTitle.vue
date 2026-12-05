<template>
  <t-tooltip
    :content="text"
    placement="bottom-left"
    :disabled="!overflowing"
  >
    <div ref="elRef" class="history-session-title">{{ text }}</div>
  </t-tooltip>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from 'vue';

const props = defineProps<{ text: string }>();

const elRef = ref<HTMLElement | null>(null);
const overflowing = ref(false);

function measure() {
  const el = elRef.value;
  if (!el) {
    overflowing.value = false;
    return;
  }
  overflowing.value = el.scrollWidth > el.clientWidth;
}

let ro: ResizeObserver | null = null;

watch(
  elRef,
  (el) => {
    ro?.disconnect();
    ro = null;
    if (!el) {
      overflowing.value = false;
      return;
    }
    ro = new ResizeObserver(() => measure());
    ro.observe(el);
    nextTick(() => {
      measure();
      requestAnimationFrame(measure);
    });
  },
  { flush: 'post' },
);

watch(
  () => props.text,
  () =>
    nextTick(() => {
      measure();
      requestAnimationFrame(measure);
    }),
);

onBeforeUnmount(() => {
  ro?.disconnect();
  ro = null;
});
</script>

<style scoped lang="less">
.history-session-title {
  font-size: 12px;
  color: var(--chat-history-text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
