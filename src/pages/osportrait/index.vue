<template>
  <div class="monitor-container">
    <div class="search-header fixed" ref="searchHeaderRef">
      <t-form labelAlign="left" layout="inline" :data="searchData" :label-width="0" colon @submit="() => onSearch()">
        <t-form-item v-if="pathType === 'osportrait'" name="ip">
          <t-input-adornment prepend="IP：">
            <t-select-input v-model:value="searchData.ip" :popup-visible="popupVisible"
              :popup-props="{ overlayInnerStyle: { padding: '6px', overflowY: 'auto', maxHeight: '360px' } }"
              style="width: 200px" placeholder="请输入IP" clearable allow-input @popup-visible-change="onPopupVisibleChange"
              @clear="onClear" @focus="fetchIPList('')" @input-change="onInputChange">
              <template #panel>
                <ul v-if="inputOptions.length" class="tdesign-demo__select-input-ul-single">
                  <li v-for="item in inputOptions" class="ip-item" :class="{ 'ip-active': searchData.ip === item }"
                    :key="item" @click="() => onOptionClick(item)">
                    {{ item }}
                  </li>
                </ul>
                <div v-else class="empty" style="color:rgba(0, 0, 0, 0.26)">暂无数据</div>
              </template>
            </t-select-input>
            <t-input v-model="searchData.ip" style="width: 200px" clearable placeholder="请输入IP" @clear="onClear" />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="date">
          <t-input-adornment prepend="当前周期：">
            <cust-date-picker ref="refDatePicker" v-model:value="searchData.date" :defaultTypeValue="3600" :EnableTimePicker="true" :disableDate="{
              before: dayjs().subtract(14, 'day').format(),
              after: dayjs().format()
            }" />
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
        <t-form-item name="metricLabels">
          <t-input-adornment prepend="指标：">
            <metric-select v-model:value="searchData.metricLabels" :originData="metricData" :collectLabels="collectLabels"
              @collect="handlerCollect($event)" />
          </t-input-adornment>
        </t-form-item>
        <t-form-item name="interval">
          <t-input-adornment prepend="聚合粒度：">
            <t-select v-model="searchData.interval" style="width: 100px" :popupProps="popupProps" @change="handleIntervalChange">
              <t-option v-for="item in options" :value="item.value" :label="item.label" :key="item.value" />
            </t-select>
          </t-input-adornment>
        </t-form-item>
        <t-form-item>
          <t-button theme="primary" type="submit">
            <template #icon><search-icon /></template>
            查询
          </t-button>
        </t-form-item>
        <div class="auto-refresh">
          <span class="lbl">自动刷新</span>
          <t-switch v-model="autoRefresh" size="small" />
          <span class="hint">{{ autoRefreshSec }}s</span>
        </div>
      </t-form>
    </div>
    <div v-if="pathType === 'osportrait' && !isIP" class="monitor-container-content" :style="{ height: calcHeight }">
      <div class="empty">选择查询条件，点击“查询”</div>
    </div>
    <div v-else class="monitor-container-content" ref="contentRef" :style="{ height: calcHeight }" @scroll="onContentScroll">
      <t-loading :loading="loading" show-overlay>
        <!-- 概要行 -->
        <div v-if="hasResult" class="summary-line">
          <span class="item">主机：<span class="ip-tag">{{ ipForSummary || '--' }}</span></span>
          <span class="item">查询：<b>{{ rangeText }}</b><span v-if="intervalText"> · {{ intervalText }} 聚合</span></span>
          <span class="item">指标：<b>{{ currentMetricLabels.length }}</b> / {{ metricData.length }} 项</span>
          <span class="spacer"></span>
          <span class="last-refresh">最近一次刷新 {{ lastRefreshText }}</span>
        </div>

        <!-- KPI 概览条 -->
        <div v-if="hasResult && kpiList.length" class="kpi-strip">
          <div class="kpi" :class="{ clickable: !!kpi.targetMetric }" v-for="kpi in kpiList" :key="kpi.key"
               role="button" tabindex="0"
               @click="scrollToMetric(kpi.targetMetric)"
               @keydown.enter="scrollToMetric(kpi.targetMetric)">
            <div class="kpi-icon" :class="kpi.kind" v-html="kpi.iconSvg"></div>
            <div class="kpi-meta">
              <div class="kpi-label">
                {{ kpi.label }}
                <t-tag v-if="kpi.badge" :theme="kpi.theme" variant="light" size="small">{{ kpi.badge }}</t-tag>
              </div>
              <div class="kpi-value">{{ kpi.value }}<span class="unit">{{ kpi.unit }}</span></div>
            </div>
            <div class="kpi-spark" :ref="(el) => setSparkRef(kpi.key, el as HTMLElement | null)"></div>
          </div>
        </div>

        <!-- 主内容区 + 右侧分组锚点导航 -->
        <div v-if="hasResult" class="main-with-sidenav">
          <div class="main-col">
            <div v-if="!metricsListData.length" class="empty-main">
              <span>请在上方「指标」中勾选要展示的图表</span>
            </div>
            <template v-else v-for="group in groupedMetricsList" :key="group.name">
              <div v-if="group.items.length" :id="`g-${group.name}`" class="group-section">
                <div class="group-title">
                  <span class="dot" :style="{ background: group.color }"></span>
                  <h3>{{ group.cnName }}</h3>
                  <span class="count">{{ group.items.length }} / {{ group.totalCount }} 已展示</span>
                </div>
                <div class="list">
                  <div class="box-wrap" v-for="(item, index) in group.items" :id="`m-${item.name}`" :key="`metrics_${group.name}_${index}`">
                    <line-chart-box class="box" :data="item" :top-type="item.topType"
                      :metricData="metricData" @switchTop="handlerSwitchTop(item, $event)"
                      @show-tag="handlerShowTag(item)" @full="handlerFull(item)" @refresh="handlerRefresh(item)" />
                  </div>
                </div>
              </div>
            </template>
          </div>

          <aside v-if="navGroups.length" class="side-nav">
            <div class="side-nav-title">指标分组</div>
            <a v-for="g in navGroups" :key="g.name"
               :class="{ active: activeGroup === g.name }"
               :style="{ '--dot': g.color } as any"
               @click="scrollToGroup(g.name)">
              <span class="dot"></span>
              <span class="name">{{ g.cnName }}</span>
              <span class="count">{{ g.totalCount }}</span>
            </a>
            <div class="side-nav-foot">
              共 {{ metricData.length }} 项<br>展示 {{ currentMetricLabels.length }} 项
            </div>
          </aside>
        </div>
        <div class="mt20"></div>
      </t-loading>
    </div>
    <table-dialog v-if="showTableModal" :isShow="showTableModal" :defaultOptions="defaultOptions" :data="selectOne"
      :metricData="metricData" :ip="searchData?.ip || queryIp || ''" @close="showTableModal = false" />
    <tags-dialog v-if="showTagsModal" :isShow="showTagsModal" :data="selectName" :metricData="metricData"
      :ip="searchData?.ip || queryIp || ''" @confirm="handlerChangeTags" @close="showTagsModal = false" />
  </div>
