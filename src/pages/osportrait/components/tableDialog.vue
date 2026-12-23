<template>
  <t-dialog
    mode="modal"
    destroy-on-close
    top="5%"
    width="1280"
    :closeOnOverlayClick="false"
    :footer="false"
    v-model:visible="visible"
    :onClose="onCreateCancel"
  >
    <!-- 自定义 header：状态点 + 中文名 + 英文名徽标 + 单位徽标 + 描述 tooltip -->
    <template #header>
      <div class="dialog-header">
        <span class="status-dot" :class="statusLevel"></span>
        <span class="title-cn">{{ selectOne?.metric_cn || data.name }}</span>
        <span class="title-en">{{ selectOne?.metric_name || data.name }}</span>
        <t-tag v-if="selectOne?.unit" theme="primary" variant="light" size="small">单位 {{ selectOne.unit }}</t-tag>
        <t-tag v-if="selectOne?.tags?.[0]" theme="default" variant="light" size="small">{{ tagItem.name }}</t-tag>
        <t-tooltip v-if="selectOne?.metric_desc">
          <help-circle-icon size="medium" style="margin-left: 4px; color: rgba(0,0,0,0.4); cursor: help;" />
          <template #content>
            <div>英文：{{ selectOne.metric_name }}</div>
            <div>描述：{{ selectOne.metric_desc }}</div>
          </template>
        </t-tooltip>
      </div>
    </template>

    <div class="table-dialog-content">
      <div class="search-header">
        <t-form labelAlign="left" layout="inline" :data="searchData" :label-width="0" colon @submit="onSearch">
          <t-form-item name="date">
            <t-input-adornment prepend="当前周期：">
              <cust-date-picker ref="refDatePicker" v-model:value="searchData.date" :EnableTimePicker="true" />
            </t-input-adornment>
          </t-form-item>
          <t-form-item>
            <t-radio-group v-model="quickRange" variant="default-filled" size="medium" @change="onQuickRangeChange">
              <t-radio-button :value="3600">1h</t-radio-button>
              <t-radio-button :value="21600">6h</t-radio-button>
              <t-radio-button :value="86400">24h</t-radio-button>
              <t-radio-button :value="259200">3d</t-radio-button>
              <t-radio-button :value="604800">7d</t-radio-button>
            </t-radio-group>
          </t-form-item>
          <t-form-item name="interval">
            <t-input-adornment prepend="聚合粒度：">
              <t-select
                v-model="searchData.interval"
                style="width: 100px"
                :popup-props="popupProps"
              >
                <t-option v-for="item in options" :value="item.value" :disabled="!!diffInSeconds && diffInSeconds > item.maxSec" :label="item.label" :key="item.value" />
              </t-select>
            </t-input-adornment>
          </t-form-item>
          <t-form-item>
            <t-button theme="primary" type="submit">
              <template #icon><search-icon /></template>
              查询
            </t-button>
          </t-form-item>
        </t-form>
      </div>

      <div class="line-content">
        <line-chart v-if="lineOptions?.series" id="tableDialog" :visible="true" width="100%" height="420px" :options="lineOptions" />
        <div v-else class="empty">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">
            <path d="M3 3h18v18H3z" opacity=".25"/>
            <polyline points="3 17 8 12 12 14 17 9 21 11"/>
          </svg>
          <span class="text">该指标在当前周期暂无上报数据</span>
        </div>

        <div v-if="lineOptions?.series && summary" class="stat-grid">
          <div class="stat-cell">
            <span class="label">当前</span>
            <span class="val">{{ summary.curVal }}{{ unitSuffix }}</span>
            <span class="ts">&nbsp;</span>
          </div>
          <div class="stat-cell">
            <span class="label">最大</span>
            <span class="val" :class="maxLevel">{{ summary.maxVal }}{{ unitSuffix }}</span>
            <span class="ts">@{{ summary.maxTime }}{{ summary.maxLabel ? ' · ' + summary.maxLabel : '' }}</span>
          </div>
          <div class="stat-cell">
            <span class="label">最小</span>
            <span class="val">{{ summary.minVal }}{{ unitSuffix }}</span>
            <span class="ts">@{{ summary.minTime }}</span>
          </div>
          <div class="stat-cell">
            <span class="label">平均</span>
            <span class="val">{{ summary.avg }}{{ unitSuffix }}</span>
            <span class="ts">&nbsp;</span>
          </div>
        </div>
      </div>

      <div v-if="columns.length" class="table-content">
        <div class="table-title">
          <span>明细数据</span>
          <span class="hint">共 {{ tableData.length }} 行 · 按 {{ intervalText }} 聚合</span>
        </div>
        <t-table
          row-key="index"
          :maxHeight="400"
          :data="tableData"
          :columns="columns"
          :scroll="{ type: 'lazy', bufferSize: 100 }"
          bordered
          lazyLoad
        />
      </div>
    </div>
  </t-dialog>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { computed, ref, watch, onMounted } from 'vue';
