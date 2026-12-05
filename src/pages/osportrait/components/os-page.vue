<template>
  <div class="list-common-table">
    <t-loading :loading="dataLoading">
      <template v-if="hasData">
        <t-tabs v-model="metricGroups" size="large" theme="normal" class="tab-scroll" @change="tabChange">
          <t-tab-panel v-for="tab in metricGroupsOptions" :value="tab" :label="tab" :key="tab" />
        </t-tabs>
        <div class="search-content mt20">
          <div class="search-form">
            <t-form class="search-left" layout="inline" labelAlign="left" ref="form" :label-width="0">
              <t-form-item name="metricLabels">
                <t-input-adornment prepend="指标名称：">
                  <t-select
                    clearable
                    multiple
                    filterable
                    :minCollapsedNum="2"
                    v-model="searchData.metricLabels"
                    :loading="trendLoading"
                    @change="onSearch"
                    style="width: 360px;">
                    <t-option v-for="item in metricLabelsOptions" :value="item" :label="item" :key="item" />
                  </t-select>
                </t-input-adornment>
              </t-form-item>
              <t-form-item name="dataGranularity">
                <t-input-adornment prepend="数据粒度：">
                  <t-select
                    v-model="searchData.dataGranularity"
                    style="width: 100px"
                    :popup-props="popupProps"
                  >
                    <t-option v-for="item in options" :value="item.value" :disabled="!!diffInSeconds && diffInSeconds > item.maxSec" :label="item.label" :key="item.value" />
                  </t-select>
                </t-input-adornment>
              </t-form-item>
              <t-form-item name="dateParams">
                <t-input-adornment prepend="时间：">
                  <t-date-range-picker
                  allow-input
                  v-model:value="dateParams"
                  format="YYYY-MM-DD"
                  :disable-date="{
                    before: dayjs().subtract(7, 'day').format('YYYY-MM-DD'),
                    after: dayjs().format('YYYY-MM-DD')
                  }"
                  style="width: 260px;"
                />
                </t-input-adornment>
              </t-form-item>
              <t-form-item>
                <t-button theme="primary" type="submit" @click="onSearch">
                  <template #icon><search-icon /></template>
                  查询
                </t-button>
                <t-button  variant="outline" @click="onReset">
                  清空
                </t-button>
                <span class="link" @click="jumpLink">指标详情</span>
              </t-form-item>
            </t-form>
          </div>
        </div>
        <t-loading v-if="trendLoading" size="large" :loading="trendLoading" showOverlay>
          <div class="empty" style="height: 400px;line-height: 400px;text-align:center"></div>
        </t-loading>
        <template v-else>
          <div v-if="metricsTrendData && metricsTrendData.length > 0" class="content-list mt20">
            <div class="content-chart">
              <t-row :gutter="{ xs: 8, sm: 16, md: 24, lg: 32, xl: 32, xxl: 40 }">
                <t-col :span="4" v-for="(trend, index) in metricsTrendData" :key="index">
                  <card-info :key="trend.label" class="mt20" :showBr="false">
                    <template v-slot:title>
                      <div style="display: flex;justify-content: space-between;">
                        <div>
                          <span>{{ trend.label }}</span>
                          <t-tooltip v-if="trend.desc" :content="trend.desc" theme="light">
                            <help-circle-icon size="large" style="margin-left: 4px;" />
                          </t-tooltip>
                        </div>
                        <t-icon style="cursor: pointer;" size="large" name="fullscreen-1" @click="clickHandler(trend)" />
                      </div>
                    </template>
                    <line-chart-box :id="`${trend.id}_${index}`" :visible="true" width="100%" height="360px" :curTab="metricGroups" :data="trend" />
                  </card-info>
                </t-col>
              </t-row>
            </div>
          </div>
          <div v-else class="content-list mt20">
            <div class="empty" style="height: 400px;line-height: 400px;text-align:center">暂无数据~</div>
          </div>
        </template>
        <t-pagination
          v-if="pagination.total > 9"
          class="mt20"
          v-model="pagination.current"
          :page-size="pagination.pageSize"
          :pageSizeOptions="[9]"
          :total="pagination.total"
          @change="onPaginationChange"
        />
      </template>
      <div v-else class="result-container">
        <div class="result-bg-img">
          <component :is="dynamicComponent"></component>
          <div class="result-tip">
            更多详细内核指标需要开启后使用，请点击&nbsp;&nbsp;
            <t-button theme="primary" size="small" @click="handleGoCmd">开启</t-button><br />
            更多问题可联系：danielwjli、wujiwu
          </div>
        </div>
      </div>
    </t-loading>
    <table-dialog
      v-if="tableDialogVisible"
      :visible="tableDialogVisible"
      :tableData="tableDialogData"
      @close="tableClose"
    />
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import CardInfo from "@/components/card-info/index.vue";
import { SearchIcon, HelpCircleIcon } from 'tdesign-icons-vue-next';
import { projectsApi, portraitApi } from "@/service/index";
import ResultTipsIcon from '@/assets/assets-tips.svg';
import TableDialog from './table-dialog.vue';
import lineChartBox from './line-chart-box.vue';