</template>

<script setup lang="ts">
import { resolveErrorMessage } from '@/manage/notify';
import dayjs from 'dayjs';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import * as echarts from 'echarts/core';
import { LineChart as EchartsLineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import CustDatePicker from '@/components/cust-date-picker/index.vue';
import metricSelect from './components/metric-select.vue';
import lineChartBox from './components/lineChartBox.vue';
import tableDialog from './components/tableDialog.vue';
import tagsDialog from './components/tagsDialog.vue';
import { capacityAlarmSeries } from './utils/disk-capacity';
import { projectsApi, portraitApi } from "@/service/index";
import ResultTipsIcon from '@/assets/assets-tips.svg';
import { validateIP } from "@/utils/func";
import { convertSeriesData, formatValueWithUnit } from './utils/unit';

// Sparkline 用最小依赖；echarts/core 注册一次即可（chart-line 也注册了，幂等）
echarts.use([EchartsLineChart, GridComponent, TooltipComponent, CanvasRenderer]);

const orderList = ['cpu_load', 'cpu_usage', 'user_usage', 'nice_usage', 'system_usage', 'iowait_usage', 'irq_usage', 'softirq_usage', 'steal_usage', 'guest_usage', 'guest_nice_usage', 'disk_usage', 'disk_util', 'arq_sector', 'await_time', 'svctm_time', 'read_completed', 'write_completed', 'sector_written', 'sector_read', 'mem_used', 'mem_used_app', 'rx_bytes', 'tx_bytes', 'rx_packets', 'tx_packets', 'rx_dropped', 'tx_dropped', 'tgw_rx_bytes', 'tgw_rx_packets', 'tgw_tx_bytes', 'tgw_tx_packets'];

const route = useRoute();
const router = useRouter();
// 时间选择器
const refDatePicker = ref(null);
const searchHeaderRef = ref(null);
const popupVisible = ref(false);
const showTableModal = ref(false);
const showTagsModal = ref(false);
const selectOne = ref(null);
const selectName = ref(null);
const defaultOptions = ref(null);
const popupProps = { overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` }) };
const searchData = ref({
  ip: '',
  date: [],
  metricLabels: [],
  interval: 60,
});
// 快捷时间范围（秒）。默认最近 1 小时，与 cust-date-picker 的 defaultTypeValue 对齐。
const quickRange = ref(3600);
const loading = ref(false);
const isIP = ref(false);
const inputOptions = ref([]);

// KPI 概览始终查询的固定 4 个指标，与用户选的「主图区指标」解耦。
// 这样无论指标多选 / 取消，KPI 卡片都恒定显示 CPU / 内存 / 磁盘 / 入流量。
const KPI_METRICS = ['cpu_usage', 'mem_used', 'disk_usage', 'rx_bytes'] as const;
const kpiData = ref<any[]>([]);
const options = ref([
  { label: '1min', value: 60, maxSec: 3600 * 24 },
  { label: '5min', value: 300, maxSec: 3600 * 24 * 3 },
  { label: '1h', value: 3600, maxSec: 3600 * 24 * 14 },
]);
const metricData = ref([]);
const metricsListData = ref([]);
const currentMetricLabels = ref([]);
const collectLabels = ref([]);
const dynamicComponent = computed(() => ResultTipsIcon);
const pathType = computed(() => {
  const { path } = route;
  if (path === '/osportrait/overview' || path.indexOf('/performance/monitor') > -1) return 'osportrait';
  return 'ipDetail';
});
const queryIp = computed(() => (route.query.ip as string) || '');
const calcHeight = computed(() => (
  pathType.value === 'osportrait' ? 'calc(100vh - 120px)' : 'calc(100vh - 200px)'
));

// 分组定义：与 metric_description.group_name 对齐
const groupDefs = [
  { name: 'CPU', cnName: 'CPU',     color: '#ed7b2f' },
  { name: 'Mem', cnName: '内存',    color: '#834ec2' },
  { name: 'IO',  cnName: '磁盘 IO', color: '#00a870' },
  { name: 'Net', cnName: '网络',    color: '#0052d9' },
];
const groupedMetricsList = computed(() => {
  const metaMap = Object.fromEntries(metricData.value.map((m: any) => [m.metric_name, m]));
  return groupDefs.map(g => ({
    ...g,
    items: metricsListData.value.filter((it: any) => (metaMap[it.name]?.group_name || '') === g.name),
    totalCount: metricData.value.filter((m: any) => m.group_name === g.name).length,
  }));
});

// 锚点导航：仅显示总数 > 0 的分组（即便当前未展示也保留）
const navGroups = computed(() => groupedMetricsList.value.filter(g => g.totalCount > 0));

// =================== 概要行 / 自动刷新 / 锚点 / KPI ===================
const contentRef = ref<HTMLElement | null>(null);
const activeGroup = ref<string>('CPU');
const lastRefreshTime = ref<Date | null>(null);
const lastRefreshText = computed(() =>
  lastRefreshTime.value ? dayjs(lastRefreshTime.value).format('HH:mm:ss') : '--'
);

const ipForSummary = computed(() =>
  pathType.value === 'osportrait' ? searchData.value.ip : (route.query.ip as string)
);
// 主图区或 KPI 任意一边有数据，就算"已出查询结果"——这样取消所有指标时
// KPI 概览条仍然展示。
const hasResult = computed(() => metricsListData.value.length > 0 || kpiData.value.length > 0);

// 数值 → 「最近 X 小时/天」文本
const PRESET_LABEL: Record<number, string> = {
  3600: '最近 1 小时',
  21600: '最近 6 小时',
  86400: '最近 24 小时',
  259200: '最近 3 天',
  604800: '最近 7 天',
};
const rangeText = computed(() => {
  if (PRESET_LABEL[quickRange.value]) return PRESET_LABEL[quickRange.value];
  const d = searchData.value.date;
  if (d && d.length === 2) {
    return `${dayjs(d[0]).format('MM-DD HH:mm')} ~ ${dayjs(d[1]).format('MM-DD HH:mm')}`;
  }
  return '--';
});
const intervalText = computed(() => {
  const m: Record<number, string> = { 60: '1min', 300: '5min', 3600: '1h' };
  return m[searchData.value.interval] || '';
});

// 自动刷新（30s）
const autoRefresh = ref(false);
const autoRefreshSec = 30;
let autoRefreshTimer: any = null;
const startAutoRefresh = () => {
  stopAutoRefresh();
  autoRefreshTimer = setInterval(() => {
    if (loading.value) return;
    if (pathType.value === 'osportrait' && !isIP.value) return;
    onSearch(true);
  }, autoRefreshSec * 1000);
};
const stopAutoRefresh = () => {
  if (autoRefreshTimer) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
};
watch(autoRefresh, (val) => { val ? startAutoRefresh() : stopAutoRefresh(); });

// 快捷范围 ↔ 日期选择器双向联动：当用户通过日期弹窗修改范围时，
// 自动同步右侧 1h/6h/24h/3d/7d 的高亮（容差 60s）；非预设区间则全部置灰。
const QUICK_PRESETS = [3600, 21600, 86400, 259200, 604800];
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

// 锚点滚动
// 注意：搜索栏 (.search-header.fixed) 是 position:absolute 浮在
// .monitor-container-content 顶部的，会覆盖滚动容器的 padding-top 区域。
// 因此把分组标题滚到 viewport 顶部时需要补偿 (search-header 高度 + 留白)，
// 否则标题会被搜索栏挡住。
const topOffset = () => searchHeaderHeight.value + 12;
const scrollToGroup = (name: string) => {
  const el = document.getElementById(`g-${name}`);
  if (!el || !contentRef.value) return;
  const containerTop = contentRef.value.getBoundingClientRect().top;
  const elTop = el.getBoundingClientRect().top;
  contentRef.value.scrollTo({
    top: contentRef.value.scrollTop + (elTop - containerTop) - topOffset(),
    behavior: 'smooth',
  });
  activeGroup.value = name;
};

// 点击 KPI 卡片：先尝试滚到该指标对应的 line-chart-box；找不到（用户取消勾选）
// 则回退到分组锚点。被定位的卡片加 .kpi-target-flash 短暂高亮提示「就是这张」。
const scrollToMetric = (metricName?: string) => {
  if (!metricName || !contentRef.value) return;
  const meta = metricData.value.find((m: any) => m.metric_name === metricName);
  const groupName = meta?.group_name;
  const target = document.getElementById(`m-${metricName}`);
  if (target) {
    const containerTop = contentRef.value.getBoundingClientRect().top;
    const elTop = target.getBoundingClientRect().top;
    contentRef.value.scrollTo({
      top: contentRef.value.scrollTop + (elTop - containerTop) - topOffset(),
      behavior: 'smooth',
    });
    if (groupName) activeGroup.value = groupName;
    target.classList.remove('kpi-target-flash');
    void target.offsetWidth;
    target.classList.add('kpi-target-flash');
    setTimeout(() => target.classList.remove('kpi-target-flash'), 1600);
  } else if (groupName) {
    scrollToGroup(groupName);
  }
};
const syncActiveGroupFromScroll = () => {
  if (!contentRef.value) return;
  const cTop = contentRef.value.getBoundingClientRect().top;
  const threshold = topOffset() + 4; // 与跳转锚点保持一致
  let cur = navGroups.value[0]?.name ?? groupDefs[0].name;
  for (const g of groupDefs) {
    const el = document.getElementById(`g-${g.name}`);
    if (!el) continue;
    const top = el.getBoundingClientRect().top - cTop;
    if (top <= threshold) cur = g.name;
  }
  activeGroup.value = cur;
};
let scrollTicking = false;
const onContentScroll = () => {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => {
    scrollTicking = false;
    syncActiveGroupFromScroll();
  });
};

// =================== KPI 概览条 ===================
// SVG 图标常量（与设计稿保持一致）
const ICON_CPU = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/></svg>';
const ICON_MEM = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10v4M10 10v4M14 10v4M18 10v4"/></svg>';
const ICON_IO  = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>';
const ICON_NET = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a8 8 0 0 1 14 0"/><path d="M1.42 9a12 12 0 0 1 21.16 0"/><path d="M8.53 16.11a4 4 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1"/></svg>';

// KPI 数据查询工具：从 kpiData（series 数组）里按 metric_name 聚出
// 与主图区相同形状的 { name, data: series[] }，方便复用 lastValue/sparkSeries
const findKpiResult = (name: string) => {
  const series = capacityAlarmSeries(name, kpiData.value.filter((d: any) => d?.metric_name === name));
  return series.length ? { name, data: series } : null;
};

// 跨多维度聚合工具
//
// KPI 卡片大数 ↔ 卡片右侧 sparkline ↔ 主图区曲线，三者必须使用同一种聚合策略，
// 否则会出现「卡片显示 26%（峰）但 spark 是阶梯形状，主图区任何一条线都对不上」
// 这种视觉错位。这里按指标的 default_tag_value 显式声明：
//   cpu_usage(无 tag) → avg（单条退化为它自己）
//   mem_used (无 tag) → avg（单条退化为它自己）
//   disk_usage(__max) → peak（找出"峰值最高的 mount point"，用这条 raw series；
//                            与主图区里某一条具体线 100% 对应得上）
//   rx_bytes (__sum)  → sum（多网卡每时点求和，与"入方向总流量"语义一致）
type SparkAgg = 'avg' | 'max' | 'sum' | 'peak';
const valuesAt = (m: any, i: number): number[] => {
  const out: number[] = [];
  for (const s of m.data) {
    const v = Number(s.data_series?.[i]);
    if (!isNaN(v)) out.push(v);
  }
  return out;
};
// 关键约定：sparkline 数据用 null 表示「该时刻无上报」，让 echarts 自然断开线段，
// 与主图区 NaN 自动断点的行为对齐 —— 否则前段没数据会被填成 0，画出
// "0 → 26.5" 的阶跃假象，跟主图区平稳线对不上。
type SparkValue = number | null;

// 找出整段时间窗口内"峰值"最高的那条 series，并返回它的 raw 数据（peak 模式专用）
const peakSeriesData = (m: any): SparkValue[] => {
  if (!m?.data?.length) return [];
  let peakIdx = 0;
  let peakMx = -Infinity;
  m.data.forEach((s: any, idx: number) => {
    let mx = -Infinity;
    for (const v of s.data_series || []) {
      const n = Number(v);
      if (!isNaN(n) && n > mx) mx = n;
    }
    if (mx > peakMx) { peakMx = mx; peakIdx = idx; }
  });
  return (m.data[peakIdx]?.data_series || []).map((v: any) => {
    const n = Number(v);
    return isNaN(n) ? null : n;
  });
};
const aggregate = (vals: number[], agg: SparkAgg): number => {
  if (!vals.length) return 0;
  if (agg === 'max') return Math.max(...vals);
  if (agg === 'sum') return vals.reduce((a, b) => a + b, 0);
  return vals.reduce((a, b) => a + b, 0) / vals.length;
};
const lastValue = (m: any, agg: SparkAgg): number | null => {
  if (!m?.data?.length) return null;
  const N = m.data[0]?.data_series?.length || 0;
  if (!N) return null;
  if (agg === 'peak') {
    const arr = peakSeriesData(m);
    // 倒序找最后一个非 null 值，避免"最近一拍刚好没数据"时显示 --
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i] !== null) return arr[i] as number;
    }
    return null;
  }
  // 当前时刻无数据时，往前回溯找最近一个有效拍
  for (let i = N - 1; i >= 0; i--) {
    const vals = valuesAt(m, i);
    if (vals.length) return aggregate(vals, agg);
  }
  return null;
};
const sparkSeries = (m: any, agg: SparkAgg): SparkValue[] => {
  if (!m?.data?.length) return [];
  if (agg === 'peak') return peakSeriesData(m);
  const N = m.data[0]?.data_series?.length || 0;
  const out: SparkValue[] = new Array(N);
  for (let i = 0; i < N; i++) {
    const vals = valuesAt(m, i);
    out[i] = vals.length ? aggregate(vals, agg) : null;
  }
  return out;
};

interface Kpi {
  key: string; kind: 'cpu' | 'mem' | 'io' | 'net';
  label: string; iconSvg: string;
  value: string; unit: string;
  badge: string; theme: 'success' | 'warning' | 'danger' | 'primary';
  spark: SparkValue[];
  targetMetric?: string; // 点击 KPI 卡片跳转到的主图区指标名
}
// 取指标元数据（KPI 单位用）。fetchKpiData 已对 data_series 做过 convert_unit 换算，
// 直接用元数据 unit 即可。
const metaOf = (name: string) => metricData.value.find((m: any) => m.metric_name === name);

// KPI 永远显示 4 张，没有数据时显示 -- 而不是隐藏卡片，避免布局抖动
type KpiSpec = {
  key: string;
  kind: Kpi['kind'];
  label: string;
  iconSvg: string;
  metric: string;
  agg: SparkAgg;
  fallbackUnit: string;
  badgeMode: 'cpu' | 'disk' | 'fixedNet' | 'none';
};
const KPI_SPECS: KpiSpec[] = [
  { key: 'cpu',  kind: 'cpu', label: 'CPU 使用率',     iconSvg: ICON_CPU, metric: 'cpu_usage',  agg: 'avg', fallbackUnit: '%',  badgeMode: 'cpu' },
  { key: 'mem',  kind: 'mem', label: '内存使用量',     iconSvg: ICON_MEM, metric: 'mem_used',   agg: 'avg', fallbackUnit: 'GB', badgeMode: 'none' },
  { key: 'disk', kind: 'io',  label: '磁盘使用率（峰）', iconSvg: ICON_IO,  metric: 'disk_usage', agg: 'peak', fallbackUnit: '%',  badgeMode: 'disk' },
  { key: 'net',  kind: 'net', label: '入方向流量',     iconSvg: ICON_NET, metric: 'rx_bytes',   agg: 'sum', fallbackUnit: 'MB', badgeMode: 'fixedNet' },
];

const kpiList = computed<Kpi[]>(() => {
  return KPI_SPECS.map<Kpi>(spec => {
    const m = findKpiResult(spec.metric);
    const unit = metaOf(spec.metric)?.unit || spec.fallbackUnit;
    if (!m) {
      return { key: spec.key, kind: spec.kind, label: spec.label, iconSvg: spec.iconSvg,
        value: '--', unit, badge: '', theme: 'success', spark: [], targetMetric: spec.metric };
    }
    const v = lastValue(m, spec.agg);
    const fmt = formatValueWithUnit(v, unit);
    let badge = '';
    let theme: Kpi['theme'];
    if (spec.badgeMode === 'cpu' && v != null) {
      badge = v >= 80 ? '偏高' : v >= 60 ? '注意' : '正常';
      theme = v >= 80 ? 'danger' : v >= 60 ? 'warning' : 'success';
    } else if (spec.badgeMode === 'disk' && v != null) {
      badge = v >= 90 ? '高' : v >= 70 ? '偏高' : '正常';
      theme = v >= 90 ? 'danger' : v >= 70 ? 'warning' : 'success';
    } else if (spec.badgeMode === 'fixedNet') {
      badge = '当前'; theme = 'primary';
    } else {
      theme = 'primary';
    }
    return {
      key: spec.key, kind: spec.kind, label: spec.label, iconSvg: spec.iconSvg,
      value: fmt.value, unit: fmt.unit, badge, theme,
      spark: sparkSeries(m, spec.agg),
      targetMetric: spec.metric,
    };
  });
});

const sparkRefs: Record<string, HTMLElement | null> = {};
const sparkInstances: Record<string, any> = {};
const setSparkRef = (key: string, el: HTMLElement | null) => {
  sparkRefs[key] = el;
};
const renderSparks = () => {
  kpiList.value.forEach((kpi) => {
    const el = sparkRefs[kpi.key];
    if (!el) return;
    if (!sparkInstances[kpi.key]) {
      sparkInstances[kpi.key] = echarts.init(el);
    }
    // yAxis 策略和主图区对齐：% 单位用满量程 0-100，其余用 scale: true。
    // 否则 sparkline 默认 scale 会把 0 → 26 这种数据放大成"剧烈阶跃"，
    // 而主图区在 0-100 满量程下同一份数据看起来近似直线，造成视觉错位。
    const yAxisCfg = kpi.unit === '%'
      ? { type: 'value', show: false, min: 0, max: 100 }
      : { type: 'value', show: false, scale: true };
    sparkInstances[kpi.key].setOption({
      grid: { top: 4, left: 0, right: 0, bottom: 0 },
      xAxis: { type: 'category', show: false, data: kpi.spark.map((_, i) => i) },
      yAxis: yAxisCfg,
      tooltip: { show: false },
      series: [{
        type: 'line', symbol: 'none', smooth: true,
        // 显式不连接 null：与主图区"无数据时段断开线段"行为对齐，
        // 避免 sparkline 在前段无上报区域画出 0 → 26 阶跃的假象。
        connectNulls: false,
        lineStyle: { width: 1.5, color: '#0052d9' },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
          { offset: 0, color: 'rgba(0,82,217,0.30)' },
          { offset: 1, color: 'rgba(0,82,217,0.00)' },
        ]}},
        data: kpi.spark,
      }],
    }, true);
  });
};
watch(kpiList, () => nextTick(() => renderSparks()), { deep: true });

const searchHeaderHeight = ref(64);

const updateSearchHeaderHeight = () => {
  nextTick(() => {
    if (searchHeaderRef.value) {
      searchHeaderHeight.value = searchHeaderRef.value.offsetHeight;
    }
  });
};

const diffInSeconds = computed(() => {
  const { date } = searchData.value;
  const startTimestamp = new Date(date[0]).getTime();
  const endTimestamp = new Date(date[1]).getTime();
  return Math.abs((endTimestamp - startTimestamp) / 1000);
});

watch(
  () => diffInSeconds.value,
  (val) => {
    if (val > 3600 * 24 * 3) {
      searchData.value.interval = 3600;
    } else if (val > 3600 * 24 && searchData.value.interval < 300) {
      searchData.value.interval = 300;
    }
  },
);
const handleIntervalChange = (val) => {
  searchData.value.interval = val;
  if (refDatePicker?.value) {
    if (val === 60 && diffInSeconds.value > 3600 * 24) {
      refDatePicker.value.handlerShortcut({ value: 3600 * 24, unit: 'seconds'});
      quickRange.value = 86400;
      searchData.value.date = refDatePicker?.value ? refDatePicker.value.getResult() : [];
    }
    if (val === 300 && diffInSeconds.value > 3600 * 24 * 3) {
      refDatePicker.value.handlerShortcut({ value: 3600 * 24 * 3, unit: 'seconds'});
      quickRange.value = 259200;
      searchData.value.date = refDatePicker?.value ? refDatePicker.value.getResult() : [];
    }
  }
};
// 快捷时间范围切换：直接驱动 cust-date-picker 切换到对应快捷项，并同步 searchData.date
const onQuickRangeChange = (val) => {
  quickRange.value = val;
  if (!refDatePicker?.value) return;
  refDatePicker.value.handlerShortcut({ value: val, unit: 'seconds' });
  searchData.value.date = refDatePicker.value.getResult();
};
const onOptionClick = (item) => {
  searchData.value.ip = item;
  popupVisible.value = false;
};
const onPopupVisibleChange = (val) => {
  popupVisible.value = val;
};
const onInputChange = (val) => {
  searchData.value.ip = val;
  fetchIPList(val);
};

const onClear = () => {
  isIP.value = false;
  metricsListData.value = [];
};
// 不再分页：只对已选指标按 metricData 顺序排序后整体返回。
const formatList = (data: string[]): string[] => {
  if (!data?.length) return [];
  const sortList = metricData.value.map((item: any) => item.metric_name);
  const orderMap = Object.fromEntries(sortList.map((name: string, i: number) => [name, i]));
  return [...data].sort((a, b) => (orderMap[a] ?? 999) - (orderMap[b] ?? 999));
};
const handlerFull = (data) => {
  selectOne.value = data;
  defaultOptions.value = {
    date: searchData.value.date,
    interval: searchData.value.interval,
  }
  showTableModal.value = true;
};
/** 切换指标的排序选项，按新的标签重新读取当前时段数据。 */
const handlerSwitchTop = async (itemData, type) => {
  try {
    const ip = pathType.value === 'osportrait' ? searchData.value.ip : (route.query.ip as string) || '';
    searchData.value.date = refDatePicker?.value ? refDatePicker.value.getResult() : [];
    const { interval, date } = searchData.value;
    const index = metricsListData.value.findIndex(v => v.name === itemData.name);
    let tagsObj = {};
    const tags_str = metricData.value.find(t => t.metric_name === itemData.name)?.tags?.[0] || '';
    if (type) {
      tagsObj[tags_str] = type;
    }
    // 单图重写时必须带回 startTime/endTime，否则 lineChartBox 里 xAxis.min/max 变 undefined，
    // 图表会按 echarts 自动计算的数据时间范围渲染（看起来像“只展示了最近半小时”）。
    const startTimeMs = new Date(date[0]).getTime();
    const endTimeMs = new Date(date[1]).getTime();
    metricsListData.value[index] = { name: itemData.name, topType: type, startTime: startTimeMs, endTime: endTimeMs, data: [] };
    const conditions = [{
      ip,
      start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
      end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
      interval,
      metric_name: itemData.name,
      plugin_name: 'os_monitor',
      ...(type ? { tags: tagsObj } : {})
    }];
    const res = await portraitApi.fetchListMetricsData({ conditions });
    convertSeriesData(res.data || []);
    metricsListData.value[index] = { name: itemData.name, topType: type, startTime: startTimeMs, endTime: endTimeMs, data: res.data || [] };
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
    loading.value = false;
  }
}
/** 按当前查询条件刷新主机画像。 */
const handlerRefresh = async (itemData) => {
  try {
    const { name, topType } = itemData;
    const ip = pathType.value === 'osportrait' ? searchData.value.ip : (route.query.ip as string) || '';
    searchData.value.date = refDatePicker?.value ? refDatePicker.value.getResult() : [];
    const { interval, date } = searchData.value;
    const index = metricsListData.value.findIndex(v => v.name === name);
    let tagsObj = {};
    const tags_str = metricData.value.find(t => t.metric_name === name)?.tags?.[0] || '';
    // 同 handlerSwitchTop：单图刷新也要带 startTime/endTime
    const startTimeMs = new Date(date[0]).getTime();
    const endTimeMs = new Date(date[1]).getTime();
    metricsListData.value[index] = { name, topType, startTime: startTimeMs, endTime: endTimeMs, data: [] };
    let conditions = [];
    if (topType) {
      tagsObj[tags_str] = topType;
      conditions.push({
        ip,
        start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
        end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
        interval,
        metric_name: name,
        plugin_name: 'os_monitor',
        ...(topType ? { tags: tagsObj } : {})
      })
    } else {
      // 多 series 时按原 tags 精确刷每一条；单 series 时走默认（带 __top6_mean 或无 tag）
      if (itemData.data.length > 1) {
        conditions = itemData.data.map(item => ({
          ip,
          start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
          end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
          interval,
          metric_name: item.metric_name,
          plugin_name: 'os_monitor',
          tags: item.tags,
        }));
      } else {
        conditions = [buildCondition(name, ip, interval, date)];
      }
    }
    const res = await portraitApi.fetchListMetricsData({ conditions });
    convertSeriesData(res.data || []);
    metricsListData.value[index] = { name, topType, startTime: startTimeMs, endTime: endTimeMs, data: res.data || [] };
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
    loading.value = false;
  }
}
const handlerShowTag = (data) => {
  selectName.value = data;
  setTimeout(() => showTagsModal.value = true, 100);
};
const onSearch = async (isAutoRefresh?: boolean) => {
  const autoRefreshing = isAutoRefresh === true;
  if (pathType.value === 'osportrait') {
    if (!searchData.value.ip || !validateIP(searchData.value.ip)) {
      if (!autoRefreshing) MessagePlugin.error('请输入正确的IP地址！');
      isIP.value = false;
      return false;
    }
    const res = await remoteMethod(searchData.value.ip)
    if (!res) {
      if (!autoRefreshing) MessagePlugin.error('该IP不在项目内！');
      isIP.value = false;
      return false;
    }
    isIP.value = true;
  }
  loading.value = true;
  searchData.value.date = refDatePicker?.value ? refDatePicker.value.getResult() : [];
  if (searchData.value.date.length === 0) return false;
  const savedScrollTop = autoRefreshing && contentRef.value ? contentRef.value.scrollTop : 0;
  if (!autoRefreshing) {
    metricsListData.value = [];
    activeGroup.value = navGroups.value[0]?.name ?? groupDefs[0].name;
  }
  // 主图区与 KPI 并行查询；KPI 失败不影响主区域
  await Promise.all([fetchData(), fetchKpiData()]);
  if (autoRefreshing) {
    await nextTick();
    if (contentRef.value) contentRef.value.scrollTop = savedScrollTop;
    syncActiveGroupFromScroll();
  }
};
// 构造 ListMetricsSeries 的 condition：
// 若该 metric 的元数据声明了 tag（如 device / period / name 等），默认带上
// {tag: '__top6_mean'} 触发后端 filterUpdateCondition 展开成 Top N 条独立 series，
// 这样前端 lineChartBox 才有「多维显示」控件可切（avg/max/多线/面积带）。
// 没声明 tag 的指标按原来的「单条聚合线」走。
const buildCondition = (metricName: string, ip: string, interval: number, date: any[]) => {
  const base: any = {
    ip,
    start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
    end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
    interval,
    metric_name: metricName,
    plugin_name: 'os_monitor',
  };
  const meta = metricData.value.find((m: any) => m.metric_name === metricName);
  const tagKey = meta?.tags?.[0];
  if (tagKey) {
    base.tags = { [tagKey]: '__top6_mean' };
  }
  return base;
};

// 获取整机数据（主图区，按用户已选指标）
const fetchData = async () => {
  try {
    const ip = pathType.value === 'osportrait' ? searchData.value.ip : (route.query.ip as string) || '';
    const { metricLabels, interval, date } = searchData.value;
    currentMetricLabels.value = formatList(metricLabels);
    if (!currentMetricLabels.value.length) {
      metricsListData.value = [];
      lastRefreshTime.value = new Date();
      loading.value = false;
      return;
    }
    const conditions = currentMetricLabels.value.map(item => buildCondition(item, ip, interval, date));
    const { data } = await portraitApi.fetchListMetricsData({ conditions });
    convertSeriesData(data || []);
    const startTimeMs = new Date(date[0]).getTime();
    const endTimeMs = new Date(date[1]).getTime();
    metricsListData.value = currentMetricLabels.value.map(item => ({
      name: item,
      topType: '',
      startTime: startTimeMs,
      endTime: endTimeMs,
      data: data.filter(t => t.metric_name === item) || []
    }));
    lastRefreshTime.value = new Date();
    loading.value = false;
  } catch (error) {
    metricsListData.value = [];
    MessagePlugin.error(resolveErrorMessage(error));
    loading.value = false;
  }
};

// KPI 概览：固定 4 个指标，独立查询，与主图区指标无关。
// 失败时静默清空，不打扰主区域。
const fetchKpiData = async () => {
  try {
    const ip = pathType.value === 'osportrait' ? searchData.value.ip : (route.query.ip as string) || '';
    const { interval, date } = searchData.value;
    if (!ip || !date || date.length !== 2) { kpiData.value = []; return; }
    const conditions = KPI_METRICS.map(name => buildCondition(name, ip, interval, date));
    const { data } = await portraitApi.fetchListMetricsData({ conditions });
    convertSeriesData(data || []);
    kpiData.value = data || [];
  } catch (e) {
    kpiData.value = [];
  }
};
// 获取指标列表
const fetchMetrics = async () => {
  try {
    const { data } = await portraitApi.fetchListMetricsMeta({ plugin_name: 'os_monitor' });
    const orderMap = Object.fromEntries(orderList.map((item, index) => [item, index]));
    metricData.value = data.sort((a, b) => orderMap[a.metric_name] - orderMap[b.metric_name]);
    if (collectLabels.value?.length) {
      searchData.value.metricLabels = collectLabels.value;
    } else {
      searchData.value.metricLabels = ['cpu_load', 'cpu_usage', 'disk_usage', 'disk_util', 'mem_used', 'mem_used_app', 'rx_bytes', 'tx_bytes'];
    }
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
// 获取用户收藏指标
let persistedCollectLabels: any[] = [];
/** 读取用户收藏的指标列表，保留上次成功保存的版本供失败回退。 */
const fetchCollect = async () => {
  try {
    const { favorites = [] } = await portraitApi.fetchListFavorites({});
    const one = favorites.length ? favorites.filter(v => v.page_key === 'default')[0] : null;
    collectLabels.value = one ? JSON.parse(one.json_value_str).metricCollect : [];
    persistedCollectLabels = [...collectLabels.value];
  } catch (error) {
    collectLabels.value = [];
    persistedCollectLabels = [];
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
// 切换指标
let collectSaveQueue = Promise.resolve();
let collectOperationId = 0;
/** 按操作顺序保存收藏指标，避免较慢的旧请求覆盖用户的新选择。 */
const handlerCollect = (name: any) => {
  const val = collectLabels.value.includes(name);
  if (val) {
    collectLabels.value = collectLabels.value.filter((item: any) => item !== name);
  } else {
    collectLabels.value.push(name);
  }
  const nextCollectLabels = [...collectLabels.value];
  const operationId = ++collectOperationId;

  const save = collectSaveQueue.then(async () => {
    const params = {
      json_value_str: JSON.stringify({ metricCollect: nextCollectLabels }),
    };
    try {
      await portraitApi.updateListFavorites(params);
      persistedCollectLabels = [...nextCollectLabels];
    } catch (error) {
      if (operationId === collectOperationId) {
        collectLabels.value = [...persistedCollectLabels];
      }
      MessagePlugin.error(resolveErrorMessage(error));
    }
  });
  collectSaveQueue = save;
  return save;
};
/** 按选中的标签更新页面内容。 */
const handlerChangeTags = async (val) => {
  try {
    const { tag, sync } = val;
    const ip = pathType.value === 'osportrait' ? searchData.value.ip : (route.query.ip as string) || '';
    const { interval, date } = searchData.value;
    const one = metricData.value.find(v => v.metric_name === selectName.value.name);
    const index = metricsListData.value.findIndex(v => v.name === selectName.value.name);
    let conditions = [];
    let refreshIndexList = [];
    if (!sync) {
      conditions = tag.map(item => ({
        ip,
        start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
        end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
        interval,
        metric_name: selectName.value.name,
        plugin_name: 'os_monitor',
        tags: { [one.tags[0]]: item }
      }));
    } else {
      metricsListData.value.forEach((item, idx) => {
        const filterList = metricData.value.filter(v => v.group_name === one.group_name && v.tags[0] === one.tags[0]);
        if (filterList.filter(v => v.metric_name === item.name).length) {
          refreshIndexList.push(idx);
        }
      })
      refreshIndexList.forEach(i => {
        const conditionsItem: any = tag.map(subItem => ({
          ip,
          start_time: dayjs(date[0]).format('YYYY-MM-DDTHH:mm:ssZ'),
          end_time: dayjs(date[1]).format('YYYY-MM-DDTHH:mm:ssZ'),
          interval,
          metric_name: metricsListData.value[i].name,
          plugin_name: 'os_monitor',
          tags: { [one.tags[0]]: subItem }
        }));
        conditions.push(...conditionsItem);
      });
    }
    const { data } = await portraitApi.fetchListMetricsData({ conditions });
    convertSeriesData(data || []);
    // 维度切换写回时同样要保留 startTime/endTime，避免 xAxis 退化为数据自适应区间
    const startTimeMs = new Date(date[0]).getTime();
    const endTimeMs = new Date(date[1]).getTime();
    if (sync) {
      refreshIndexList.forEach(index => {
        metricsListData.value[index] = {
          name: currentMetricLabels.value[index],
          topType: '',
          startTime: startTimeMs,
          endTime: endTimeMs,
          data: data.filter(t => t.metric_name === currentMetricLabels.value[index]) || []
        };
      });
    } else {
      metricsListData.value[index] = { name: selectName.value.name, topType: '', startTime: startTimeMs, endTime: endTimeMs, data };
    }
    showTagsModal.value = false;
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
/** 查询主机 IP 候选项，供下拉框选择。 */
const fetchIPList = async (search) => {
  try {
    const { project_id } = route.query;
    const params = {
      ...(search ? { keyword: search } : {}),
      project_id,
    };
    const { ips = [] } = await projectsApi.fetchListInstanceIPs(params);
    inputOptions.value = ips;
  } catch (error) {
    inputOptions.value = [];
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
/** 把远程搜索框的输入交给主机查询。 */
const remoteMethod = async (search) => {
  try {
    const { project_id } = route.query;
    const params = {
      ...(search ? { ip_list: [search] } : {}),
      project_id,
      page_request: {
        page_size: 10,
        page_number: 1,
      },
    };
    const { instances } = await projectsApi.getInstanceList(params);
    return instances.filter(v => v.projects.filter(t => t.project_id === project_id)).length > 0
      ;
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
    return false;
  }
};

/** 跳转前校验当前主机标识并保留页面上下文。 */
const jumpLink = () => {
  let url: string;
  if (pathType.value === 'osportrait') {
    if (!searchData.value.ip || !validateIP(searchData.value.ip)) {
      MessagePlugin.error('请输入正确的IP地址！');
      return false;
    } else {
      url = `/#/ipOSDetail?ip=${searchData.value.ip}`;
    }
  } else {
    url = `/#/ipOSDetail?ip=${route.query.ip}`;
  }
  window.open(url, '_blank');
};
onMounted(() => {
  nextTick(async () => {
    await fetchCollect();
    await fetchMetrics();
    if (pathType.value !== 'osportrait') {
      onSearch();
    }
  });
  updateSearchHeaderHeight();
  window.addEventListener('resize', onWindowResize);
});

