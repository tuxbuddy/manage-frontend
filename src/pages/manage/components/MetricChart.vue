<template>
  <!-- 自绘 SVG 趋势图：纵轴刻度 + 单位 + 图例 + 时间轴 + 悬停读数。
       不引入 echarts（新控制台无该依赖），与 Monitoring.vue 保持同一渲染方式。 -->
  <div class="monitor-chart">
    <div class="monitor-chart__head">
      <div class="monitor-chart__title">
        <span class="monitor-chart__dot" :style="{ background: color }" />
        <span class="monitor-chart__name">{{ title }}</span>
        <code class="monitor-chart__en">{{ metric }}</code>
        <span v-if="unit" class="monitor-chart__unit">单位：{{ unit }}</span>
      </div>
      <div class="monitor-chart__legend">
        <span v-for="item in legendItems" :key="item.label" class="monitor-chart__legend-item">
          <i :style="{ background: item.color }" />{{ item.label }}
        </span>
      </div>
    </div>

    <div ref="bodyRef" class="monitor-chart__body" @mousemove="onMove" @mouseleave="hover = null">
      <svg
        class="monitor-chart__svg"
        :viewBox="`0 0 ${chartWidth} ${chartHeight}`"
        preserveAspectRatio="none"
      >
        <!-- 纵轴网格线与刻度 -->
        <g v-for="tick in yTicks" :key="`y-${tick.value}`">
          <line
            :x1="paddingLeft"
            :x2="chartWidth - paddingRight"
            :y1="tick.y"
            :y2="tick.y"
            class="monitor-chart__grid"
          />
          <text :x="paddingLeft - 6" :y="tick.y + 3" class="monitor-chart__ylabel">{{ tick.label }}</text>
        </g>

        <!-- 悬停竖线 -->
        <line
          v-if="hover"
          :x1="hover.x"
          :x2="hover.x"
          :y1="paddingTop"
          :y2="chartHeight - paddingBottom"
          class="monitor-chart__cursor"
        />

        <!-- 折线 -->
        <polyline
          v-for="item in lines"
          :key="item.label"
          :points="item.points"
          fill="none"
          :stroke="item.color"
          :stroke-width="item.active ? 2 : 1.2"
          :opacity="item.active ? 1 : 0.45"
          stroke-linejoin="round"
          stroke-linecap="round"
        />

        <!-- 悬停点 -->
        <circle
          v-for="item in hoverDots"
          :key="`dot-${item.label}`"
          :cx="item.x"
          :cy="item.y"
          r="3.5"
          :fill="item.color"
          stroke="#fff"
          stroke-width="1.5"
        />
      </svg>

      <!-- 悬停读数 -->
      <div
        v-if="hover"
        class="monitor-chart__tooltip"
        :style="{ left: `${tooltipLeft}px`, top: '4px' }"
      >
        <div class="monitor-chart__tooltip-time">{{ hover.time }}</div>
        <div v-for="item in hoverRows" :key="item.label" class="monitor-chart__tooltip-row">
          <i :style="{ background: item.color }" />
          <span class="monitor-chart__tooltip-label">{{ item.label }}</span>
          <b>{{ item.text }}</b>
        </div>
      </div>
    </div>

    <!-- 时间轴 -->
    <div class="monitor-chart__axis">
      <span v-for="tick in xTicks" :key="`x-${tick.ts}`">{{ tick.label }}</span>
    </div>

    <!-- 额外提示（如采样点不足） -->
    <div v-if="$slots.extra" class="monitor-chart__extra">
      <slot name="extra" />
    </div>

    <!-- 统计脚注 -->
    <div v-if="showStats" class="monitor-chart__stats">
      <span>当前 <b :class="levelClass">{{ currentText }}</b></span>
      <span>最大 <b>{{ maxText }}</b></span>
      <span>最小 <b>{{ minText }}</b></span>
      <span>平均 <b>{{ avgText }}</b></span>
      <span class="monitor-chart__count">{{ stats.count }} 个采样点</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { formatTime } from '@/manage/format';
