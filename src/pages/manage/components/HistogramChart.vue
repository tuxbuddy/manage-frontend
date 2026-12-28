<template>
  <!-- 自绘 SVG 直方图柱状图（issue #5）：桶区间频次柱 + P50/P95/P99 摘要 chips +
       质量降级徽标。与 MetricChart 同一渲染约定：不引入 echarts，viewBox 与
       CSS 像素 1:1。0 桶 / 全 0 频次渲染「暂无分布」占位，绝不画 0 值柱。 -->
  <div class="hist-chart">
    <div class="hist-chart__head">
      <div class="hist-chart__title">
        <span class="hist-chart__dot" :style="{ background: color }" />
        <span class="hist-chart__name">{{ title }}</span>
        <code class="hist-chart__en">{{ kind }}</code>
        <span v-if="unitText" class="hist-chart__unit">单位：{{ unitText }}</span>
      </div>
      <div class="hist-chart__quality">
        <el-tooltip v-for="chip in quality" :key="chip.quality" :content="chip.hint" :disabled="!chip.hint">
          <el-tag :type="chip.theme" effect="light" size="small">{{ chip.label }}</el-tag>
        </el-tooltip>
      </div>
    </div>

    <p v-if="coverage" class="hist-chart__coverage" :class="{ partial: truncated || incompleteSamples || legacyRollup }"
       data-testid="histogram-coverage">{{ coverage }}</p>
    <div ref="bodyRef" class="hist-chart__body" @mousemove="onMove" @mouseleave="hover = null">
      <svg v-if="bars.length" :viewBox="`0 0 ${chartWidth} ${chartHeight}`" preserveAspectRatio="none">
        <!-- 纵轴网格线与刻度（区间频次） -->
        <g v-for="tick in yTicks" :key="`y-${tick.value}`">
          <line :x1="paddingLeft" :x2="chartWidth - paddingRight" :y1="tick.y" :y2="tick.y" class="hist-chart__grid" />
          <text :x="paddingLeft - 6" :y="tick.y + 3" class="hist-chart__ylabel">{{ tick.label }}</text>
        </g>

        <!-- 分布柱：log2 桶按等宽槽位排布（桶上界跨数量级，线性坐标会把低桶压没了） -->
        <rect
          v-for="(bar, index) in bars"
          :key="`bar-${index}`"
          :x="barX(index)"
          :y="barY(bar.height)"
          :width="barWidth"
          :height="plotBottom - barY(bar.height)"
          :fill="hoverIndex === index ? hoverColor : color"
          :opacity="hoverIndex === -1 || hoverIndex === index ? 1 : 0.45"
          rx="1"
        />

        <!-- 分位数参考线（P95），落点在桶序数轴上按累计频次近似定位 -->
        <line
          v-if="p95Marker"
          :x1="p95Marker.x"
          :x2="p95Marker.x"
          :y1="paddingTop"
          :y2="plotBottom"
          class="hist-chart__marker"
        />
        <text v-if="p95Marker" :x="p95Marker.x + 4" :y="paddingTop + 10" class="hist-chart__markertext">P95</text>
      </svg>
      <div v-else class="hist-chart__empty">
        <span>窗口内暂无桶分布</span>
        <span v-if="incompleteSamples" class="hist-chart__empty-hint">已收到批次，分桶不完整，请检查补传记录</span>
        <span v-else class="hist-chart__empty-hint">窗口内没有可用观测，无法判断延迟</span>
      </div>

      <!-- 悬停读数 -->
      <div v-if="hover" class="hist-chart__tooltip" :style="{ left: `${tooltipLeft}px`, top: '4px' }">
        <div class="hist-chart__tooltip-le">≤ {{ hover.leText }}</div>
        <div class="hist-chart__tooltip-row"><span>区间频次</span><b>{{ hover.delta }}</b></div>
        <div class="hist-chart__tooltip-row"><span>累计计数</span><b>{{ hover.count }}</b></div>
        <div class="hist-chart__tooltip-row"><span>占比</span><b>{{ hover.percent }}</b></div>
      </div>
    </div>

    <!-- 桶上界轴（稀疏标注，防拥挤） -->
    <div v-if="bars.length" class="hist-chart__axis">
      <span v-for="tick in xTicks" :key="`x-${tick.index}`">≤{{ tick.text }}</span>
    </div>

    <!-- 分位数摘要 chips + 样本统计 -->
    <div class="hist-chart__stats">
      <span>P50 <b>{{ p50Text }}</b></span>
      <span>P95 <b :class="{ warn: p95Hot }">{{ p95Text }}</b></span>
      <span>P99 <b :class="{ warn: p99Hot, danger: p99Critical }">{{ p99Text }}</b></span>
      <span class="hist-chart__count">{{ sampleCountText }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  formatLatencyText,
  type QualityChip,
  type BucketBar,
} from '@/pages/manage/utils/kernel-observability';

