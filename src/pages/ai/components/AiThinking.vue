<template>
  <section class="ai-thinking" :class="`ai-thinking--${status}`">
    <button type="button" class="ai-thinking__header" :aria-expanded="!collapsed" @click="toggle">
      <span class="ai-thinking__title">{{ content?.title || '思考过程' }}</span>
      <chevron-down-icon v-if="collapsed" />
      <chevron-up-icon v-else />
    </button>
    <div v-show="!collapsed" class="ai-thinking__body">
      <markdown-renderer :content="content?.text || ''" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { ChevronDownIcon, ChevronUpIcon } from 'tdesign-icons-vue-next';

import MarkdownRenderer from '@/pages/ai/components/MarkdownRenderer.vue';

defineOptions({ name: 'TChatThinking' });

const props = withDefaults(
  defineProps<{
    content?: { title?: string; text?: string };
    status?: string;
    collapsed?: boolean;
  }>(),
  {
    /** content：读取并展示当前思考内容。 */
    content: () => ({}),
    status: 'pending',
    collapsed: false,
  },
);

const emit = defineEmits<{
  'collapsed-change': [collapsed: boolean];
}>();

/** toggle：切换思考内容的展开状态。 */
function toggle() {
  emit('collapsed-change', !props.collapsed);
}
</script>

<style scoped>
.ai-thinking {
  width: 100%;
  border-left: 3px solid var(--td-brand-color-3);
  background: var(--td-bg-color-secondarycontainer);
}

.ai-thinking__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 36px;
  padding: 8px 12px;
  border: 0;
  color: var(--td-text-color-secondary);
  background: transparent;
  cursor: pointer;
  box-sizing: border-box;
}

.ai-thinking__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-thinking__body {
  padding: 0 12px 10px;
  color: var(--td-text-color-secondary);
}
</style>
