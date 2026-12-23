<template>
  <card-info :showBr="false" class="box">
    <template #title>
      <div class="box-header">
        <div class="box-header-row title-row">
          <div class="box-header-content">
            <span class="status-dot" :class="statusLevel"></span>
            <span class="metric-cn">{{ selectOne.metric_cn }}</span>
            <t-tooltip v-if="selectOne.metric_desc">
              <help-circle-icon size="large" />
              <template #content>
                <div>英文：{{ selectOne.metric_name }}</div>
                <div>描述：{{ selectOne.metric_desc }}</div>
              </template>
            </t-tooltip>
            <t-tag
              v-if="selectOne.tags?.[0]"
              :theme="tagItem.theme"
              style="margin-left: 12px;cursor: pointer;"
              variant="light" @click="emit('showTag')">
              {{tagItem.name}}
            </t-tag>
            <!-- TOP6 聚合算子切换：与「负载区间」并排放在标题行，与原插件市场页面对齐。
                 avg → 后端 __top6_mean（按 mean 排序的 TOP6 多条线）
                 max → 后端 __top6_max（按 max 排序的 TOP6 多条线） -->
            <span v-if="hasTagDimension" class="top6-group">
              <span class="tools-label">TOP6</span>
              <t-radio-group :modelValue="viewMode" size="small" variant="default-filled" @change="onViewModeChange">
                <t-radio-button value="avg">avg</t-radio-button>
                <t-radio-button value="max">max</t-radio-button>
              </t-radio-group>
            </span>
          </div>
          <div class="actions">
            <t-icon v-if="hasData" class="icon" size="16px" name="refresh" @click="emit('refresh')" />
            <t-icon v-if="hasData" class="icon" size="16px" name="fullscreen-1" @click="emit('full')" />
          </div>
        </div>
      </div>
    </template>
    <t-loading :loading="loading" show-overlay>
      <div v-if="excludedOpticalCount" class="capacity-scope">
        已排除 {{ excludedOpticalCount }} 个光盘设备
      </div>
      <div class="box-content">
        <line-chart v-if="!loading && options" :id="data.name" :visible="true" width="100%" height="360px" :options="options" />
        <div v-else-if="!loading && !options" class="empty-data">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">
            <path d="M3 3h18v18H3z" opacity=".25"/>
            <polyline points="3 17 8 12 12 14 17 9 21 11"/>
            <circle cx="8" cy="12" r="1.2"/>
            <circle cx="12" cy="14" r="1.2"/>
            <circle cx="17" cy="9" r="1.2"/>
          </svg>
          <span class="text">{{ excludedOpticalCount ? '当前仅有光盘设备数据' : '该指标在当前周期暂无上报数据' }}</span>
          <span v-if="!excludedOpticalCount" class="hint">请确认采集器是否运行或调整查询周期</span>
        </div>
      </div>
      <div v-if="!loading && options && analyzeData?.maxVal !== undefined" class="box-footer">
        <div class="stat-cell">
          <span class="label">当前</span>
          <span class="val">{{ analyzeData.curVal }}{{ unitSuffix }}</span>
          <span class="ts">&nbsp;</span>
        </div>
        <div class="stat-cell">
          <span class="label">最大</span>
          <span class="val" :class="maxLevel">{{ analyzeData.maxVal }}{{ unitSuffix }}</span>
          <span class="ts">@{{ analyzeData.maxTime }}</span>
        </div>
        <div class="stat-cell">
          <span class="label">最小</span>
          <span class="val">{{ analyzeData.minVal }}{{ unitSuffix }}</span>
          <span class="ts">@{{ analyzeData.minTime }}</span>
        </div>
        <div class="stat-cell">
          <span class="label">平均</span>
          <span class="val">{{ analyzeData.avg }}{{ unitSuffix }}</span>
          <span class="ts">&nbsp;</span>
        </div>
      </div>
    </t-loading>
  </card-info>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue';
import { HelpCircleIcon } from 'tdesign-icons-vue-next';
import CardInfo from "@/components/card-info/index.vue";
import LineChart from '@/components/charts/chart-line/index.vue';
import dayjs from 'dayjs';
import { capacityAlarmSeries } from '../utils/disk-capacity';