const props = withDefaults(defineProps<{
  /** kind 中文名。 */
  title: string;
  /** kind 英文标识（角标）。 */
  kind: string;
  /** 桶柱数据（bucketBars 产出；空数组 → 暂无分布占位）。 */
  bars: BucketBar[];
  /** 原始单位（nanoseconds/microseconds/count），分位数换算用。 */
  unit: string;
  /** 窗口分位数（原始单位）。 */
  p50?: number;
  p95?: number;
  p99?: number;
  granularity?: string;
  truncated?: boolean;
  incompleteSamples?: number;
  legacyRollup?: boolean;
  /** 批次数 / 事件总数。 */
  sampleCount?: number;
  totalCount?: number;
  /** 质量降级徽标（qualityChips 产出）。 */
  quality?: QualityChip[];
  /** 主色。 */
  color?: string;
}>(), {
  p50: 0,
  p95: 0,
  p99: 0,
  granularity: '',
  truncated: false,
  incompleteSamples: 0,
  legacyRollup: false,
  sampleCount: 0,
  totalCount: 0,
  quality: () => [],
  color: '#0052d9',
});

// 与 MetricChart 同一约定：按容器真实像素宽度作图。
const bodyRef = ref<HTMLElement | null>(null);
const chartWidth = ref(420);
const chartHeight = 168;
const paddingLeft = 44;
const paddingRight = 10;
const paddingTop = 10;
const plotBottom = chartHeight - 18;

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  const el = bodyRef.value;
  if (!el) return;
  const update = () => {
    chartWidth.value = Math.max(260, Math.round(el.clientWidth));
  };
  update();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(el);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});

const bars = computed(() => props.bars);

// 等宽槽位：每桶一个槽，柱宽留 20% 间隙。
const slotWidth = computed(() => (chartWidth.value - paddingLeft - paddingRight) / Math.max(bars.value.length, 1));
const barWidth = computed(() => Math.max(slotWidth.value * 0.8, 1));

function barX(index: number): number {
  return paddingLeft + index * slotWidth.value + slotWidth.value * 0.1;
}

function barY(height: number): number {
  const ratio = Math.min(Math.max(height, 0), 100) / 100;
  return plotBottom - ratio * (plotBottom - paddingTop);
}

// 纵轴：区间频次 4 等分刻度。
const maxDelta = computed(() => bars.value.reduce((max, bar) => Math.max(max, bar.delta), 0));
const yTicks = computed(() => {
  const count = 3;
  const step = maxDelta.value / count;
  return Array.from({ length: count + 1 }, (_, index) => {
    const value = step * (count - index);
    return {
      value,
      y: plotBottom - (value / (maxDelta.value || 1)) * (plotBottom - paddingTop),
      label: Number.isInteger(value) ? String(value) : value.toFixed(1),
    };
  });
});

// x 轴稀疏标注：最多 6 个，含首尾。
const xTicks = computed(() => {
  const total = bars.value.length;
  if (!total) return [];
  const step = Math.max(1, Math.ceil(total / 6));
  const indexes: number[] = [];
  for (let index = 0; index < total; index += step) indexes.push(index);
  if (indexes[indexes.length - 1] !== total - 1) indexes.push(total - 1);
  return indexes.map((index) => ({ index, text: bars.value[index].leText }));
});

// P95 参考线：按累计频次找到目标桶序数（与后端「累计计数达到 ceil(total*q)
// 的第一个桶上界」同口径），落在序数轴中点。
const p95Marker = computed(() => {
  if (!bars.value.length || !props.totalCount) return null;
  const target = Math.ceil(props.totalCount * 0.95);
  const index = bars.value.findIndex((bar) => bar.count >= target);
  const slot = index === -1 ? bars.value.length - 1 : index;
  return { x: paddingLeft + (slot + 0.5) * slotWidth.value };
});

const hover = ref<BucketBar | null>(null);
const hoverIndex = computed(() => (hover.value ? bars.value.indexOf(hover.value) : -1));
const hoverColor = computed(() => '#e34d59');

function onMove(event: MouseEvent) {
  const target = event.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();
  if (!rect.width || !bars.value.length) return;
  const ratio = (event.clientX - rect.left) / rect.width;
  const x = ratio * chartWidth.value;
  const index = Math.floor((x - paddingLeft) / slotWidth.value);
  if (index < 0 || index >= bars.value.length) {
    hover.value = null;
    return;
  }
  hover.value = bars.value[index];
}

const tooltipLeft = computed(() => {
  if (!hover.value) return 0;
  const index = hoverIndex.value;
  const x = paddingLeft + (index + 0.5) * slotWidth.value;
  return index > bars.value.length / 2 ? Math.max(x - 150, 4) : x + 10;
});

// 分位数 chips：复用 kernel-observability 的单位链换算；窗口无样本时显示「-」。
const stats = computed(() => {
  const fmt = (value: number): string => {
    if (!props.totalCount || !Number.isFinite(value)) return '-';
    return formatLatencyText(value, props.unit);
  };
  return {
    p50: fmt(props.p50),
    p95: fmt(props.p95),
    p99: fmt(props.p99),
  };
});

const p50Text = computed(() => stats.value.p50);
const p95Text = computed(() => stats.value.p95);
const p99Text = computed(() => stats.value.p99);

