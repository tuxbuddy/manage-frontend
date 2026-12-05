<template>
  <t-loading :loading="loading" showOverlay>
    <div class="line-chart-box">
      <line-chart v-if="options" :id="data.id" :visible="true" width="100%" height="360px" :options="options" />
    </div>
  </t-loading>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { echartColorsList } from '@/utils/color';
import LineChart from '@/components/charts/chart-line/index.vue';

const CPU_LIST = ['user', 'user_usage', 'nice', 'nice_usage', 'system', 'system_usage', 'idle', 'idle_usage', 'iowait', 'iowait_usage', 'irq', 'irq_usage', 'softirq', 'softirq_usage', 'steal', 'steal_usage', 'guest', 'guest_usage', 'guest_nice', 'guest_nice_usage', 'bt_usage', 'hi', 'timer', 'net_tx', 'net_rx', 'block', 'irq_poll', 'tasklet', 'sched', 'hrtimer', 'rcu'];
const props = defineProps({
  data: {
    type: Object,
    default: () => []
  },
  curTab: {
    type: String,
    default: ''
  }
});
const loading = ref(false);
const options = ref(null);
const initLineOptions = (item) => {
  let metricItems = [];
  if (props.curTab === 'CPU') {
    const map = {};
    CPU_LIST.forEach((item, index) => map[item] = index);
    metricItems = item.metrics.sort((a, b) => {
      const indexA = map[a['tags']];
      const indexB = map[b['tags']];
      if (indexA === undefined && indexB === undefined) return 0;
      if (indexA === undefined) return 1;
      if (indexB === undefined) return -1;
      return indexA - indexB;
    });
  } else {
    metricItems = item.metrics.sort((a, b) => a['tags'].localeCompare(b['tags']));
  }
  const legendData = metricItems.map(t => t.tags) || [];
  const xAxisData = metricItems && metricItems.length ? metricItems[0].timestampList.map(x => Number(x) * 1000) : [];
  const seriesData = [];
  if (metricItems && metricItems.length) {
    metricItems.forEach(mItem => {
      seriesData.push({
        name: mItem.tags,
        type: 'line',
        symbol: "none",
        data: mItem.valueList.map((v, index) => [xAxisData[index], parseFloat(v.toFixed(2))])
      })
    })
  }
  const newOptions = {
    color: echartColorsList,
    tooltip: {
      trigger: 'axis',
      padding: 10,
      confine: true,
      formatter: (params) => {
        const sort_params = params.sort((a, b) => b.value - a.value);
        let tooltipHtml = '<div style="">'; // 设置 tooltip 宽度为 200px
        tooltipHtml += `<p>${ params[0].axisValueLabel }</p>`
        params.forEach(param => {
          tooltipHtml += `<div style="width: 100%;display: flex;flex-direction: row;align-items: flex-start;"><p>${ param.marker }</p><p style="flex: 1;white-space: normal;margin-right: 32px;">${ param.seriesName }</p><p><b>${Number(param.value[1]).toFixed(2)}</b></p></div>`;
        })
        tooltipHtml += '</div>';
        return tooltipHtml;
      },
    },
    grid: {
      top: 40,
      left: '2%',
      right: 10,
      height: '88%',
      containLabel: true
    },
    ...(legendData.length > 1 ? {
      legend: {
        bottom: 0,
        type: 'scroll',
        data: legendData,
      },
    } : {}),
    xAxis: {
      type: 'time',
      splitLine: {
        show: true,
        showMinLine: false,
        showMaxLine: false,
      },
      axisLine: {
        show: false,
        onZero: false,
      },
      axisTick: {
        lineStyle: {
          color: "#ddd"
        }
      },
      minInterval: 1000,
      splitNumber: 6,
      axisLabel: {
        rotate: 45,
        formatter: {
          day: '{MM}-{dd}',
          hour: '{HH}',
          minute: '{HH}:{mm}',
        }
      },
      boundaryGap: ['4%', '2%']
    },
    yAxis: {
      type: 'value',
      ...(item.unit === '%' ? {
        max: 100,
        min: 0
      } : { scale: true }),
      ...(item.unit ? {
        name: `单位:${item.unit}`,
        nameLocation: 'end',
        nameTextStyle: {
          fontWeight: "bolder"
        }
      } : {})
    },
    dataZoom: [{
      type: 'slider',
      show: false,
      xAxisIndex: [0],
      start: 0,
      end: 100
    }],
    series: [...seriesData]
  }
  if(seriesData && seriesData.length > 0) {
    options.value = newOptions;
  } else {
    options.value = null;
  }
  loading.value = false;
}

onMounted(() => {
  loading.value = true;
  nextTick(async() => {
    await initLineOptions(props.data);
    setTimeout(() => {
      loading.value = false;
    }, 500);
  });
});
</script>
<style lang="less" scoped>
.line-chart-box {
  width: 100%;
  height: 360px;
}
</style>