import { CHART_COLORS } from '@/manage/terms';
import type { SeriesPoint } from '@/pages/manage/utils/metric-format';

export interface ChartSeries {
  /** 来源标识。 */
  key: string;
  /** 来源展示名（图例文字）。 */
  label: string;
  /** 数据点。 */
  points: SeriesPoint[];
  /** 是否为主曲线（主曲线高亮，其余淡显）。 */
  active?: boolean;
}

const props = withDefaults(defineProps<{
  /** 指标中文名。 */
  title: string;
  /** 指标英文名（角标）。 */
  metric: string;
  /** 单位（展示在标题旁）。 */
  unit?: string;
  /** 参与绘制的序列。 */
  series: ChartSeries[];
  /** 主序列（用于统计脚注与悬停高亮）。 */
  primaryKey?: string;
  /** 数值格式化函数。 */
  format: (value: number) => string;
  /** 统计脚注。 */
  stats?: { current: number; max: number; min: number; avg: number; count: number };
  /** 是否展示统计脚注。 */
  showStats?: boolean;
  /** 主色。 */
  color?: string;
  /** 纵轴是否按百分比固定 0~100。 */
  percentAxis?: boolean;
}>(), {
  unit: '',
  primaryKey: '',
  showStats: true,
  color: '#0052d9',
  percentAxis: false,
});

// 图表按容器的真实像素宽度作图（viewBox 与 CSS 像素 1:1）。
// 之前固定 900 宽 + preserveAspectRatio="none"，横向会被压缩，
// 纵轴刻度文字被压扁到几乎认不出。
const bodyRef = ref<HTMLElement | null>(null);
const chartWidth = ref(900);
const chartHeight = 190;
const paddingRight = 12;
const paddingTop = 10;
const paddingBottom = 10;

// 左侧留白按最宽的纵轴刻度动态计算，保证长数值不会被裁掉。
const paddingLeft = computed(() => {
  const labels = yTickValues.value.map((value) => props.format(value));
  const maxLen = labels.reduce((max, label) => Math.max(max, label.length), 3);
  return Math.min(96, Math.max(36, Math.ceil(maxLen * 6.4) + 10));
});

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  const el = bodyRef.value;
  if (!el) return;
  const update = () => {
    chartWidth.value = Math.max(280, Math.round(el.clientWidth));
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

const hover = ref<{ x: number; time: string; rows: Array<{ label: string; color: string; text: string }> } | null>(null);

const primary = computed(() => {
  if (props.primaryKey) {
    const found = props.series.find((item) => item.key === props.primaryKey);
    if (found) return found;
  }
  // 没有指定主序列时，取点数最多的那条。
  return props.series.reduce<ChartSeries | null>((best, item) => {
    if (!best || item.points.length > best.points.length) return item;
    return best;
  }, null);
});

const legendItems = computed(() => props.series.map((item, index) => ({
  label: item.label,
  color: item.active || index === 0 ? props.color : CHART_COLORS[index % CHART_COLORS.length],
})));

const allPoints = computed(() => props.series.flatMap((item) => item.points));

const bounds = computed(() => {
  const values = allPoints.value.map((point) => point.value).filter((value) => Number.isFinite(value));
  if (!values.length) return { min: 0, max: 1 };
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (props.percentAxis) {
    // 百分比指标以 0 为基线，但上限跟随数据自适应：
    // 固定 0~100 会把「CPU 只有 6%」的曲线压成一条直线，看不出任何趋势。
    const ceiling = Math.max(max * 1.15, 1);
    return { min: 0, max: Math.min(100, Math.ceil(ceiling)) };
  }
  const span = max - min;
  if (span <= 0) {
    // 单值序列：留出上下留白，避免线贴边。
    const pad = Math.abs(max) > 0 ? Math.abs(max) * 0.1 : 1;
    return { min: max - pad, max: max + pad };
  }
  return { min: min - span * 0.08, max: max + span * 0.12 };
});

const plotWidth = computed(() => chartWidth.value - paddingLeft.value - paddingRight);
const plotHeight = chartHeight - paddingTop - paddingBottom;

function xOf(ts: number): number {
  const points = allPoints.value;
  if (!points.length) return paddingLeft.value;
  let minTs = Infinity;
  let maxTs = -Infinity;
  points.forEach((point) => {
    if (point.ts < minTs) minTs = point.ts;
    if (point.ts > maxTs) maxTs = point.ts;
  });
  if (maxTs <= minTs) return paddingLeft.value + plotWidth.value / 2;
  return paddingLeft.value + ((ts - minTs) / (maxTs - minTs)) * plotWidth.value;
}

function yOf(value: number): number {
  const { min, max } = bounds.value;
  const span = max - min || 1;
  return chartHeight - paddingBottom - ((value - min) / span) * plotHeight;
}

const lines = computed(() => props.series.map((item, index) => ({
  label: item.label,
  active: item.active === true || index === 0,
  color: item.active || index === 0 ? props.color : CHART_COLORS[index % CHART_COLORS.length],
  points: item.points
    .map((point) => `${xOf(point.ts).toFixed(1)},${yOf(point.value).toFixed(1)}`)
    .join(' '),
})));

// 纵轴刻度取值（不含位置与文案），左侧留白需要先知道最宽标签有多长。
const yTickValues = computed(() => {
  const { min, max } = bounds.value;
  const count = 4;
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, index) => min + step * index);
});

