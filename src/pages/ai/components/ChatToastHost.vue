<template>
  <div
    id="chat-window-toast-anchor"
    class="chat-window-toast-anchor"
    aria-hidden="true"
  />
</template>

<script setup lang="ts">
defineOptions({ name: 'ChatToastHost' });
</script>

<!-- 非 scoped：Message 会往锚点内插入包装节点与 .t-message__list -->
<style lang="less">
.chat-window-toast-anchor {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 6001;
}

/* 覆盖 TDesign .t-message__list { position: fixed }，使 top/left 相对聊天窗 */
.chat-window-toast-anchor .t-message__list {
  position: absolute !important;
  pointer-events: none;
}

.chat-window-toast-anchor .t-message__list .t-message {
  pointer-events: auto;
}
</style>