const onWindowResize = () => {
  updateSearchHeaderHeight();
  Object.values(sparkInstances).forEach((inst: any) => inst?.resize?.());
};
onBeforeUnmount(() => {
  window.removeEventListener('resize', onWindowResize);
  stopAutoRefresh();
  Object.values(sparkInstances).forEach((inst: any) => inst?.dispose?.());
})
</script>

<style lang="less" scoped>
.monitor-container {
  width: 100%;
  position: relative;

  .fixed {
    width: 100%;
    position: absolute;
    top: 0;
    left: 0;
    z-index: 100;
  }

  // 自动刷新开关（搜索栏右侧）
  .auto-refresh {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: rgba(0, 0, 0, 0.6);
    font-size: 13px;
    .lbl { color: rgba(0, 0, 0, 0.6); }
    .hint { color: rgba(0, 0, 0, 0.4); font-size: 12px; }
  }

  &-content {
    width: 100%;
    padding-top: v-bind('searchHeaderHeight + "px"');
    height: calc(100vh - 240px);
    overflow-x: hidden;
    overflow-y: auto;
    scroll-behavior: smooth;

    // 概要行
    .summary-line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      padding: 8px 4px 4px;
      font-size: 13px;
      color: rgba(0, 0, 0, 0.6);

      .item b { color: rgba(0, 0, 0, 0.9); margin: 0 4px; }
      .ip-tag {
        background: #e0ebff;
        color: #003cab;
        border-radius: 3px;
        padding: 2px 8px;
        font-size: 12px;
      }
      .spacer { flex: 1; }
      .last-refresh { color: rgba(0, 0, 0, 0.4); font-size: 12px; }
    }

    // KPI 概览条
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      margin: 12px 4px 16px;

      @media screen and (max-width: 1100px) {
        grid-template-columns: repeat(2, 1fr);
      }

      .kpi {
        background: #fff;
        border-radius: 6px;
        border: 1px solid #e7e7e7;
        box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
        padding: 14px 16px;
        display: flex;
        align-items: center;
        gap: 14px;
        position: relative;
        overflow: hidden;
        transition: box-shadow .2s, transform .2s;
        outline: none;
        &.clickable {
          cursor: pointer;
          &:hover { box-shadow: 4px 4px 14px 2px rgba(0, 82, 217, 0.18); transform: translateY(-1px); }
          &:focus-visible { box-shadow: 0 0 0 2px rgba(0, 82, 217, 0.45); }
        }
        &:hover { box-shadow: 4px 4px 14px 2px rgba(0, 82, 217, 0.10); }
        &::before {
          content: ""; position: absolute; left: 0; top: 0; bottom: 0;
          width: 4px; background: #0052d9; border-radius: 3px;
        }
      }
      .kpi-icon {
        width: 40px; height: 40px;
        border-radius: 50%;
        display: flex; align-items: center; justify-content: center;
        flex-shrink: 0;
        background: #e0ebff; color: #0052d9;
        &.cpu { background: #fef3e6; color: #ed7b2f; }
        &.mem { background: #f0eaff; color: #834ec2; }
        &.io  { background: #e3f9e9; color: #00a870; }
        &.net { background: #e0ebff; color: #0052d9; }
      }
      .kpi-meta { flex: 1; min-width: 0; }
      .kpi-label {
        color: rgba(0, 0, 0, 0.6);
        font-size: 13px;
        display: flex; align-items: center; gap: 6px;
      }
      .kpi-value {
        color: rgba(0, 0, 0, 0.9);
        font-size: 22px; font-weight: 600;
        line-height: 1.2; margin-top: 2px;
        .unit {
          color: rgba(0, 0, 0, 0.4);
          font-size: 12px; font-weight: 400; margin-left: 4px;
        }
      }
      .kpi-spark {
        width: 88px; height: 36px; flex-shrink: 0;
      }
    }

    // 主内容 + 右侧锚点导航
    .main-with-sidenav {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      width: 100%;
    }
    .main-col {
      // width:0 + flex-basis:0 防止子项（图表 grid）最小宽度把侧栏挤到图表上方
      flex: 1 1 0;
      width: 0;
      min-width: 0;
    }
    .empty-main {
      width: 100%;
      min-height: 240px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(0, 0, 0, 0.4);
      background: #fff;
      border: 1px dashed #e7e7e7;
      border-radius: 6px;
      font-size: 13px;
    }
    // 单图外层壳：用于 KPI 跳转锚点 + 命中后短暂高亮
    .box-wrap {
      border-radius: 6px;
      transition: box-shadow .3s, transform .3s;
      &.kpi-target-flash {
        animation: kpiTargetFlash 1.6s ease-out;
      }
    }
    @keyframes kpiTargetFlash {
      0%   { box-shadow: 0 0 0 0 rgba(0, 82, 217, 0.55); }
      30%  { box-shadow: 0 0 0 6px rgba(0, 82, 217, 0.18); }
      100% { box-shadow: 0 0 0 0 rgba(0, 82, 217, 0.0); }
    }

    // 右侧锚点导航
    .side-nav {
      position: sticky;
      // 搜索栏 absolute 浮在顶部，sticky 元素需要让出搜索栏高度，否则会被挡住
      top: v-bind('(searchHeaderHeight + 8) + "px"');
      flex: 0 0 144px;
      width: 144px;
      background: #fff;
      border: 1px solid #e7e7e7;
      border-radius: 6px;
      box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
      padding: 8px;
      font-size: 13px;
      z-index: 5;

      .side-nav-title {
        padding: 4px 8px 8px;
        border-bottom: 1px dashed #e7e7e7;
        margin-bottom: 6px;
        color: rgba(0, 0, 0, 0.4);
        font-size: 12px;
      }

      a {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 4px;
        color: rgba(0, 0, 0, 0.6);
        cursor: pointer;
        transition: all .15s;
        text-decoration: none;

        &:hover { background: #f2f3ff; color: #0052d9; }
        &.active { background: #e0ebff; color: #0052d9; font-weight: 500; }

        .dot {
          width: 6px; height: 6px; border-radius: 50%;
          background: var(--dot, #0052d9);
          flex-shrink: 0;
        }
        .name { flex: 1; }
        .count { color: rgba(0, 0, 0, 0.4); font-size: 12px; }
      }

      .side-nav-foot {
        margin-top: 8px;
        padding: 8px 10px;
        border-top: 1px dashed #e7e7e7;
        color: rgba(0, 0, 0, 0.4);
        font-size: 12px;
        line-height: 1.6;
      }
    }

    .group-section {
      margin-bottom: 8px;
      // 留出 search-header 高度（约 64px） + 间距 12px，
      // 让浏览器原生 hash 滚动也能正确避开搜索栏；
      // scrollToGroup() 同样按 searchHeaderHeight + 12 计算。
      scroll-margin-top: v-bind('(searchHeaderHeight + 12) + "px"');

      .group-title {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 4px 0 8px;
        padding-left: 4px;

        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          flex-shrink: 0;
        }
        h3 {
          margin: 0;
          font-size: 15px;
          font-weight: 600;
          color: rgba(0, 0, 0, 0.9);
        }
        .count {
          color: rgba(0, 0, 0, 0.4);
          font-size: 12px;
        }
      }
    }

    .list {
      width: 100%;
      // 用 grid 严格等分代替 flex 百分比：
      //   - 之前 flex + .box { width: 32% } 的问题是宽度声明在
      //     <line-chart-box class="box">（子组件根元素），而 flex item 是
      //     外层 .box-wrap（auto 宽度），32% 相对的是 auto，导致左右两个卡片
      //     按内容自然撑宽（左卡片带 [avg|max] 工具行内容多 → 比右卡片宽）。
      //   - grid 直接由容器派宽，子项 min-width: 0 允许收缩，列间严格等分。
      // 默认 3 列；中等屏 2 列；小屏单列。
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      // 右侧有 144px 指标分组导航，三列布局需更早降为两列
      @media screen and (max-width: 1560px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      @media screen and (max-width: 900px) {
        grid-template-columns: 1fr;
      }
      .box-wrap {
        min-width: 0;
      }
      .box {
        width: 100%;
      }
    }
  }
}

.ip-item {
  padding: 4px 8px;
  margin-top: 4px;
  border-radius: 4px;
  cursor: pointer;

  &:hover {
    background-color: #f3f3f3;
  }
}

.ip-active {
  padding: 4px 8px;
  margin-top: 4px;
  background-color: #f2f3ff;
  color: #0052d9;
  border-radius: 4px;
  cursor: pointer;

  &:hover {
    background-color: #f2f3ff;
    color: #0052d9;
  }
}

.empty {
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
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

.t-button+.t-button {
  margin-left: var(--td-comp-margin-s);
}
</style>
