<template>
  <div>
    <line-chart
      id="machineContainer"
      :visible="true"
      :options="lineChartOptions"
      width="100%"
      height="340px"
      style="margin: auto;"
    />
  </div>
</template>

<script>
import dayjs from 'dayjs';
import LineChart from '@/components/charts/chart-line/index.vue';
import {pluginApi} from '@/service/index';

export default {
  name: 'ColumnSpan',
  components: { LineChart },
  props: ['row', 'rowKey', 'title','day','charVisible'],
  data() {
    return {
      visible: false,
      xAxisData: [],
      seriesData: [],
      lineChartOptions: null
    };
  },
  computed: {
    project_id() {
      return this.$route.query.project_id;
    }
  },
  watch: {
    charVisible: {
      handler(val) {
        if (val) {
          this.fetchData();
        } else {
          this.xAxisData = [];
          this.seriesData = [];
          this.lineChartOptions = null;
        }
      }
    }
  },
  mounted() {
    if (this.charVisible) {
      this.fetchData();
    } else {
      this.xAxisData = [];
      this.seriesData = [];
      this.lineChartOptions = null;
    }
  },
  methods: {
    async fetchData() {
      this.lineChartOptions = null;
      this.xAxisData = [];
      this.seriesData = [];
      const { plugin_name } = this.row;
      try {
        const params = {
          date: this.day,
          plugin_name,
          project_id: this.project_id,
        };
        const { trend_info } = await pluginApi.fetchPluginVersionCountTrend({...params});
        if (trend_info && trend_info.length) {
          this.xAxisData = trend_info.map(v => dayjs(v.date).format("YYYY-MM-DD"));
          this.seriesData = trend_info.map(v => v.total_machine);
          this.initLineChartOptions();
        }
      } catch (error) {
        console.log(error);
        this.$message.error(error.msg);
      }
    },
    // 初始化chart配置项
    initLineChartOptions() {
      this.lineChartOptions = {
        grid: {
          top: '5%',
          right: '70px',
          left: '50px',
          bottom: '50px',
        },
        legend: {
          left: 'center',
          bottom: '0',
          orient: 'horizontal', // legend 横向布局。
          textStyle: {
            fontSize: 12,
          },
          data: [this.title],
        },
        xAxis: {
          type: 'category',
          data: this.xAxisData,
          boundaryGap: false,
          axisTick: {
            show: false
          },
          axisLine: {
            onZero: true,
          },
          axisLabel: {
            show: true,
          }
        },
        yAxis: { type: 'value' },
        tooltip: { trigger: 'axis' },
        series: [
          {
            showSymbol: true,
            symbol: "circle",
            symbolSize: 6,
            name: this.title,
            stack: '总量',
            data: this.seriesData,
            type: 'line',
          },
        ],
      };
    },
  }
};
</script>

<style lang="less" scoped>
.column-span {
  color: var(--td-brand-color);
  text-decoration: none;
  cursor: pointer;
  &:hover {
    color: var(--td-brand-color-hover);
  }
}
.chart-title {
  margin: 10px 0;
  text-align: center;
}
</style>