const popupProps = { overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` })};
const options = [
  { label: '1min', value: 60, maxSec: 3600 * 24 * 3 },
  { label: '5min', value: 300, maxSec: 3600 * 24 * 5 },
  { label: '1h', value: 3600, maxSec: 3600 * 24 * 7 },
];
const route = useRoute();
const router = useRouter();
const metricGroups = ref(null);
const health_score = ref(null);
const trendLoading = ref(false);
const dataLoading = ref(false);
const hasData = ref(true); // 是否有数据
const metricGroupsOptions = ref([]);
const metricLabelsOptions = ref([]);
const metricsTrendData = ref([]);
const metricsData = ref([]); // 存储所有的metricsData
const dateParams = ref([]);
const searchData = ref({
  dataGranularity: 60,
  metricLabels: [],
});
const pagination = ref({
  pageSize: 9,
  total: 0,
  current: 1,
});
const noMore = ref(false); // 没有更多数据
const tableDialogVisible = ref(false);
const tableDialogData = ref(null);
const scoreStyle = computed(() => {
  if(health_score.value >= 0 && health_score.value < 60) return "color: #FC1D1B";
  if(health_score.value > 60 && health_score.value < 90) return "color: #E37319";
  return "color: #12BB4E";
});
const diffInSeconds = computed(() => {
  const startTimestamp = new Date(dateParams.value[0]).getTime();
  const endTimestamp = new Date(dateParams.value[1]).getTime();
  return Math.abs((endTimestamp - startTimestamp) / 1000);
});
const dynamicComponent = computed(() => ResultTipsIcon);

watch(
  () => diffInSeconds.value,
  (val) => {
    if (val > 3600 * 24 * 5) {
      searchData.value.dataGranularity = 3600;
    } else if (val > 3600 * 24 * 3 && searchData.value.dataGranularity < 300) {
      searchData.value.dataGranularity = 300;
    }
  },
);
const onSearch = () => {
  pagination.value.current = 1;
  pagination.value.total = 0;
  metricsData.value = [];
  metricsTrendData.value = [];
  fetchTrendData();
};
const onReset = () => {
  searchData.value = {
    dataGranularity: 300,
    metricLabels: [],
  }
  tabChange(metricGroups.value);
};
const tabChange = async(val) => {
  searchData.value.metricLabels = [];
  await fetchMetricLabels(metricGroups.value, '基础指标');
  onSearch();
};
// 获取指标组
const fetchMetricGroups = async() => {
  try {
    const { group_names = [] } = await portraitApi.getMetricGroupsList({});
    metricGroupsOptions.value = group_names;
    metricGroups.value = metricGroupsOptions.value[0] || '';
  } catch (error) {
    metricGroupsOptions.value = [];
    metricGroups.value = '';
    MessagePlugin.error(error.msg ?? error);
  }
};
// 获取指标标签
const fetchMetricLabels = async(group_name = '', file_name = '') => {
  try {
    metricLabelsOptions.value = [];
    const { labels = [], page_response } = await portraitApi.getMetricLabelsList({
      ip: route.query.ip,
      ...(group_name ? { group_name } : {}),
      ...(file_name ? { file_name } : {}),
    });
    metricLabelsOptions.value = labels.map(l => l.label_name);
  } catch (error) {
    metricLabelsOptions.value = [];
    MessagePlugin.error(error.msg ?? error);
  }
};
// 获取趋势图数据
const fetchTrendData = async() => {
  trendLoading.value = true;
  const { dataGranularity, metricLabels } = searchData.value;
  const { current, pageSize } = pagination.value;
  const params = {
    page_request: {
      page_size: pageSize,
      page_number: current,
    },
    ip: route.query.ip,
    start_time: dayjs(dateParams.value[0]).unix(),
    end_time: dayjs(dateParams.value[1]).unix(),
    ...(dataGranularity ? { time_interval: dataGranularity } : {}),
    ...(metricGroups.value ? { metric_group: metricGroups.value } : {}),
    metric_file: '基础指标',
    ...(metricLabels && metricLabels.length > 0 ? { metric_names: metricLabels } : {}),
  }
  try {
    const { metric_groups = [], page_response } = await portraitApi.getDescribePortrait({ ...params });
      pagination.value.total = Number(page_response.count) || 0;
      const new_metric_groups = metricsData.value.concat(metric_groups);
      metricsData.value = new_metric_groups;
      initLineOptions(metric_groups || []);
      trendLoading.value = false;
  } catch (error) {
    trendLoading.value = false;
    // MessagePlugin.error(error.msg ?? error);
  }
};
// 初始化数据
const initLineOptions = (items) => {
  if (items && items.length > 0) {
    const newMetricsTrendData = items.map(item => {
      return {
        label: item.label_ch_name ? `${item.label_ch_name}(${item.label || ''})` : item.label || '',
        id: item.label || '',
        desc: item.description,
        unit: item.unit || '',
        metrics: item.metrics,
      }
    })
    metricsTrendData.value = (metricsTrendData.value || []).concat(...newMetricsTrendData);
  }
};
const clickHandler = (trend) => {
  tableDialogData.value = trend;
  tableDialogVisible.value = true;
}
const tableClose = () => {
  tableDialogVisible.value = false;
  setTimeout(() => {
    tableDialogData.value = null;
  }, 300);
};
const hasOSData = async() => {
  try {
    dataLoading.value = true;
    const { project_id, ip } = route.query;
    const params = { project_id, ip };
    const { plugins = [] } = await projectsApi.getInstancePluginInfo(params);
    hasData.value = plugins.filter(v => v.plugin_name === 'rue_collector').length > 0;
    dataLoading.value = false;
  } catch (error) {
    hasData.value = false;
    MessagePlugin.error(error.msg);
    dataLoading.value = false;
  }
};
const handleGoCmd = () => router.push(`/ipDetail?ip=${route.query.ip}${route.query.project_id ? `&project_id=${route.query.project_id}` : ''}&tab=5&id=32`);
const onPaginationChange = (val) => {
  pagination.value.current = val.current;
  metricsTrendData.value = [];
  fetchTrendData();
};

onMounted(async() => {
  await hasOSData();
  nextTick(async() => {
    if (hasData.value) {
      dateParams.value = [dayjs().startOf('day'), dayjs().endOf('day')];
      await fetchMetricGroups();
      fetchMetricLabels(metricGroups.value, '基础指标');
      nextTick(() => {
        fetchTrendData();
      });
    }
  });
});
</script>

<style lang="less" scoped>
@import '@/style/variables.less';
.list-common-table {
  background-color: var(--td-bg-color-container);
  padding: 0 32px;
  border-radius: var(--td-radius-default);
  .search-content {
    display: flex;
    align-items: center;
    .search-form{
      flex: 1;
      display: flex;
      flex-direction: column;
      .link {
        margin-left: 16px;
        color:#0052d9;
        cursor: pointer;
      }
    }
    .search-right {
      width: 300px;

      .score-circle {
        margin: 10px auto;
        border: 4px solid #C8C8C8;
        border-radius: 50%;
        width: 100px;
        height: 100px;
        text-align: center;
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: center;

        .title {
          color: #909399;
          font-size: 12px;
          flex: 1;
          margin: 10px 0;
        }

        .score {
          font-size: 36px;
          flex: 2;
        }
        .empty {
          padding-top: 36px;
          font-size: 24px;
          color: #FC1D1B;
        }
      }
    }
  }
  .content-list {
    width: 100%;
    height: calc(100vh - 300px);
    overflow: hidden;
    overflow-y: auto;
  }
}
.t-button+.t-button {
  margin-left: var(--td-comp-margin-s);
}
.result {
  &-container {
    min-height: 400px;
    height: 75vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  &-bg-img {
    width: 400px;
    color: var(--td-brand-color);
  }
  &-tip {
    margin: 8px 0 32px;
    text-align: center;
    font: var(--td-font-body-medium);
    color: var(--td-text-color-secondary);
  }
}
</style>
