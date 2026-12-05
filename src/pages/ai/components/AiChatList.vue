<template>
  <div class="t-chat">
    <div ref="listRef" class="t-chat__list" @scroll="handleScroll">
      <div class="t-chat__inner">
        <div
          v-for="(item, index) in data"
          :key="item.id || `${item.role || 'message'}-${index}`"
          :class="[
            't-chat__message',
            `t-chat__message--${String(item.role || 'assistant').toLowerCase()}`,
            textLoading && index === data.length - 1 ? 't-chat__message--loading' : '',
          ]"
        >
          <div class="t-chat__message-content">
            <slot name="content" :item="item" :index="index" />
          </div>
        </div>
      </div>
    </div>
    <div class="t-chat__footer">
      <slot name="footer" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

defineOptions({ name: 'TChatList' });

withDefaults(
  defineProps<{
    data?: Array<Record<string, any>>;
    textLoading?: boolean;
  }>(),
  {
    /** data：初始化组件需要的响应式数据。 */
    data: () => [],
    textLoading: false,
  },
);

const emit = defineEmits<{
  scroll: [context: { e: Event }];
}>();

const listRef = ref<HTMLElement | null>(null);

/** handleScroll：更新消息列表的滚动状态。 */
function handleScroll(e: Event) {
  emit('scroll', { e });
}

/** scrollToBottom：将消息列表滚动到最新内容。 */
function scrollToBottom(options?: { behavior?: 'auto' | 'smooth' }) {
  const el = listRef.value;
  if (!el) return;
  el.scrollTo({ top: el.scrollHeight, behavior: options?.behavior || 'auto' });
}

defineExpose({ scrollToBottom });
</script>

<style scoped>
.t-chat__inner {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.t-chat__message {
  display: flex;
  width: 100%;
  min-width: 0;
}

.t-chat__message--user {
  justify-content: flex-end;
}

.t-chat__message-content {
  width: fit-content;
  max-width: 100%;
  min-width: 0;
  padding: 12px 14px;
  box-sizing: border-box;
}

.t-chat__message--assistant .t-chat__message-content,
.t-chat__message--error .t-chat__message-content,
.t-chat__message--cancel .t-chat__message-content {
  width: 100%;
}

.t-chat__footer {
  flex: none;
  width: 100%;
}
</style>
