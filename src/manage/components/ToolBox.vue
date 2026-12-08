<template>
  <!-- 复刻原版 table-list/tool-box：左侧新建(+help/扩展)，右侧扩展插槽(导出/列配置)。 -->
  <div class="manage-tool-box">
    <div class="manage-tool-box__left">
      <t-button v-if="createText" theme="primary" @click="$emit('create')">
        <template #icon><t-icon v-if="!hideCreateIcon" name="add" /></template>
        {{ createText }}
      </t-button>
      <t-tooltip v-if="tips" :content="tips">
        <t-icon name="help-circle" class="manage-tool-box__tips" />
      </t-tooltip>
      <!-- 更多操作下拉、其他按钮经插槽自行组合 -->
      <slot name="left" />
    </div>
    <div class="manage-tool-box__right">
      <slot name="right" />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps({
  createText: { type: String, default: '' },
  tips: { type: String, default: '' },
  hideCreateIcon: { type: Boolean, default: false },
});
defineEmits<{ create: [] }>();
</script>

<style lang="less" scoped>
.manage-tool-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 0;
  margin-bottom: 12px;

  &__left {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  &__tips {
    color: var(--td-gray-color-8);
    cursor: pointer;

    &:hover {
      color: var(--td-brand-color);
    }
  }

  &__right {
    display: flex;
    gap: 10px;
    align-items: center;
  }
}
</style>
