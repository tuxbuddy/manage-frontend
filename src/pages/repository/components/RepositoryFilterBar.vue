<template>
  <search-box class="repository-filter-bar" :show-search="false" :auto-show-more="false">
    <slot />
    <template #search-btn>
      <div class="repository-filter-actions">
        <t-button type="button" theme="primary" :loading="loading" @click="emit('submit')">
          <template #icon><search-icon /></template>
          查询
        </t-button>
        <t-button type="button" variant="outline" :disabled="loading" @click="emit('reset')">清空</t-button>
      </div>
    </template>
  </search-box>
</template>

<script setup lang="ts">
import { SearchIcon } from 'tdesign-icons-vue-next';
import SearchBox from '@/components/table-list/components/search-box.vue';

withDefaults(defineProps<{ loading?: boolean }>(), { loading: false });
const emit = defineEmits<{ submit: []; reset: [] }>();
</script>

<style scoped lang="less">
.repository-filter-bar {
  box-sizing: border-box;
  gap: 20px;
  overflow: visible;

  :deep(.search-box-content) {
    flex: 1;
    min-width: 0;
    max-width: none;
    container-type: inline-size;
  }

  :deep(.t-form) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
    gap: 16px 24px;
    min-width: 0;
  }

  :deep(.t-form__item) {
    min-width: 0;
    margin: 0;
  }

  :deep(.t-form__controls),
  :deep(.t-form__controls-content),
  :deep(.t-input-adornment) {
    flex: 1;
    min-width: 0;
    width: 100%;
  }

  :deep(.filter-wide) {
    grid-column: span 2;
  }

  :deep(.t-date-range-picker) {
    min-width: 0;
  }
}

@container (max-width: 543px) {
  .repository-filter-bar :deep(.filter-wide) {
    grid-column: auto;
  }
}

.repository-filter-actions {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

@media (max-width: 900px) {
  .repository-filter-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 16px;
    padding: 16px;

    :deep(.t-form) {
      grid-template-columns: minmax(0, 1fr);
    }

    :deep(.filter-wide) {
      grid-column: auto;
    }
  }
}
</style>
