<template>
  <div class="progress-page">
    <PanelHeader :title="fallbackTitle" :border="false">
      <template #title>
        <span class="progress-header-title">{{ headerTitle }}</span>
        <t-button
          theme="default"
          size="small"
          class="progress-header-back"
          @click="handleBack"
        >
          <template #icon>
            <t-icon name="rollback" />
          </template>
          关闭
        </t-button>
      </template>
      <!-- <template #actions>
        <t-button
          theme="default"
          variant="text"
          size="small"
          @click="handleShare"
        >
          <template #icon>
            <t-icon name="share" />
          </template>
          分享
        </t-button>
      </template> -->
    </PanelHeader>
    <div class="progress-body">
      <template v-if="hasDetailBody">
        <MarkdownRenderer
          v-if="bodyFormat === 'markdown'"
          :content="bodyText"
        />
        <pre v-else class="progress-pre">{{ bodyText }}</pre>
      </template>
      <div v-else class="progress-empty">
        <p class="progress-empty__text">暂无详情。</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue';
import PanelHeader from '@/pages/ai/components/PanelHeader.vue';
import MarkdownRenderer from '@/pages/ai/components/MarkdownRenderer.vue';
import {
  PROGRESS_PANEL_TITLE_KEY,
  PROGRESS_PANEL_BODY_KEY,
  PROGRESS_PANEL_FORMAT_KEY,
  type SseEventDetailFormat,
} from '@/pages/ai/utils/sseEventDetail';
import '@/pages/ai/style/highlight.css';

const fallbackTitle = '进展';

const titleRef = inject(PROGRESS_PANEL_TITLE_KEY, null) as Ref<string> | null;
const bodyRef = inject(PROGRESS_PANEL_BODY_KEY, null) as Ref<string> | null;
const formatRef = inject(
  PROGRESS_PANEL_FORMAT_KEY,
  null,
) as Ref<SseEventDetailFormat> | null;

const localTitle = ref('');
const localBody = ref('');
const localFormat = ref<SseEventDetailFormat>('plaintext');

const titleSource = titleRef ?? localTitle;
const bodySource = bodyRef ?? localBody;
const formatSource = formatRef ?? localFormat;

const headerTitle = computed(() => {
  const t = titleSource.value.trim();
  return t || fallbackTitle;
});

const bodyText = computed(() => bodySource.value);
const bodyFormat = computed(() => formatSource.value);

const hasDetailBody = computed(() => bodyText.value.trim().length > 0);

const backToChat = inject<() => void>('backToChat');
const handleBack = () => {
  backToChat?.();
};
</script>

<style lang="less" scoped>
.progress-page {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--td-chat-background-color);
}

.progress-body {
  flex: 1;
  overflow: auto;
  padding: 16px 20px;
}

.progress-body :deep(.markdown-content) {
  max-width: min(720px, 100%);
  margin: 0 auto;
  line-height: 1.6;
  overflow-wrap: break-word;
  word-break: break-word;
}

.progress-pre {
  margin: 0;
  max-width: min(720px, 100%);
  padding: 12px 14px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--td-text-color-primary);
  background: var(--chat-history-bg);
}

.progress-empty {
  max-width: min(720px, 100%);
  margin: 0 auto;
  padding: 24px 0;
}

.progress-empty__text {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--td-text-color-secondary);
}

.progress-header-back {
  margin-left: 4px;
}

.progress-header-title {
  font-size: 16px;
  font-weight: 500;
  color: var(--td-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