import { SearchIcon, HelpCircleIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import CustDatePicker from '@/components/cust-date-picker/index.vue';
import LineChart from '@/components/charts/chart-line/index.vue';
import { portraitApi } from "@/service/index";
import { convertSeriesData } from '../utils/unit';

const props = defineProps({
  isShow: {
    type: Boolean,
    default: false
  },
  data: {
    type: Object,
    required: true
  },
  defaultOptions: {
    type: Object,
    required: true
  },
  metricData: {
    type: Array,
    required: true
  },
  ip: {
    type: String,
    default: ''
  }
});
const popupProps = { overlayInnerStyle: (trigger: any) => ({ width: `${trigger.offsetWidth}px` })};
const emit = defineEmits(['update:value', 'close']);
const visible = computed({
  get: () => props.isShow,
  set: (newVal) => emit('update:value', newVal)
});
const selectOne = computed<any>(() => props.metricData.find((item: any) => item.metric_name === props.data.name));
const searchData = ref({
  date: props.defaultOptions.date,
  interval: props.defaultOptions.interval,
});

const diffInSeconds = computed(() => {
  const { date } = searchData.value;
  if (!date?.length) return 0;
  const startTimestamp = new Date(date[0]).getTime();
  const endTimestamp = new Date(date[1]).getTime();
  return Math.abs((endTimestamp - startTimestamp) / 1000);
});
const intervalText = computed(() => {
  const m: Record<number, string> = { 60: '1min', 300: '5min', 3600: '1h' };
  return m[searchData.value.interval] || `${searchData.value.interval}s`;
});

const lineOptions = ref<any>({});
const summary = ref<any>(null);
const QUICK_PRESETS = [3600, 21600, 86400, 259200, 604800];
const quickRange = ref<number>(QUICK_PRESETS.find(p => Math.abs(p - diffInSeconds.value) <= 60) ?? -1);
const refDatePicker = ref<any>(null);

const options = ref([
  { label: '1min', value: 60, maxSec: 3600 * 24 },
  { label: '5min', value: 300, maxSec: 3600 * 24 * 3 },
  { label: '1h', value: 3600, maxSec: 3600 * 24 * 14 },
]);
const columns = ref<any[]>([]);
const tableData = ref<any[]>([]);

// tag 标签文案（与 lineChartBox.vue 保持一致）
const tagItem = computed<any>(() => {
  if (selectOne.value?.metric_name === 'cpu_load') return { name: '负载区间' };
  switch (selectOne.value?.group_name) {
  case 'CPU': return { name: '支持CPU ID维度' };
  case 'IO':  return { name: '支持设备维度' };
  case 'Net': return { name: '支持网络设备维度' };
  default:    return { name: '' };
  }
});

const unitSuffix = computed(() => selectOne.value?.unit ? ` ${selectOne.value.unit}` : '');
const unitIsPercent = computed(() => selectOne.value?.unit === '%');
const statusLevel = computed(() => {
  if (!unitIsPercent.value || !summary.value) return 'ok';
  const m = Number(summary.value.maxVal);
  if (Number.isNaN(m)) return 'ok';
  if (m >= 90) return 'danger';
  if (m >= 70) return 'warn';
  return 'ok';
});
const maxLevel = computed(() => {
  if (!unitIsPercent.value || !summary.value) return '';
  const m = Number(summary.value.maxVal);
  if (Number.isNaN(m)) return '';
  if (m >= 90) return 'danger';
  if (m >= 70) return 'warn';
  return '';
});

watch(
  () => diffInSeconds.value,
  (val) => {
    if (val > 3600 * 24 * 3) {
      searchData.value.interval = 3600;
    } else if (val > 3600 * 24 && searchData.value.interval < 300) {
      searchData.value.interval = 300;
    } else if (val > 720 && searchData.value.interval < 60) {
      searchData.value.interval = 60;
    }
  },
);
// 快捷范围 ↔ 日期选择器双向联动
watch(
  () => searchData.value.date,
  (val) => {
    if (!val || val.length !== 2) return;
    const diff = Math.abs((new Date(val[1]).getTime() - new Date(val[0]).getTime()) / 1000);
    const matched = QUICK_PRESETS.find(p => Math.abs(p - diff) <= 60);
    quickRange.value = matched ?? -1;
  },
  { deep: true }
);

const onQuickRangeChange = (val: number) => {
  quickRange.value = val;
  if (!refDatePicker.value) return;
  refDatePicker.value.handlerShortcut({ value: val, unit: 'seconds' });
  searchData.value.date = refDatePicker.value.getResult();
};

// 多线模式调色板（与 lineChartBox 保持一致）
const multiColors = [
  '#0052d9', '#00a870', '#ed7b2f', '#e34d59',
  '#834ec2', '#13c2c2', '#d4237a', '#fec600',
];

function seriesLabel(item: any, tagName: string) {
  if (!tagName || !item.tags?.[tagName]) return item.metric_name;
  return tagName === 'cpu_id' ? `CPU${item.tags[tagName]}` : item.tags[tagName];
}

function buildMaxMark(unit = '', coord?: [number, number]) {
  const explicitValue = coord ? coord[1] : null;
  return {
    symbol: 'circle',
    symbolSize: 8,
    itemStyle: {
      color: '#e34d59', borderColor: '#fff', borderWidth: 2,
      shadowColor: 'rgba(227, 77, 89, 0.45)', shadowBlur: 6,
    },
    label: {
      show: true, position: 'top', distance: 8,
      formatter: (p: any) => {
        let v: any;
        if (explicitValue !== null) v = explicitValue;
        else if (Array.isArray(p.value)) [, v] = p.value;
        else v = p.value;
        const num = Number(v);
        if (Number.isNaN(num)) return '';
        return `${num.toFixed(2)}${unit ? ` ${unit}` : ''}`;
      },
      color: '#e34d59', fontSize: 11, fontWeight: 600,
      backgroundColor: '#fff', padding: [2, 6], borderRadius: 3,
      borderColor: '#e34d59', borderWidth: 1,
    },
    data: coord ? [{ coord, value: coord[1], name: '最大值' }] : [{ type: 'max', name: '最大值' }],
    silent: true,
  };
}

const initLineOptions = (data: any[]) => {
  if (!data?.length || !data.every(d => d?.data_series?.length)) {
    lineOptions.value = null;
    summary.value = null;
    return;
  }
  const tagName = selectOne.value?.tags?.[0] || '';
  const times: number[] = data[0].time_series.map((t: any) => Number(t));
  const N = times.length;
  const multi = data.length > 1;

  // 全局 max / min / sum
  let gMax = -Infinity; let gMaxSIdx = 0; let gMaxDIdx = 0;
  let gMin = Infinity; let gMinSIdx = 0; let gMinDIdx = 0;
  let allSum = 0; let allCnt = 0;
  data.forEach((s: any, sIdx: number) => {
    s.data_series.forEach((v: any, dIdx: number) => {
      const num = Number(v);
      if (Number.isNaN(num)) return;
      if (num > gMax) { gMax = num; gMaxSIdx = sIdx; gMaxDIdx = dIdx; }
      if (num < gMin) { gMin = num; gMinSIdx = sIdx; gMinDIdx = dIdx; }
      allSum += num; allCnt += 1;
    });
  });
  // 当前值（最近时间点的全部 series 平均）
  let curVal: number | null = null;
  if (N > 0) {
    let s = 0; let c = 0;
    data.forEach((sd: any) => {
      const v = Number(sd.data_series[N - 1]);
      if (!Number.isNaN(v)) { s += v; c += 1; }
    });
    curVal = c > 0 ? s / c : null;
  }
  const fmtTime = (t: number) => dayjs(t * 1000).format('HH:mm');
  summary.value = allCnt > 0 ? {
    curVal: curVal != null ? curVal.toFixed(2) : '--',
    maxVal: gMax.toFixed(2),
    maxTime: fmtTime(Number(data[gMaxSIdx].time_series[gMaxDIdx])),
    maxLabel: multi ? seriesLabel(data[gMaxSIdx], tagName) : '',
    minVal: gMin.toFixed(2),
    minTime: fmtTime(Number(data[gMinSIdx].time_series[gMinDIdx])),
    avg: (allSum / allCnt).toFixed(2),
  } : null;

  const series = data.map((tt: any, idx: number) => ({
    name: seriesLabel(tt, tagName),
    type: 'line',
    symbol: 'none',
    smooth: true,
    sampling: 'lttb',
    lineStyle: {
      width: multi ? 1.4 : 1.8,
      color: multi ? multiColors[idx % multiColors.length] : '#0052d9',
    },
    ...(multi ? { emphasis: { focus: 'series', lineStyle: { width: 2 } } } : {
      areaStyle: {
        color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
          { offset: 0, color: 'rgba(0,82,217,0.18)' },
          { offset: 1, color: 'rgba(0,82,217,0.00)' },
        ]},
      },
      markPoint: buildMaxMark(selectOne.value?.unit),
    }),
    data: tt.data_series.map((v: any, i: number) => [Number(tt.time_series[i]) * 1000, Number(v)]),
  }));

  // 多线场景下把红色 markPoint 挂到全局最大值所在的 series
  if (multi && gMax > -Infinity) {
    const ts = Number(data[gMaxSIdx].time_series[gMaxDIdx]) * 1000;
    (series[gMaxSIdx] as any).markPoint = buildMaxMark(selectOne.value?.unit, [ts, gMax]);
  }

  lineOptions.value = {
    color: multi ? multiColors : ['#0052d9'],
    tooltip: {
      trigger: 'axis',
      order: 'valueDesc',
      formatter: (params: any[]) => {
        const time = params[0]?.axisValueLabel || '';
        let html = `<div style="font-size:12px;line-height:1.6"><div style="margin-bottom:4px;color:rgba(0,0,0,0.6)">${time}</div>`;
        params.forEach((p: any) => {
          const v = Number(p.value?.[1]);
          const isMax = !Number.isNaN(v) && summary.value && Number(summary.value.maxVal) === v;
          html += `<div style="display:flex;gap:8px;align-items:center;">${p.marker}<span style="flex:1;color:rgba(0,0,0,0.6)">${p.seriesName}</span><b style="${isMax ? 'color:#e34d59' : ''}">${Number.isNaN(v) ? '--' : v.toFixed(2)}${unitSuffix.value}${isMax ? ' (max)' : ''}</b></div>`;
        });
        html += '</div>';
        return html;
      },
    },
    grid: { top: 40, left: '2%', right: 24, height: '82%', containLabel: true },
    legend: multi ? { bottom: 0, type: 'scroll', textStyle: { fontSize: 12 } } : { show: false },
    xAxis: {
      type: 'time',
      splitLine: { show: true, showMinLine: false, showMaxLine: false },
      axisLine: { show: false, onZero: false },
      axisTick: { lineStyle: { color: '#ddd' } },
      splitNumber: 10,
      axisLabel: {
        rotate: 45,
        formatter: {
          year: '{yyyy}-{MM}',
          month: '{MM}-{dd}',
          day: '{MM}-{dd}',
          hour: '{HH}:{mm}',
          minute: '{HH}:{mm}',
          second: '{HH}:{mm}:{ss}',
        },
      },
      boundaryGap: ['2%', '2%'],
    },
    yAxis: {
      type: 'value',
      ...(unitIsPercent.value ? { min: 0, max: 100 } : { scale: true }),
      axisLine: { show: false, onZero: false },
      axisTick: { show: false },
      ...(selectOne.value?.unit ? {
        name: `单位：${selectOne.value.unit}`,
        nameLocation: 'end',
        nameTextStyle: { fontWeight: 'bolder' },
      } : {}),
    },
    series,
  };
};

