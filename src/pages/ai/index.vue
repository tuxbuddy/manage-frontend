<template>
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
    await import('@/pages/ai/style/premium.css');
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
 * 高度 / 留白策略：
 *   - 顶栏高度 var 来源：layouts/components/Header.vue 的 <t-head-menu height="56px">；
 *     SideNav.vue 同步 56px，是全局顶栏约定。如果哪天顶栏改高，改这里这一个 var。
 *   - padding-top 设为 0：左侧 .left-nav-selector（SideNav 项目选择面板）顶部
 *     紧贴顶栏底沿、不留间距；为了让本路由页卡片顶部跟它"持平"，这里也不留顶
 *     padding。左/右/下仍保留 padding 让卡片与边缘有呼吸感。
 *   - 高度公式：100vh − 顶栏 − 底 padding；border-box 下 padding 不会撑出元素高。
 *
 * 与 osportrait/index.vue 的 calc(100vh - 120px) 同款手法，避免聊天内容无限撑高
 * 把输入框顶出视口。内部 chat-page 用 flex:1 + min-height:0 撑满，真正可滚动区
 * 由 t-chat__list (overflow-y:auto) 接管。
 */
.ai-route {
  --route-top-header-height: 56px;
  --route-side-padding: 12px;

  height: calc(100vh - var(--route-top-header-height) - var(--route-side-padding));
  display: flex;
  flex-direction: column;
  padding: 0 var(--route-side-padding) var(--route-side-padding);
  overflow: hidden;
  box-sizing: border-box;
}
</style>
