<template>
  <div class="column-settings">
    <t-tooltip content="显示列">
      <t-button shape="square" variant="outline" aria-label="显示列" @click="openSettings">
        <setting-icon />
      </t-button>
    </t-tooltip>
    <t-dialog
      :visible="visible"
      header="显示列"
      width="min(520px, calc(100vw - 32px))"
      :confirm-btn="{ content: '应用' }"
      @update:visible="visible = $event"
      @confirm="applyColumns"
    >
      <div class="column-presets">
        <t-button variant="text" @click="restoreDefaults">恢复默认</t-button>
        <t-button variant="text" @click="showFullFields">全部字段</t-button>
      </div>
      <t-checkbox-group :value="draftColumns" :options="checkboxOptions" class="column-options" @change="changeDraft" />
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SettingIcon } from 'tdesign-icons-vue-next';
import { changeRepositoryColumns, normalizeRepositoryColumns } from '../table-columns';
import type { RepositoryColumnOption } from '../table-columns';

const props = defineProps<{
  modelValue: string[];
  options: RepositoryColumnOption[];
  defaults: string[];
  fullFields: string[];
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();
const visible = ref(false);
const draftColumns = ref<string[]>([]);
const checkboxOptions = computed(() =>
  props.options.map((option) => ({
    value: option.value,
    label: option.label,
    disabled: Boolean(option.required),
  })),
);

/** openSettings：打开操作入口并准备其所需上下文。 */
function openSettings() {
  draftColumns.value = [...props.modelValue];
  visible.value = true;
}

/** changeDraft：封装本页面复用的数据转换或交互步骤。 */
function changeDraft(values: unknown) {
  draftColumns.value = changeRepositoryColumns(draftColumns.value, values, props.options, props.defaults);
}

/** restoreDefaults：恢复已有元数据，继续复用原会话。 */
function restoreDefaults() {
  draftColumns.value = normalizeRepositoryColumns(props.defaults, props.options, []);
}

/** showFullFields：封装本页面复用的数据转换或交互步骤。 */
function showFullFields() {
  draftColumns.value = normalizeRepositoryColumns(props.fullFields, props.options, props.defaults);
}

/** applyColumns：应用用户选择的配置并刷新相关视图。 */
function applyColumns() {
  emit('update:modelValue', [...draftColumns.value]);
  visible.value = false;
}
</script>

<style scoped lang="less">
.column-settings {
  display: inline-flex;
}

.column-presets {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.column-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;

  :deep(.t-checkbox) {
    min-width: 0;
    margin-right: 0;
  }
}

@media (max-width: 480px) {
  .column-options {
    grid-template-columns: 1fr;
  }
}
</style>
