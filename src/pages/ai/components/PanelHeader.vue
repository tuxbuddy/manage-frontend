<template>
  <div class="panel-header" :class="{ 'panel-header--no-border': !border }">
    <div class="panel-header__title">
      <slot name="title">
        <span class="panel-header__title-text">{{ props.title }}</span>
      </slot>
    </div>
    <div class="panel-header__actions">
      <slot name="actions"></slot>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    title: string;
    border?: boolean;
  }>(),
  { border: true },
);
</script>

<style lang="less" scoped>
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  &.panel-header--no-border {
    border-bottom: none;
  }
}

.panel-header__title {
  margin: 0;
  flex: 1 1 0%;
  min-width: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 0;
}

.panel-header__title-text {
  font-size: 18px;
  font-weight: 600;
  color: var(--td-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-header__actions {
  flex: 0 0 auto;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
  min-width: 0;

  :deep(.t-button) {
    padding: var(--chat-button-icon-padding, 4px);
  }
}
</style>
