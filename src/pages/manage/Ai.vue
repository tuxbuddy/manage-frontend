<template>
  <!-- AI 智能助手：复刻原版 AI 聊天窗（AIChatWindow），按需加载样式与组件。
       布局高度按新壳层换算：顶栏 48px + 内容区 padding 12px。 -->
  <div class="ai-route ai-chat-root">
    <ChatPage />
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue';

const ChatPage = defineAsyncComponent({
  /** loader：按需加载页面组件。 */
  loader: async () => {
    await import('@/pages/ai/style/index.css');
    await import('@/pages/ai/style/markdown.less');
    return import('@/pages/ai/pages/AIChatWindow.vue');
  },
  onError: (err) => {
    console.error('[AI] failed to load chat module', err);
  },
});
</script>

<style lang="less" scoped>
/**
 * 路由页填满主框架内容区。AIChatWindow 内部 .chat-body 用 flex:1 自适应，
 * 这里只需保证父级有"确定的高度上限"即可。
 *
 * 高度公式：100vh − 壳层顶栏(48px) − 底 padding(12px)；border-box 下 padding
 * 不会撑出元素高。内部 chat-page 用 flex:1 + min-height:0 撑满，真正可滚动区
 * 由 t-chat__list (overflow-y:auto) 接管。
 */
.ai-route {
  --route-top-header-height: 48px;
  --route-side-padding: 12px;

  height: calc(100vh - var(--route-top-header-height) - var(--route-side-padding));
  display: flex;
  flex-direction: column;
  padding: 0 var(--route-side-padding) var(--route-side-padding);
  overflow: hidden;
  box-sizing: border-box;
  // 抵消壳层内容区的 12px 顶部内边距，让聊天窗顶到页签位置
  margin-top: -12px;
}
</style>