const props = defineProps({
  data: {
    type: Object,
    required: true
  },
  topType: {
    type: String,
    default: ''
  },
  metricData: {
    type: Array,
    required: true
  }
});
const emit = defineEmits(['full', 'showTag', 'refresh', 'switchTop', 'update:topType']);
const loading = ref(false);
const options = ref<any>(null);
const analyzeData = ref<any>({});
// TOP6 聚合算子（与原插件市场页面对齐）：
//   avg → 后端 __top6_mean（按 mean 排序选 TOP6 个 tag value）
//   max → 后端 __top6_max （按 max  排序选 TOP6 个 tag value）
// 两边都返回多条 series。以前 avg 这边发了 null，让后端走 default_tag_value（cpu_load 默认 __max
// 是「单条 max period」），所以多次切换后 avg 退化为 1 条线。
const viewMode = computed<'avg' | 'max'>(() => props.topType === '__top6_max' ? 'max' : 'avg');
const onViewModeChange = (val: 'avg' | 'max') => {
  emit('switchTop', val === 'max' ? '__top6_max' : '__top6_mean');
};

// 兜底：若元数据缺失，使用 metric_name 占位，避免模板访问 undefined 导致整页空白
const selectOne: any = computed(() => {
  const found = props.metricData.find((item: any) => item.metric_name === props.data.name);
  return found || {
    metric_name: props.data.name,
    metric_cn: props.data.name,
    metric_desc: '',
    unit: '',
    group_name: '',
    group_ch_name: '',
    tags: [],
    default_tag: '',
    default_tag_value: '',
  };
});

const tagItem: any = computed(() => {
  if (selectOne.value.metric_name === 'cpu_load') return { theme: 'default', name: '负载区间' };
  switch (selectOne.value.group_name) {
  case 'CPU': return { theme: 'warning', name: '支持CPU ID维度' };
  case 'IO':  return { theme: 'success', name: '支持设备维度' };
  case 'Net': return { theme: 'primary', name: '支持网络设备维度' };
  default:    return { theme: 'default', name: '无' };
  }
});

const capacityData = computed(() => capacityAlarmSeries(props.data.name, props.data?.data || []));
const excludedOpticalCount = computed(() => (props.data?.data?.length || 0) - capacityData.value.length);
const hasData = computed(
  () => capacityData.value.length && capacityData.value.every((zz: any) => zz?.data_series?.length),
);
// 该 metric 元数据上是否声明了 tag 维度（如 cpu_load 的 period、cpu_usage 的 cpu_id）。
// 聚合视图按钮的显隐绑定到这个值，不再随实际 data 条数变化 —— 这样用户在「维度筛选」
// 弹窗里把数据筛到 1 条后，按钮组依然保留，提供"切换聚合视图"的稳定入口。
const hasTagDimension = computed(() => !!selectOne.value.tags?.[0]);
// 多线模式下超过 TOP_N 才按 max 排序裁剪
const TOP_N = 6;

// 状态点：高峰值 > 80% 红、> 60% 橙、其余绿
const unitIsPercent = computed(() => selectOne.value.unit === '%');
const statusLevel = computed(() => {
  const m = Number(analyzeData.value?.maxVal);
  if (!unitIsPercent.value || Number.isNaN(m)) return 'ok';
  if (m >= 90) return 'danger';
  if (m >= 70) return 'warn';
  return 'ok';
});
const maxLevel = computed(() => {
  if (!unitIsPercent.value) return '';
  const m = Number(analyzeData.value?.maxVal);
  if (Number.isNaN(m)) return '';
  if (m >= 90) return 'danger';
  if (m >= 70) return 'warn';
  return '';
});

const unitSuffix = computed(() => selectOne.value.unit ? ` ${selectOne.value.unit}` : '');

// 多线模式调色板：对比度优先。原本采用同色蓝调（#0052d9 → #e8edfc）虽然视觉协调，
// 但相邻的 1/5/15 min 负载、几个网卡这种场景几乎区分不出来，用户反馈"颜色太相近"。
// 这里换成 8 色对比组（蓝/绿/橙/红/紫/青/玫红/黄），每条线一目了然；超过 8 条会按
// 取模循环，但 multi 模式本身上限 TOP_N=6（见上），不会出现冲突。
const multiColors = [
  '#0052d9', // 蓝（保留原主色，单线/avg 也是它）
  '#00a870', // 绿
  '#ed7b2f', // 橙
  '#e34d59', // 红
  '#834ec2', // 紫
  '#13c2c2', // 青
  '#d4237a', // 玫红
  '#fec600', // 黄
];

