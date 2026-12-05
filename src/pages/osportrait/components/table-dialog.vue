<template>
  <t-dialog
    :header="title"
    mode="modal"
    destroy-on-close
    width="90vw"
    placement="center"
    :footer="false"
    :visible="visible"
    @close="$emit('close')"
  >
    <t-loading size="large" :loading="loading" showOverlay>
      <div class="table-dialog-content">
        <line-chart v-if="tem_options" id="template-container" :visible="visible" width="100%" height="400px" :options="tem_options" />
        <span v-if="tableData.unit">{{`单位:${tableData.unit}`}}</span>
        <div v-if="columns.length" class="table-container">
          <t-table
            row-key="index"
            :maxHeight="600"
            :data="data"
            :columns="columns"
            :scroll="{ type: 'lazy', bufferSize: 100 }"
            bordered
            lazyLoad
          />
        </div>
      </div>
    </t-loading>
  </t-dialog>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import { echartColorsList } from '@/utils/color';
import LineChart from '@/components/charts/chart-line/index.vue';

const props = defineProps({
  tableData: {
    type: Object,
    default: () => null
  },
  visible: {
    type: Boolean,
    default: false
  }
});
const emit = defineEmits(['close']);
const title = ref('');
const tem_options = ref(null);
const data = ref([]);
const columns = ref([]);
const loading = ref(false);

const initLineOptions = (item) => {
  const metricItems = item.metrics.sort((a, b) => a['tags'].localeCompare(b['tags']));
  let new_columns = (metricItems || []).map(v => ({
    colKey: v.tags || (item.label.indexOf('(') > -1 ? item.label.split('(')[1].replace(')', '') : item.label),
    title: v.tags || (item.label.indexOf('(') > -1 ? item.label.split('(')[1].replace(')', '') : item.label),
    width: 240,
    ellipsis: true
  }));
  columns.value = [{ colKey: 'index', title: '行号', width: 90 }, { colKey: 'time', title: '时间', width: 160 }, ...new_columns];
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
  const options = {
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
          tooltipHtml += `<div style="width: 100%;display: flex;flex-direction: row;align-items: flex-start;"><p>${ param.marker }</p><p style="flex: 1;white-space: normal;margin-right: 32px;">${ param.seriesName }</p><p><b>${param.value[1]}</b></p></div>`;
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
        top: 0,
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
      show: true,
      xAxisIndex: [0],
      start: 0,
      end: 100
    }],
    series: [...seriesData]
  }
  if(seriesData && seriesData.length > 0) {
    tem_options.value = options;
  } else {
    tem_options.value = null;
  }
};
const initTable = (tableData) => {
  const { metrics, label } = props.tableData;
  const metricItems = JSON.parse(JSON.stringify(metrics)).sort((a, b) => a['tags'].localeCompare(b['tags']));
  const xAxisData = metricItems && metricItems.length ? metricItems[0].timestampList.map(x => dayjs.unix(x).format('M-D HH:mm:ss')) : [];
  const seriesData = [];
  if (metricItems && metricItems.length) {
    metricItems.forEach(mItem => {
      seriesData.push({
        name: mItem.tags || (label.indexOf('(') > -1 ? label.split('(')[1].replace(')', '') : label),
        data: mItem.valueList.map(v => parseFloat(v.toFixed(2)))
      })
    })
  }
  (xAxisData || []).forEach((t, index) => {
    const item = {};
    item.time = t;
    if (metricItems.length > 1) {
      metricItems.forEach(z => {
        const idx = seriesData.findIndex(q => q.name === (z.tags || label));
        if (idx > -1) {
          item[(z.tags || label)] = seriesData[idx]?.data[index];
        }
      })
    } else {
      item[(seriesData[0].name)] = seriesData[0].data[index];
    }
    item.index = index + 1;
    data.value.push(item);
  });
}

onMounted(() => {
  loading.value = true;
  nextTick(async() => {
    title.value = props.tableData?.label || '';
    await initLineOptions(props.tableData);
    await initTable(props.tableData, true);
    setTimeout(() => {
      loading.value = false;
    }, 300);
  });
});
</script>

<style lang="less" scoped>
.table-dialog-content {
  position: relative;
  width: 100%;
  min-height: 400px;
  overflow-x: hidden;
}
</style>
