<template>
  <div ref="container" class="readings">
    <MTable v-if="!compact" row-key="row_key" size="small" :data="rows" :columns="columns">
      <template #value_display="{ row }">
        <strong>{{ row.value_display }}</strong>
      </template>
      <template #raw_display="{ row }">
        <span>{{ row.raw_display }}</span>
        <el-link v-if="inspectable" class="inspect" underline="never" type="primary" @click="emit('inspect', row)">
          原始采样
        </el-link>
      </template>
    </MTable>
    <template v-else>
      <article v-for="row in rows" :key="row.row_key" class="reading" :data-metric="row.metric">
        <strong>{{ row.label_display }}</strong>
        <code v-if="row.metric !== row.label_display">{{ row.metric }}</code>
        <dl>
          <dt>当前值</dt>
          <dd class="current">{{ row.value_display }}{{ row.unit_display && row.value_display !== '-' ? ' ' + row.unit_display : '' }}</dd>
          <dt>原始值</dt>
          <dd>{{ row.raw_display }}</dd>
          <dt>采集时间</dt>
          <dd>{{ row.ts_display }}</dd>
        </dl>
        <el-button v-if="inspectable" plain size="small" :aria-label="row.label_display + '原始采样'" @click="emit('inspect', row)">
          原始采样
        </el-button>
      </article>
      <span v-if="!rows.length" class="empty">暂无可核对的最新值</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

interface Reading {
  row_key: string;
  metric: string;
  label_display: string;
  unit_display: string;
  value_display: string;
  raw_display: string;
  ts_display: string;
}

const props = defineProps<{ rows: Reading[]; inspectable?: boolean }>();
const emit = defineEmits<{ inspect: [row: Reading] }>();
const container = ref<HTMLElement>();
const width = ref(0);
const columns = computed(() => [
  { colKey: 'label_display', title: '指标名称', minWidth: 140 },
  { colKey: 'metric', title: '原始指标名', minWidth: 138 },
  { colKey: 'unit_display', title: '单位', width: 70 },
  { colKey: 'value_display', title: '当前值', minWidth: 90 },
  { colKey: 'raw_display', title: '原始值', minWidth: props.inspectable ? 206 : 136 },
  { colKey: 'ts_display', title: '采集时间', width: 166 },
]);
// 侧栏和抽屉也可能让宽屏浏览器的内容区变窄，按可用宽度切换。
const compact = computed(() => width.value > 0 && width.value < (props.inspectable ? 820 : 750));
let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => { width.value = entry.contentRect.width; });
  if (container.value) observer.observe(container.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style lang="less" scoped>
.readings {
  min-width: 0;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;

  .inspect {
    margin-left: 8px;
  }

  .empty {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.reading {
  padding: 12px 0;
  font-size: 13px;
  line-height: 1.5;

  & + & {
    border-top: 1px solid var(--td-component-border);
  }

  code {
    display: block;
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }

  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 6px 8px;
    margin: 8px 0;
  }

  dt {
    color: var(--td-text-color-secondary);
  }

  dd {
    margin: 0;
    text-align: right;
  }

  .current {
    color: var(--td-brand-color);
    font-weight: 600;
  }
}
</style>
