<template>
  <div class="hist-filter" data-testid="histogram-filter">
    <el-input
      :model-value="modelValue"
      clearable
      size="small"
      aria-label="直方图标签"
      :aria-invalid="!valid"
      placeholder="如 env=prod,region=bj"
      enterkeyhint="search"
      @update:model-value="emit('update:modelValue', $event)"
      @keydown.enter="submit"
      @clear="clear"
    />
    <el-button size="small" :disabled="!valid" @click="submit()">筛选</el-button>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick } from 'vue';
import { validHistogramLabels } from '@/pages/manage/utils/kernel-observability';

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void;
  (event: 'apply'): void;
}>();
const valid = computed(() => validHistogramLabels(props.modelValue));

function submit(event?: KeyboardEvent) {
  if (event?.isComposing || event?.repeat) return;
  event?.preventDefault();
  if (valid.value) emit('apply');
}

async function clear() {
  await nextTick();
  if (!props.modelValue) emit('apply');
}
</script>

<style lang="less" scoped>
.hist-filter {
  display: flex;
  flex: 0 1 310px;
  gap: 6px;
  align-items: center;
  min-width: 0;
  font-weight: 400;

  :deep(.el-input) {
    min-width: 0;
  }
}
</style>