const yTicks = computed(() => yTickValues.value.map((value) => ({
  value,
  y: yOf(value),
  label: props.format(value),
})));

const xTicks = computed(() => {
  const points = allPoints.value;
  if (!points.length) return [];
  let minTs = Infinity;
  let maxTs = -Infinity;
  points.forEach((point) => {
    if (point.ts < minTs) minTs = point.ts;
    if (point.ts > maxTs) maxTs = point.ts;
  });
  const span = maxTs - minTs;
  const count = span > 0 ? 4 : 1;
  return Array.from({ length: count + 1 }, (_, index) => {
    const ts = minTs + (span * index) / count;
    return { ts, label: formatTime(ts, 'm').slice(5) };
  });
});

const stats = computed(() => props.stats || {
  current: NaN, max: NaN, min: NaN, avg: NaN, count: 0,
});

const currentText = computed(() => (Number.isFinite(stats.value.current) ? props.format(stats.value.current) : '-'));
const maxText = computed(() => (Number.isFinite(stats.value.max) ? props.format(stats.value.max) : '-'));
const minText = computed(() => (Number.isFinite(stats.value.min) ? props.format(stats.value.min) : '-'));
const avgText = computed(() => (Number.isFinite(stats.value.avg) ? props.format(stats.value.avg) : '-'));

// 百分比指标的峰值分级（对齐原版：>=90 红、>=70 橙）。
const levelClass = computed(() => {
  if (!props.percentAxis) return '';
  const max = stats.value.max;
  if (!Number.isFinite(max)) return '';
  if (max >= 90) return 'danger';
  if (max >= 70) return 'warn';
  return '';
});

const hoverDots = computed(() => {
  if (!hover.value) return [];
  return props.series
    .map((item, index) => {
      const point = nearestPoint(item.points, hover.value!.x);
      if (!point) return null;
      return {
        label: item.label,
        color: item.active || index === 0 ? props.color : CHART_COLORS[index % CHART_COLORS.length],
        x: xOf(point.ts),
        y: yOf(point.value),
      };
    })
    .filter(Boolean) as Array<{ label: string; color: string; x: number; y: number }>;
});

const hoverRows = computed(() => (hover.value ? hover.value.rows : []));