const initTable = (data: any[]) => {
  if (!data?.length) { columns.value = []; tableData.value = []; return; }
  const tagName = selectOne.value?.tags?.[0] || '';
  const valueColumns = data.map((v: any) => ({
    colKey: v.tags?.[tagName] ? v.tags[tagName] : selectOne.value?.metric_name,
    title: `${v.tags?.[tagName] ? `${tagName === 'cpu_id' ? 'CPU' : ''}${v.tags[tagName]}` : selectOne.value?.metric_name}${selectOne.value?.unit ? `(${selectOne.value.unit})` : ''}`,
  }));
  columns.value = [{ colKey: 'time', title: '时间', width: 120 }, ...valueColumns];
  tableData.value = (data[0].time_series).map((v: number, index: number) => ({
    time: dayjs(v * 1000).format(dayjs(v * 1000).format('YYYY-MM-DD HH:mm:ss').indexOf('00:00:00') > -1 ? 'MM-DD' : 'HH:mm'),
    ...(data[0].tags?.[tagName]
      ? { ...Object.assign({}, ...data.map((z: any) => ({ [z.tags[tagName]]: typeof z.data_series[index] === 'number' ? Number(z.data_series[index]).toFixed(2) : z.data_series[index] }))) }
      : { [selectOne.value?.metric_name || '']: typeof data[0].data_series[index] === 'number' ? Number(data[0].data_series[index]).toFixed(2) : data[0].data_series[index] }),
  }));
};