// 长尾告警阈值（与整机的 70/90 分级对齐，按毫秒量级粗判）：
// count 类不分级；时间类 P95 ≥ 10ms 橙、P99 ≥ 100ms 红。
const toMillis = (value: number): number => {
  if (props.unit === 'nanoseconds') return value / 1e6;
  if (props.unit === 'microseconds') return value / 1e3;
  return Number.NaN;
};
const p95Hot = computed(() => Number.isFinite(toMillis(props.p95)) && toMillis(props.p95) >= 10);
const p99Hot = computed(() => Number.isFinite(toMillis(props.p99)) && toMillis(props.p99) >= 10);
const p99Critical = computed(() => Number.isFinite(toMillis(props.p99)) && toMillis(props.p99) >= 100);

const unitText = computed(() => {
  if (props.unit === 'count') return '次';
  if (props.unit === 'nanoseconds') return 'ns（已换算）';
  if (props.unit === 'microseconds') return 'μs（已换算）';
  return props.unit;
});

const rollup = computed(() => ({ '1m': '1 分钟', '5m': '5 分钟', '1h': '1 小时' })[props.granularity]);
const coverage = computed(() => {
  if (props.incompleteSamples > 0) {
    const scope = props.sampleCount
      ? '分位数仅代表其余完整批次，请核对采集窗口。' : '暂无完整分布，无法确认延迟。';
    return `已排除 ${props.incompleteSamples} 个分桶不完整的批次。${scope}`;
  }
  if (props.truncated) return '当前分布只覆盖部分批次。请核对筛选条件，或缩短时间范围。';
  if (rollup.value && props.legacyRollup) {
    return `${rollup.value}汇总包含旧版数据。中间分桶可能缺失，分位数可能偏高。请核对原始分布。`;
  }
  if (rollup.value) return `${rollup.value}汇总包含与窗口相交的整个时间桶。核对告警时请查看同一节点和时段的原始分布。`;
  return '';
});

const sampleCountText = computed(() => {
  if (rollup.value) return `${props.totalCount} 次观测`;
  if (props.incompleteSamples && !props.sampleCount) return '无完整批次';
  if (!props.sampleCount && !props.totalCount) return '窗口内暂无批次';
  return `${props.sampleCount} 个批次 / ${props.totalCount} 次`;
});
</script>

<style lang="less" scoped>
.hist-chart {
  padding: 10px 12px 8px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__coverage {
    margin: 8px 0;
    padding: 6px 10px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-lighter);
    border-inline-start: 3px solid var(--el-color-info);

    &.partial {
      border-color: var(--el-color-warning);
    }
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__title {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
  }

  &__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  &__name {
    font-weight: 600;
    white-space: nowrap;
  }

  &__en {
    color: var(--td-text-color-placeholder);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
    flex: 1 1 auto;
  }

  &__unit {
    padding: 0 6px;
    color: var(--td-brand-color);
    font-size: 11px;
    white-space: nowrap;
    background: #f2f3ff;
    border-radius: 3px;
    flex: 0 0 auto;
  }

  &__quality {
    display: flex;
    gap: 4px;
    flex: 0 0 auto;
  }

  &__body {
    position: relative;
  }

  svg {
    display: block;
    width: 100%;
    height: 168px;
  }

  &__grid {
    stroke: #e7ebf0;
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  &__ylabel {
    fill: var(--td-text-color-placeholder);
    font-size: 10px;
    text-anchor: end;
  }

  &__marker {
    stroke: #ed7b2f;
    stroke-width: 1;
    stroke-dasharray: 4 3;
    vector-effect: non-scaling-stroke;
  }

  &__markertext {
    fill: #ed7b2f;
    font-size: 10px;
  }

  &__empty {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: center;
    justify-content: center;
    height: 168px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
    background: var(--td-gray-color-1);
    border-radius: 4px;
  }

  &__empty-hint {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }

  &__tooltip {
    position: absolute;
    z-index: 5;
    min-width: 128px;
    padding: 6px 8px;
    font-size: 12px;
    pointer-events: none;
    background: rgb(255 255 255 / 96%);
    border: 1px solid var(--td-component-border);
    border-radius: 4px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
  }

  &__tooltip-le {
    margin-bottom: 3px;
    color: var(--td-text-color-secondary);
    font-size: 11px;
  }

  &__tooltip-row {
    display: flex;
    justify-content: space-between;
    gap: 10px;

    span {
      color: var(--td-text-color-secondary);
    }

    b {
      color: var(--td-brand-color);
    }
  }

  &__axis {
    display: flex;
    justify-content: space-between;
    padding-top: 2px;
    color: var(--td-text-color-placeholder);
    font-size: 11px;
  }

  &__stats {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    padding-top: 6px;
    margin-top: 6px;
    border-top: 1px solid var(--td-component-border);
    color: var(--td-text-color-secondary);
    font-size: 12px;

    b {
      color: var(--td-brand-color);
      font-weight: 600;

      &.warn {
        color: #ed7b2f;
      }

      &.danger {
        color: #e34d59;
      }
    }
  }

  &__count {
    margin-left: auto;
    color: var(--td-text-color-placeholder);
  }
}
</style>