// 由 series 名称生成可读 label
function seriesLabel(item: any, tagName: string) {
  if (!tagName || !item.tags?.[tagName]) return item.metric_name;
  return tagName === 'cpu_id' ? `CPU${item.tags[tagName]}` : item.tags[tagName];
}

// 最大值标记：红色圆点 + 数值徽标。
//   - 单条线场景：不传 coord，echarts 用 { type: 'max' } 自动找该 series 的最大值
//   - 多条线场景：传入显式 coord = [time_ms, value]，挂到全局最大值所在的 series 上
// 用闭包捕获 explicitValue 避免 formatter 在不同 markPoint 模式下取 p.value 不一致
// （type:'max' 时 p.value 是数字；coord 模式下 echarts 某些版本会给 [x, y] 数组，
//  老版本可能给 undefined —— 截图里出现 NaN 就是这个原因）。
function buildMaxMark(unit = '', coord?: [number, number]) {
  const explicitValue = coord ? coord[1] : null;
  return {
    symbol: 'circle',
    symbolSize: 8,
    itemStyle: {
      color: '#e34d59',
      borderColor: '#fff',
      borderWidth: 2,
      shadowColor: 'rgba(227, 77, 89, 0.45)',
      shadowBlur: 6,
    },
    label: {
      show: true,
      position: 'top',
      distance: 8,
      formatter: (p: any) => {
        let v: any;
        if (explicitValue !== null) {
          v = explicitValue;
        } else if (Array.isArray(p.value)) {
          [, v] = p.value;
        } else {
          v = p.value;
        }
        const num = Number(v);
        if (Number.isNaN(num)) return '';
        return `${num.toFixed(2)}${unit ? ` ${unit}` : ''}`;
      },
      color: '#e34d59',
      fontSize: 11,
      fontWeight: 600,
      backgroundColor: '#fff',
      padding: [2, 6],
      borderRadius: 3,
      borderColor: '#e34d59',
      borderWidth: 1,
    },
    // value 字段同时显式给出，部分 echarts 版本 formatter 会用它
    data: coord
      ? [{ coord, value: coord[1], name: '最大值' }]
      : [{ type: 'max', name: '最大值' }],
    silent: true,
  };
}

// 计算当前 / 最大 / 最小 / 平均 + 时间戳
function summarize(times: number[], values: number[]) {
  if (!values.length) return null;
  let maxVal = -Infinity; let minVal = Infinity; let sum = 0;
  let maxIdx = 0; let minIdx = 0;
  values.forEach((v, i) => {
    if (v > maxVal) { maxVal = v; maxIdx = i; }
    if (v < minVal) { minVal = v; minIdx = i; }
    sum += v;
  });
  const fmt = (t: number) => dayjs(t * 1000).format('HH:mm');
  return {
    curVal: values[values.length - 1].toFixed(2),
    maxVal: maxVal.toFixed(2),
    maxTime: fmt(times[maxIdx]),
    minVal: minVal.toFixed(2),
    minTime: fmt(times[minIdx]),
    avg: (sum / values.length).toFixed(2),
  };
}

// 多维度曲线按时间点取平均，缺失样本不计入分母。
function averageAt(data: Array<{ data_series: unknown[] }>, index: number): number {
  let sum = 0;
  let count = 0;
  data.forEach((series) => {
    const value = series.data_series[index];
    if (value == null) return;
    sum += Number(value);
    count += 1;
  });
  return count ? sum / count : 0;
}