const onSearch = async () => {
  try {
    const { ip } = props;
    const { interval, date } = searchData.value;
    const conditions = props.data.data.map((item: any) => ({
      ip,
      start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
      end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
      interval,
      metric_name: item.metric_name,
      plugin_name: 'os_monitor',
      tags: item.tags,
    }));
    const { data } = await portraitApi.fetchListMetricsData({ conditions });
    convertSeriesData(data || []);
    initLineOptions(data || []);
    initTable(data || []);
  } catch (error: any) {
    MessagePlugin.error(error.msg);
  }
};
const onCreateCancel = () => emit('close');

onMounted(() => {
  initLineOptions(props.data.data);
  initTable(props.data.data);
});
</script>

<style lang="less" scoped>
// 自定义 header
.dialog-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;

  .status-dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    &.ok    { background: #00a870; }
    &.warn  { background: #ed7b2f; }
    &.danger { background: #e34d59; }
  }
  .title-cn {
    color: rgba(0, 0, 0, 0.9);
    font-weight: 600;
  }
  .title-en {
    color: rgba(0, 0, 0, 0.4);
    font-size: 13px;
    font-weight: 400;
  }
}

.table-dialog-content {
  .search-header {
    margin-bottom: 12px;
  }
  .line-content {
    background: #fafbff;
    border-radius: 6px;
    padding: 12px 16px 0;
    position: relative;
    .empty {
      width: 100%;
      height: 420px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 8px;
      color: rgba(0, 0, 0, 0.4);
      svg { color: #c4c4c4; }
      .text { font-size: 13px; }
    }
    // 4 列统计卡片：与 lineChartBox.vue 底部 stat-grid 风格一致
    .stat-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0;
      padding: 12px 0 14px;
      margin-top: 8px;
      border-top: 1px dashed #d8d8e0;
      align-items: start;
      .stat-cell {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        padding: 0 8px;
        .label {
          color: rgba(0, 0, 0, 0.4);
          font-size: 12px;
        }
        .val {
          color: #0052d9;
          font-size: 18px;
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
          white-space: nowrap;
          line-height: 14px;
          min-height: 14px;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
    }
  }
  .table-content {
    margin-top: 16px;
    .table-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 0 8px;
      font-size: 14px;
      font-weight: 500;
      color: rgba(0, 0, 0, 0.8);
      .hint {
        color: rgba(0, 0, 0, 0.4);
        font-size: 12px;
        font-weight: 400;
      }
    }
  }
}
</style>
