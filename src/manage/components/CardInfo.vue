<template>
  <!-- 复刻原版 card-info：白卡 + 标题左侧 4px 蓝竖条；horizontal-info 为 180px 灰底 label 排版。 -->
  <div class="manage-card-info" :class="{ 'border-less': borderLess, 'no-shadow': noShadow }">
    <div v-if="cardTitle" class="manage-card-info__title" :style="{ fontSize: `${titleFontSize}px` }">
      {{ cardTitle }}
      <slot name="title-extra" />
    </div>
    <div class="manage-card-info__body">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps({
  cardTitle: { type: String, default: '' },
  titleFontSize: { type: Number, default: 14 },
  borderLess: { type: Boolean, default: false },
  noShadow: { type: Boolean, default: false },
});
</script>

<style lang="less" scoped>
.manage-card-info {
  padding: 16px 20px;
  margin-bottom: 12px;
  background: #fff;
  border: 1px solid #e8e8e8;
  border-radius: 6px;
  box-shadow: 3px 3px 8px rgb(0 0 0 / 6%);

  &.border-less {
    border: none;
  }

  &.no-shadow {
    box-shadow: none;
  }

  &__title {
    position: relative;
    padding-left: 12px;
    margin-bottom: 14px;
    font-weight: 600;

    &::before {
      position: absolute;
      top: 2px;
      left: 0;
      width: 4px;
      height: 16px;
      background: #0052d9;
      border-radius: 2px;
      content: '';
    }
  }

  &__body {
    // horizontal-info：详情字段行排版
    :deep(.horizontal-info) {
      display: flex;
      align-items: flex-start;
      margin-bottom: 10px;
      font-size: 14px;
      line-height: 22px;

      .info-label {
        flex-shrink: 0;
        width: 180px;
        padding: 2px 8px;
        margin-right: 12px;
        color: var(--td-text-color-secondary);
        text-align: right;
        background: #f2f6fc;
        border-radius: 3px;
      }

      .info-value {
        flex: 1;
        min-width: 0;
        word-break: break-all;
      }
    }

    :deep(.flex-info-group) {
      display: grid;
      // 260px 下限：中等宽度（分屏/小窗）也能排两列，不再一行一字段纵向铺到底
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 10px 24px;

      .flex-info {
        display: flex;
        align-items: center;
        font-size: 14px;

        .info-label {
          flex-shrink: 0;
          padding: 2px 10px;
          margin-right: 10px;
          color: var(--td-text-color-secondary);
          background: #f2f6fc;
          border-radius: 3px;
        }

        .info-value {
          min-width: 0;
          word-break: break-all;
        }
      }
    }
  }
}
</style>