/** 生成原有指标图表配置，容量数据使用已排除光盘设备的序列。 */
function initLineOptions() {
  if (!hasData.value) {
    options.value = null;
    analyzeData.value = {};
    return;
  }
  loading.value = true;
  const data = capacityData.value as any[];
  const tagName = selectOne.value.tags?.[0] || '';
  const times: number[] = data[0].time_series.map((t: any) => Number(t));
  const N = times.length;

  // 渲染策略简化：始终按 series 数量画多条线（与"负载区间"维度筛选结果一致）。
  //   - 多条 series（用户在维度筛选弹窗里选了多个 / 后端 TOP6 返回多条）：多线展示
  //   - 单条 series（默认状态或只选了 1 个维度）：单线 + 面积 + 最大值标注
  const multi = data.length > 1;

  // 多线 + 维度数 > TOP_N 时按整段时间最大值倒序裁剪，避免 13 网卡这种场景把图表染花
  let renderData = data;
  if (multi && data.length > TOP_N) {
    renderData = [...data]
      .map((s: any) => ({ s, mx: Math.max(...s.data_series.map((v: any) => Number(v) || 0)) }))
      .sort((a, b) => b.mx - a.mx)
      .slice(0, TOP_N)
      .map(x => x.s);
  }

  const series: any[] = renderData.map((tt: any, idx: number) => ({
    name: seriesLabel(tt, tagName),
    type: 'line', symbol: 'none', smooth: true,
    sampling: 'lttb',
    lineStyle: {
      width: multi ? 1.4 : 1.6,
      color: multi ? multiColors[idx % multiColors.length] : '#0052d9',
    },
    ...(multi ? { emphasis: { focus: 'series', lineStyle: { width: 2 } } } : {
      areaStyle: {
        color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
          { offset: 0, color: 'rgba(0,82,217,0.18)' },
          { offset: 1, color: 'rgba(0,82,217,0.00)' },
        ]},
      },
      markPoint: buildMaxMark(selectOne.value.unit),
    }),
    data: tt.data_series.map((v: any, i: number) => [Number(tt.time_series[i]) * 1000, Number(v)]),
  }));

  // 多线场景下，把最大值红点挂到「全局最大值所在的 series」上，
  // 而不是每条 series 都挂一个 —— 否则画面会出现 N 个红点，丧失"峰值在哪"的提示意义。
  if (multi) {
    let gMax = -Infinity;
    let gSIdx = 0;
    let gDIdx = 0;
    renderData.forEach((s: any, sIdx: number) => {
      s.data_series.forEach((v: any, dIdx: number) => {
        const num = Number(v);
        if (!Number.isNaN(num) && num > gMax) {
          gMax = num; gSIdx = sIdx; gDIdx = dIdx;
        }
      });
    });
    if (gMax > -Infinity) {
      const ts = Number(renderData[gSIdx].time_series[gDIdx]) * 1000;
      series[gSIdx].markPoint = buildMaxMark(selectOne.value.unit, [ts, gMax]);
    }
  }

  // summary：多条时用"所有维度平均"视角，单条时用这条 series 本身；
  // 与卡片底部 4 个统计（当前/最大/最小/平均）的语义保持一致。
  let summary: any;
  if (multi) {
    const aggValues = Array.from({ length: N }, (_, index) => averageAt(data, index));
    summary = summarize(times, aggValues);
  } else {
    const allValues: number[] = [];
    const allTimes: number[] = [];
    data.forEach((tt: any) => {
      tt.data_series.forEach((v: any, i: number) => {
        allValues.push(Number(v));
        allTimes.push(Number(tt.time_series[i]));
      });
    });
    summary = summarize(allTimes, allValues);
  }

  options.value = {
    color: multi ? multiColors : ['#0052d9'],
    tooltip: {
      trigger: 'axis',
      order: 'valueDesc',
      valueFormatter: (v: any) => (typeof v === 'number' ? v.toFixed(2) : v),
    },
    grid: { top: 40, left: '2%', right: 10, height: '78%', containLabel: true },
    legend: multi ? {
      bottom: 0,
      type: 'scroll',
      textStyle: { fontSize: 12 },
    } : { show: false },
    xAxis: {
      type: 'time',
      min: props.data.startTime,
      max: props.data.endTime,
      splitLine: { show: true, showMinLine: false, showMaxLine: false },
      axisLine: { show: false, onZero: false },
      axisTick: { lineStyle: { color: '#ddd' } },
      splitNumber: 6,
      axisLabel: {
        rotate: 45,
        formatter: {
          year: '{yyyy}-{MM}',
          month: '{MM}-{dd}',
          day: '{MM}-{dd}',
          hour: '{HH}:{mm}',
          minute: '{HH}:{mm}',
          second: '{HH}:{mm}:{ss}',
        }
      },
      boundaryGap: ['4%', '2%'],
    },
    yAxis: {
      type: 'value',
      ...(unitIsPercent.value ? { min: 0, max: 100 } : { scale: true }),
      axisLine: { show: false, onZero: false },
      axisTick: { show: false },
      axisLabel: { formatter: (v: number) => parseFloat(v.toFixed(2)) },
      ...(selectOne.value.unit ? {
        name: `单位：${selectOne.value.unit}`,
        nameLocation: 'end',
        nameTextStyle: { fontWeight: 'bolder' },
      } : {}),
    },
    series,
  };

  analyzeData.value = summary || {};
  loading.value = false;
}

