<template>
  <div
    class="tool-box"
    :style="{
      marginBottom:
        showCreate || custCreate || showExport || custExport || showColumnController || dropdownOptions.length
          ? '16px'
          : '0',
    }"
  >
    <div>
      <t-button id="table-list-tool-emit2" v-if="showCreate && !custCreate" theme="primary" @click="emit('create')">
        <template v-if="!hideCreateIcon" #icon><add-icon /></template>
        {{ createBtn }}
      </t-button>
      <slot v-else name="create"></slot>
      <t-tooltip :content="tipsContent">
        <help-circle-icon v-if="showCreate && tipsContent.length" size="large" style="margin-left: 8px" />
      </t-tooltip>
      <t-dropdown
        :options="dropdownOptions"
        :popup-props="{ overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` }) }"
        @click="clickHandler"
      >
        <t-button id="table-list-tool-more" v-if="dropdownOptions.length" variant="outline" style="margin-left: 8px">
          <span class="tdesign-demo-dropdown__text">
            更多操作
            <chevron-down-icon size="16" />
          </span>
        </t-button>
      </t-dropdown>
    </div>
    <div>
      <t-button id="table-list-tool-export" v-if="showExport && !custExport" theme="success" :loading="downloading" @click="emit('export')">
        <template #icon><file-export-icon /></template>
        导出
      </t-button>
      <slot v-else name="export"></slot>
      <t-button id="table-list-tool-emit" v-if="showColumnController" variant="outline" @click="emit('openController')">
        <template #icon><setting-icon /></template>
        列配置
      </t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { drop } from 'lodash';
import { AddIcon, HelpCircleIcon, FileExportIcon, SettingIcon, ChevronDownIcon } from 'tdesign-icons-vue-next';

const props = defineProps({
  showCreate: {
    type: Boolean,
    default: false,
  },
  custCreate: {
    type: Boolean,
    default: false,
  },
  custExport: {
    type: Boolean,
    default: false,
  },
  createBtn: {
    type: String,
    default: '',
  },
  tipsContent: {
    type: String,
    default: '',
  },
  showExport: {
    type: Boolean,
    default: false,
  },
  downloading: {
    type: Boolean,
    default: false,
  },
  showColumnController: {
    type: Boolean,
    default: false,
  },
  hideCreateIcon: {
    type: Boolean,
    default: false,
  },
  dropdownOptions: {
    type: Array,
    default: () => [],
  },
});
const emit = defineEmits(['create', 'export', 'openController', 'dropChange']);
const clickHandler = (val) => emit('dropChange', val);
</script>

<style lang="less" scoped>
.tool-box {
  width: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  > div {
    display: flex;
    align-items: center;
  }
}
.t-button + .t-button {
  margin-left: var(--td-comp-margin-s);
}
</style>
