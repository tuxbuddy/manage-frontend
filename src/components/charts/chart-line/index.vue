<template>
  <div :id="id" :style="{ width: width, height: height }" class="chart-container"></div>
</template>

<script setup>
import { getSettingStore } from '@/store/modules/setting';
import debounce from 'lodash/debounce';
import { onMounted, onBeforeUnmount, watch, shallowRef, computed } from 'vue';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  TitleComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

defineOptions({ name: 'LineChart' });

// 注册必要组件
echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  TitleComponent,
  CanvasRenderer,
]);

const props = defineProps({
  id: {
    type: String,
    default: () => `chart-${Math.random().toString(36).substr(2, 9)}`, // 生成唯一ID
  },
  width: {
    type: String,
    default: '100%',
  },
  height: {
    type: String,
    default: '400px',
  },
  options: {
    type: Object,
    default: () => ({}),
  },
});

const emit = defineEmits(['dataZoomChange', 'chart-mounted', 'chart-click']); // 暴露挂载事件和点击事件

// 图表实例和容器引用
const chartInstance = shallowRef(null);
const containerRef = computed(() => document.getElementById(props.id));
const setting = computed(() => getSettingStore());

// 更新图表配置
const updateChart = () => {
  if (!chartInstance.value) return;
  chartInstance.value.setOption(
    {
      ...props.options,
    },
    true,
  ); // 使用 true 清空旧配置
};

const handlerDataZoom = ({ start, end }) => {
  emit('dataZoomChange', { chart: chartInstance, start, end });
};

// 点击事件处理函数
const handlerClick = (params) => {
  emit('chart-click', {
    chart: chartInstance.value,
    params,
    data: params.data,
    dataIndex: params.dataIndex,
    seriesIndex: params.seriesIndex,
    seriesName: params.seriesName,
    name: params.name,
    value: params.value,
  });
};

// 初始化图表
const initChart = () => {
  if (!containerRef.value) return;

  chartInstance.value = echarts.init(containerRef.value);
  // 绑定 dataZoom 事件（含防抖）
  chartInstance.value.on('dataZoom', debounce(handlerDataZoom, 750));
  // 绑定点击事件
  chartInstance.value.on('click', handlerClick);
  updateChart();
  emit('chart-mounted', chartInstance.value); // 抛出实例供父组件使用
};

// 自适应窗口大小
const resizeHandler = () => chartInstance.value?.resize();

// 生命周期处理
onMounted(() => {
  initChart();
  window.addEventListener('resize', resizeHandler);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', resizeHandler);
  chartInstance.value?.off('dataZoom'); // 清除事件监听
  chartInstance.value?.off('click'); // 清除点击事件监听
  chartInstance.value?.dispose();
});

// 深度监听配置变化
watch(
  () => props.options,
  () => updateChart(),
  { deep: true },
);
watch(
  () => setting.value.isSidebarCompact,
  () => setTimeout(() => resizeHandler(), 200),
);
</script>