// 数据变化时重渲染。viewMode 现在不参与前端聚合（仅作为 emit 给父组件的触发器），
// 所以这里只 watch props.data.data 引用变化即可。
watch(
  () => props.data.data,
  () => {
    initLineOptions();
  },
  { deep: true }
);

onMounted(() => {
  initLineOptions();
});
</script>

<style lang="less" scoped>
.capacity-scope {
  margin-bottom: 8px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.box {
  padding: 16px 0 !important;
  transition: box-shadow .2s;
  &:hover {
    box-shadow: 4px 4px 14px 2px rgba(0, 82, 217, 0.10);
  }
  &:deep(.card-info-title) {
    position: relative;
    padding: 0 16px;
  }
  &:deep(.card-info-title::before) {
    width: 0;
  }
  &-header {
    width: 100%;
    position: relative;
    padding: 0 52px 0 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    // TOP6 按钮和「负载区间」标签都已并入标题行；header 现在是单行结构。
    // 给一个稳定的最小高度让 box-content 在不同 metric 间起点对齐。
    min-height: 36px;

    &::before {
      position: absolute;
      top: 0;
      left: 0;
      content: "";
      display: block;
      height: 22px;
      width: 4px;
      border-radius: 3px;
      background: #0052d9;
    }
    .box-header-row {
      width: 100%;
      display: flex;
      align-items: center;
    }
    .title-row {
      justify-content: flex-start;
    }
    // TOP6 按钮组：与「负载区间」标签并排放在标题行内
    .top6-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-left: 12px;
      flex-shrink: 0;
      .tools-label {
        font-size: 12px;
        font-weight: 600;
        color: #e34d59;
        letter-spacing: 0.5px;
      }
    }
    .actions {
      position: absolute;
      top: 0;
      right: 0;
      display: flex;
      align-items: center;
      flex-shrink: 0;
      z-index: 2;
    }
    .icon {
      cursor: pointer;
      margin-right: 8px;
      &:last-child { margin-right: 0; }
    }
    &-content {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      min-width: 0;
      row-gap: 6px;
      .metric-cn {
        margin-right: 8px;
        font-weight: 600;
        color: rgba(0, 0, 0, 0.9);
        white-space: nowrap;
      }
    }
  }
  &-content {
    .empty-data {
      width: 100%;
      height: 320px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      color: rgba(0, 0, 0, 0.4);
      gap: 6px;
      svg { color: #c4c4c4; }
      .text { font-size: 13px; }
      .hint { font-size: 12px; color: rgba(0, 0, 0, 0.3); }
    }
  }
  &-footer {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0;
    padding: 10px 16px 0 16px;
    margin-top: 8px;
    border-top: 1px dashed #e7e7e7;
    align-items: start;
    .stat-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      .label {
        color: rgba(0, 0, 0, 0.4);
        font-size: 12px;
      }
      // 数值行单独占一行 + 时间戳单独占一行：避免窄列时
      // "77.46 % @14:42" 这种长内容拆成两行造成换行错位。
      .val {
        color: #0052d9;
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        &.warn { color: #ed7b2f; }
        &.danger { color: #e34d59; }
      }
      .ts {
        color: rgba(0, 0, 0, 0.4);
        font-size: 11px;
        font-weight: 400;
        white-space: nowrap;
        line-height: 14px;
        min-height: 14px;
      }
    }
  }
}

.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
  flex-shrink: 0;
  &.ok    { background: #00a870; }
  &.warn  { background: #ed7b2f; }
  &.danger { background: #e34d59; }
}
</style>