const tooltipLeft = computed(() => {
  if (!hover.value) return 0;
  // 贴近右边界时把气泡翻到左侧，避免溢出卡片。
  const ratio = (hover.value.x - paddingLeft.value) / plotWidth.value;
  return ratio > 0.6 ? Math.max(hover.value.x - 190, 4) : hover.value.x + 12;
});

function nearestPoint(points: SeriesPoint[], targetX: number): SeriesPoint | null {
  if (!points.length) return null;
  let best: SeriesPoint | null = null;
  let bestDist = Infinity;
  points.forEach((point) => {
    const dist = Math.abs(xOf(point.ts) - targetX);
    if (dist < bestDist) {
      bestDist = dist;
      best = point;
    }
  });
  return best;
}

function onMove(event: MouseEvent) {
  const target = event.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();
  if (!rect.width) return;
  // SVG 内部是 viewBox 坐标，外部是像素坐标，换算后再定位。
  const ratio = (event.clientX - rect.left) / rect.width;
  const x = ratio * chartWidth.value;
  const rows: Array<{ label: string; color: string; text: string }> = [];
  let time = '';
  props.series.forEach((item, index) => {
    const point = nearestPoint(item.points, x);
    if (!point) return;
    if (!time) time = formatTime(point.ts, 'm');
    rows.push({
      label: item.label,
      color: item.active || index === 0 ? props.color : CHART_COLORS[index % CHART_COLORS.length],
      text: props.format(point.value),
    });
  });
  if (!rows.length) {
    hover.value = null;
    return;
  }
  hover.value = { x, time, rows };
}
</script>

<style lang="less" scoped>
.monitor-chart {
  padding: 10px 12px 8px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__head {
    display: flex;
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
    /* 标题区占剩余宽度并裁切溢出：带「单位：%」时内容比无单位的图更宽，
       没有 overflow:hidden 会直接画到右侧图例上，出现文字互相重叠。 */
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
    overflow: hidden;
    text-overflow: ellipsis;
    /* 中文名优先完整显示，空间不足时先牺牲下面的英文标识 */
    flex: 0 0 auto;
    max-width: 100%;
  }

  &__en {
    color: var(--td-text-color-placeholder);
    font-size: 11px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    /* 可收缩：卡片窄时优先截断这里，保留中文标题与单位 */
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

  &__legend {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    justify-content: flex-end;
    color: var(--td-text-color-secondary);
    font-size: 11px;
    /* 图例不被标题区挤压，宽不下时靠 flex-wrap 换行 */
    flex: 0 0 auto;
  }

  &__legend-item {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    white-space: nowrap;

    i {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  }

  &__body {
    position: relative;
  }

  &__svg {
    display: block;
    width: 100%;
    height: 190px;
  }

  &__grid {
    stroke: #e7ebf0;
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }

  &__cursor {
    stroke: #b8c4d6;
    stroke-width: 1;
    stroke-dasharray: 3 3;
    vector-effect: non-scaling-stroke;
  }

  &__ylabel {
    fill: var(--td-text-color-placeholder);
    font-size: 10px;
    text-anchor: end;
  }

  &__tooltip {
    position: absolute;
    z-index: 5;
    min-width: 132px;
    padding: 6px 8px;
    font-size: 12px;
    pointer-events: none;
    background: rgb(255 255 255 / 96%);
    border: 1px solid var(--td-component-border);
    border-radius: 4px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
  }

  &__tooltip-time {
    margin-bottom: 3px;
    color: var(--td-text-color-secondary);
    font-size: 11px;
  }

  &__tooltip-row {
    display: flex;
    gap: 5px;
    align-items: center;

    i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }

    b {
      margin-left: auto;
      color: var(--td-brand-color);
    }
  }

  &__tooltip-label {
    color: var(--td-text-color-secondary);
  }

  &__axis {
    display: flex;
    justify-content: space-between;
    padding-top: 2px;
    color: var(--td-text-color-placeholder);
    font-size: 11px;
  }

  &__extra {
    color: #ed7b2f;
    font-size: 12px;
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
