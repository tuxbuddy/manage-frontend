<template>
  <!-- 复刻原版主机列表统计卡：标题+大数字+tips；alert 卡左侧红竖条；总数卡附状态圆点条。 -->
  <div class="manage-stat-card" :class="{ 'is-alert': alert, clickable }" @click="$emit('click')">
    <div class="manage-stat-card__title">{{ title }}</div>
    <div class="manage-stat-card__num">{{ num }}</div>
    <div v-if="tips" class="manage-stat-card__tips" :style="{ color: tipColor || 'inherit' }">
      {{ tips }}
    </div>
    <div v-if="$slots.default" class="manage-stat-card__extra">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps({
  title: { type: String, required: true },
  num: { type: [Number, String], default: 0 },
  tips: { type: String, default: '' },
  tipColor: { type: String, default: '' },
  alert: { type: Boolean, default: false },
  clickable: { type: Boolean, default: false },
});
defineEmits<{ click: [] }>();
</script>

<style lang="less" scoped>
.manage-stat-card {
  position: relative;
  padding: 16px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  overflow: hidden;

  &.clickable {
    cursor: pointer;

    &:hover {
      border-color: var(--td-brand-color);
      box-shadow: 0 2px 8px rgb(0 82 217 / 12%);
    }
  }

  &.is-alert {
    border-color: #f5222d;

    &::before {
      position: absolute;
      top: 0;
      left: 0;
      width: 4px;
      height: 100%;
      background: #f5222d;
      content: '';
    }
  }

  &__title {
    margin-bottom: 6px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__num {
    font-size: 34px;
    font-weight: 600;
    line-height: 40px;
  }

  &__tips {
    margin-top: 4px;
    font-size: 12px;
    color: var(--td-text-color-placeholder);
  }

  &__extra {
    margin-top: 8px;
    font-size: 12px;
  }

  // 状态圆点条（总数卡）
  :deep(.dot-line) {
    display: flex;
    gap: 12px;
    align-items: center;
    color: var(--td-text-color-secondary);

    .dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 4px;
      border-radius: 50%;
    }
  }
}
</style>
