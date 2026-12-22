<template>
  <div v-loading="loading" class="monitor-chart">
    <!-- chart-header -->
    <div class="monitor-chart-header">
      <t-icon v-if="type !== 'home'" class="back" name="arrow-left" size="28px" @click="toHome" />
      <div class="monitor-chart-header-content">
        <span class="ai-wordmark ai-wordmark--brand" style="font-size: 14px;">AI</span>
        <p class="ellipsis" :title="chartTitle">{{ chartTitle }}</p>
      </div>
      <t-icon class="fold" name="menu-unfold" size="28px" @click="handlerClose" />
    </div>
    <!-- chart-content -->
    <div
      ref="containerRef"
      class="monitor-chart-content"
      :style="{height: type === 'home' ? 'calc(100% - 40px)' : 'calc(100% - 260px)' }"
      @scroll="handleContainerScroll"
    >
      <!-- 首页 -->
      <template v-if="type === 'home'">
        <!-- chart-footer -->
        <chart-send
          ref="chartSendRef"
          :type="type"
          v-model:query="searchData.query"
          v-model:deep="searchData.deep"
          v-model:date="searchData.date"
          v-model:images="images"
          :is-running="isRunning"
          :has-task-id="!!route.query?.task_id"
          :has-ip="!!route.query?.ip"
          :is-disabled="searchData.query.trim() === '' && images.length === 0"
          position="top"
          @keydown="handleKeyDown"
          @stop-task="stopTask"
          @to-home="toHome"
          @create-task="() => createTask('')"
          @create-task-deep="createTaskDeep"
        />
        <div v-if="props.casesList.length" class="history-list" style="margin: 12px 0 32px;">
          <div class="history-list-title" style="width: 100%;">
            <TaskFilledIcon size="20px" />
            经典案例
          </div>
          <div class="history-list-content mt8">
            <div class="history-item borderBottom" v-for="(cases, idx) in props.casesList" :key="cases.case_id" @click="createTask(cases.case_id)">
              <p class="ellipsis" style="color: #333;padding: 8px 0">
              <t-tag :theme="cases.type === '分析任务' ? 'warning' : 'success'" style="margin-right: 8px;">{{ cases.type }}</t-tag>
              {{cases.content}}
            </p>
            </div>
          </div>
        </div>
        <div class="history-list">
          <div class="history-list-title" style="width: 100%;">
            <div class="flex-between-center" style="width: 100%;">
              <div>
                <ChatBubbleHistoryFilledIcon size="20px" />
                历史任务
              </div>
              <t-input-adornment size="small" :append="tldSelect">
                <t-input v-model="keyword" placeholder="请输入关键字" style="width: 160px;" clearable @clear="fetchHistory" @enter="fetchHistory"/>
              </t-input-adornment>
            </div>
          </div>
          <div v-if="props.historyList.length" class="history-list-content mt8" :style="{height: isFirst ? tableHeight : tableHeightStr}">
            <div class="history-item borderBottom" v-for="item in props.historyList" :key="item.task_id" @click="toHistory(item)">
              <div class="query">
                <CheckCircleIcon v-if="!item.is_running" size="18px" style="color: #2BA471" />
                <LoadingIcon v-else size="18px" style="color: #007edf" />
                <p class="ellipsis">{{ item.query }}</p>
              </div>
              <p class="created_at">{{ formatDate(item.created_at) }}</p>
            </div>
          </div>
          <div v-else class="empty mt8" :style="{height: isFirst ? tableHeight : tableHeightStr}">暂无数据</div>
        </div>
      </template>
      <!-- 历史记录、新会话 -->
      <template v-else>
        <div v-if="hasMore" ref="loadMoreRef" class="loading-more">
          {{ isLoadingMore ? '加载中...' : '向上滚动加载更多' }}
        </div>
        <counts
          :type="type"
          :taskId="select_task_id"
          :taskCount="select_task_count"
          :chartList="chartList"
          @scrollBottom="scrollBottom"
          @clickOutput="handlerChangeOutput"
        />
      </template>
    </div>

    <!-- chart-footer -->
    <chart-send
      v-if="type !== 'home'"
      ref="chartSendRef"
      :type="type"
      v-model:query="searchData.query"
      v-model:date="searchData.date"
      v-model:deep="searchData.deep"
      v-model:images="images"
      :is-running="isRunning"
      :has-task-id="!!route.query?.task_id"
      :has-ip="!!route.query?.ip"
      :is-disabled="isRunning || (type === 'history' && (props.historyList as any[]).find((v: any) => v.task_id === select_task_id)?.is_running) || (type === 'new' && chartList.findIndex(v => v?.event_type === 'stream_ended' || v?.event_type === 'task_ended') < 0) || (searchData.query.trim() === '' && images.length === 0)"
      position="footer"
      @keydown="handleKeyDown"
      @stop-task="stopTask"
      @to-home="toHome"
      @create-task="() => createTask('')"
      @create-task-deep="createTaskDeep"
    />
  </div>
</template>

<script setup lang="tsx">
import { resolveErrorMessage } from '@/manage/notify';
import dayjs from 'dayjs';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { ref, onMounted, onBeforeUnmount, nextTick, watch, computed } from 'vue';
import type { PropType } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { SearchIcon, TaskFilledIcon, ChatBubbleHistoryFilledIcon, LoadingIcon, CheckCircleIcon } from 'tdesign-icons-vue-next';
import { monitorApi } from "@/service/index";
import { MessagePlugin, DialogPlugin } from 'tdesign-vue-next';
import { getUserStore } from '@/store/modules/user';
import { formatDate } from "@/utils/func";
import { useDynamicTableHeight } from '@/hooks/useDynamicTableHeight';
import Counts from './counts.vue';
import ChartSend from './chart-send.vue';
import { parseEvent, parseEvents } from './parseEvent';

const props = defineProps({
  progressVisible: {
    type: Boolean,
    default: false,
  },
  casesList: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
  historyList: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
});
const emit = defineEmits(['toggle', 'close', 'updateHome', 'updateRunning', 'updateHistory']);

const route = useRoute();
const { tableHeight } =  useDynamicTableHeight(['.monitor-chart-header', '.search-box', '.case-list'], route.path === '/ipDetail' ? 650 : 650);
const router = useRouter();
const loading = ref(false);
const type = ref('home');
const chartTitle = ref('TencentOS AI智能诊断Agent');
const keyword = ref('');
const images = ref([]);
const chartList = ref([]);
const select_task_id = ref('');
const select_task_count = ref(0);
const outputList = ref([]);
const searchData = ref({
  date: [dayjs().startOf('day').format('YYYY-MM-DD HH:mm:ss'), dayjs().endOf('day').format('YYYY-MM-DD HH:mm:ss')],
  query: '',
  deep: false,
});
const userScroll = ref(false);
const isRunning = ref(false);
const tableHeightStr = ref('');
const isFirst = ref(true);
let activeStreamController: AbortController | null = null;
let isUnmounted = false;

// 滚动加载相关变量
const containerRef = ref<HTMLElement>();
const loadMoreRef = ref<HTMLElement>();
const chartSendRef = ref(null);
const isLoadingMore = ref(false);
const lastScrollTop = ref(0);

// 计算属性
const countList = computed(() => chartList.value.length ? [...new Set(chartList.value.map(v => v.task_count))] : []);
const hasMore = computed(() => {
  if (countList.value.length) return countList.value[0] > 1
  return false
});

const tldSelect = () => (
  <t-button theme="primary" variant="base" onClick={()=>fetchHistory()}>
    <SearchIcon />
  </t-button>
);
// 节流函数
const throttle = (func: Function, delay: number) => {
  let timeoutId: ReturnType<typeof setTimeout>;
  let lastExecTime = 0;
  return function (this: any, ...args: any[]) {
    const currentTime = Date.now();

    if (currentTime - lastExecTime > delay) {
      func.apply(this, args);
      lastExecTime = currentTime;
    } else {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        func.apply(this, args);
        lastExecTime = Date.now();
      }, delay - (currentTime - lastExecTime));
    }
  };
};
// 滚动处理函数
const handleScroll = throttle((event: Event) => {
  if (!containerRef.value || isLoadingMore.value || !hasMore.value || type.value === 'home') return;

  const container = event.target as HTMLElement;
  const scrollTop = container.scrollTop;

  // 检测向上滚动且接近顶部
  if (scrollTop < lastScrollTop.value && scrollTop <= 50) {
    loadMoreData();
  }

  lastScrollTop.value = scrollTop;
}, 100);
const handleIsBottom = () => {
  userScroll.value = true;
};
const handleContainerScroll = (event: Event) => {
  handleScroll(event);
  handleIsBottom();
};
// 滚动到底部
const scrollToBottomSmooth = async () => {
  await nextTick();
  if (containerRef.value) {
    containerRef.value.scrollTo({
      top: containerRef.value.scrollHeight,
      behavior: 'smooth'
    });
    // 由于是平滑滚动，需要等待滚动完成后更新lastScrollTop
    setTimeout(() => {
      if (containerRef.value) {
        lastScrollTop.value = containerRef.value.scrollTop;
      }
    }, 300); // 给平滑滚动一些时间完成
  }
};
// 加载更多数据
const loadMoreData = async () => {
  if (isLoadingMore.value || !hasMore.value) return;

  isLoadingMore.value = true;

  try {
    // 记录当前滚动位置
    const currentScrollTop = containerRef.value?.scrollTop || 0;

    // 调用原有的loadingMore方法
    await loadingMore({
      task_id: select_task_id.value,
      task_count: countList.value[0] - 1
    });

    // 等待DOM更新后调整滚动位置
    await nextTick();

    // 保持滚动位置，避免跳动
    if (containerRef.value) {
      const newScrollHeight = containerRef.value.scrollHeight;
      const oldScrollHeight = newScrollHeight - (containerRef.value.clientHeight || 0);
      containerRef.value.scrollTop = currentScrollTop + (newScrollHeight - oldScrollHeight);
    }
  } finally {
    setTimeout(() => {
      isLoadingMore.value = false;
    }, 500); // 防止频繁触发
  }
};
// 启动流式请求
const startStream = (url) => {
  activeStreamController?.abort();
  const controller = new AbortController();
  activeStreamController = controller;
  if(!select_task_id.value) {
    chartList.value = []; // 重置内容
  }
  fetchEventSource(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: controller.signal,
    openWhenHidden: true,
    onmessage(event) {
      const data: any = parseEvent(event.data);
      if (!data) return;
      isRunning.value = true;
      if (data.event_type === 'stream_ended') {
        controller.abort();
        if (activeStreamController === controller) {
          activeStreamController = null;
          isRunning.value = false;
        }
        return;
      }
      chartList.value.push(data);
      outputList.value = chartList.value.filter(v => v?.payload?.output?.length &&  v?.payload?.output[0]?.content);
      const outputLen = outputList.value.length;
      const lastOutput = outputList.value[outputLen - 1]?.payload?.output[0]?.content || '';
      if (lastOutput.length) {
        emit('toggle', {outputStr: lastOutput, isLast: true});
      }
      nextTick(() => handlerBottom());
    },
    onerror(err) {
      console.error('Error:', err);
      controller.abort();
      if (activeStreamController === controller) {
        activeStreamController = null;
        isRunning.value = false;
      }
    }
  });
};
const stopTask = async() => {
  isRunning.value = false;
  stopStream();
  try {
    const res = await (monitorApi as any).cancelMonitorAgentTask({task_id: select_task_id.value, task_count: select_task_count.value});
    MessagePlugin.success('任务已中止');
    toHome();
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
// 中止请求
const stopStream = () => {
  activeStreamController?.abort();
  activeStreamController = null;
  isRunning.value = false;
};
onBeforeUnmount(() => {
  isUnmounted = true;
  stopStream();
});
const scrollBottom = () => {
  if (type.value === 'home') {
    const container = document.querySelector(".monitor-chart-content") as HTMLElement;
    if (container) {
      const { scrollHeight } = container;
      container.scrollTo({
        top: scrollHeight + 600,
        behavior: "smooth"
      });
    }
  } else {
    scrollToBottomSmooth();
  }
}
const handlerBottom = () => {
  if (userScroll.value) return userScroll.value = false;
  scrollBottom();
};
const toHome = () => {
  stopStream();
  isRunning.value = false;
  images.value = [];
  emit('toggle', {outputStr: '', isLast: true});
  select_task_id.value = '';
  select_task_count.value = 0;
  chartTitle.value = 'TencentOS AI智能诊断Agent';
  chartList.value = [];
  outputList.value = [];
  type.value = 'home';
  userScroll.value = false;
  // 重置滚动相关状态
  isLoadingMore.value = false;
  lastScrollTop.value = 0;
  const { path, query } = route;
  const { task_id, ...newQuery } = query; //获取除id外的参数作为新query，快速入口有ip和tab参数，需要去除
  router.push({ path, query: { ...newQuery }});
};
const toHistory = async(data) => {
  try {
    images.value = [];
    loading.value = true;
    const { query, task_id, task_count, is_running } = data;
    chartTitle.value = query;
    select_task_id.value = task_id;
    select_task_count.value = task_count;
    isRunning.value = is_running;
    if (is_running) {
      type.value = 'history';
      startStream(`/openapi/test/TaskEvents?task_id=${task_id}&task_count=${task_count}`);
      loading.value = false;
      nextTick(() => handlerBottom());
      return;
    }
    const res = await (monitorApi as any).fetchListTaskLogs({
      task_id,
      count_start: task_count === 999 ? -1 : (task_count - 2 > 1 ? task_count - 2 : 1),
      count_end: task_count === 999 ? 999 : task_count,
    });
    const { sub_tasks } = res as any;
    let result = [];
    sub_tasks.forEach(v => {
      let events = parseEvents(v.events);
      events = events.map(tt => ({...tt, task_status: v.status}))
      result.push(...events);
    });
    type.value = 'history';
    chartList.value = result;
    outputList.value = chartList.value.filter(v => v?.payload?.output?.length &&  v?.payload?.output[0]?.content);
    const outputLen = outputList.value.length;
    const lastOutput = outputList.value[outputLen - 1]?.payload?.output[0]?.content || '';
    if (lastOutput.length) {
      emit('toggle', {outputStr: lastOutput, isLast: true});
    }
    loading.value = false;
    nextTick(() => handlerBottom());
  } catch (error) {
    chartList.value = [];
    loading.value = false;
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
const handlerClose = () => {
  toHome();
  emit('close');
};
const createTask = async(case_id = '') => {
  try {
    const { query, date, deep } = searchData.value;
    if(!case_id && !query && images.value.length === 0) return MessagePlugin.error('问题不能为空！');
    const { ip } = route.query;
    const userInfo = getUserStore().userInfo || {};
    const user = userInfo?.login_name || userInfo?.user?.login_name || '';
    const res = await (monitorApi as any).createMonitorAgentTask({
      query,
      user,
      ...(case_id.length === 0 ? { deep } : { deep: false }),
      ...(ip ? { ip } : {}),
      ...(images.value.length ? { files: images.value.map(v => v.file_id) } : {}),
      ...(case_id ? { case_id } : {}),
      ...(select_task_id.value ? {task_id: select_task_id.value} : {}),
      task_count: case_id ? 1 : select_task_count.value + 1,
      ...(type.value === 'home' && ip ? {
        start_time: dayjs(date[0]).format('YYYY-MM-DD HH:mm:ss'),
        end_time: dayjs(date[1]).format('YYYY-MM-DD HH:mm:ss'),
      } : {})
    });
    if (isUnmounted) return;
    const { task_id, task_count } = res as any;
    images.value.length = 0;
    if (case_id || type.value === 'home') type.value = 'new';
    select_task_id.value.length === 0 && MessagePlugin.success('创建任务成功');
    select_task_id.value = task_id;
    select_task_count.value = task_count;
    searchData.value.query = '';
    startStream(`/openapi/test/TaskEvents?task_id=${task_id}&task_count=${task_count}`);
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error));
  }
};
const loadingMore = async (data) => {
  const { task_id, task_count } = data;
  const res = await (monitorApi as any).fetchListTaskLogs({
    task_id,
    count_start: task_count - 2 > 1 ? task_count - 2 : 1,
    count_end: task_count,
  });
  const { sub_tasks } = res as any;
  let result = [];
  sub_tasks.forEach(v => {
    let events = parseEvents(v.events);
    events = events.map(tt => ({...tt, task_status: v.status}))
    result.push(...events);
  });
  chartList.value.unshift(...result);
};
// 处理键盘事件：回车发起任务，Ctrl+回车换行
const handleKeyDown = (event: KeyboardEvent, context) => {
  const { e } = context;

  // 单独按回车：发起任务
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    // 检查是否正在输入法组合中（如输入拼音）
    // isComposing 为 true 表示正在使用输入法输入，此时回车应该用于选择候选词
    if (e.isComposing) {
      return; // 保持默认行为，让输入法处理
    }

    e.preventDefault(); // 阻止默认的换行行为

    // 检查按钮是否禁用
    const isDisabled = isRunning.value ||
      (type.value === 'history' && (props.historyList as any[]).find((v: any) => v.task_id === select_task_id.value)?.is_running) ||
      (type.value === 'new' && chartList.value.findIndex(v => v?.event_type === 'stream_ended' || v?.event_type === 'task_ended') < 0);

    // 检查输入是否为空
    if (!searchData.value.query.trim()) {
      return;
    }

    // 如果按钮未禁用且有输入内容，则发起任务
    if (!isDisabled) {
      if (searchData.value.deep) {
        createTaskDeep();
        return;
      } else {
        createTask('');
      }
    }
  }
};
const createTaskDeep = () => {
  const confirmDia = DialogPlugin.confirm({
    header: '提示',
    body: () => (
      <div>
        该模式可能会使用工具远程执行命令，可能存在引发安全风险或性能损耗等不确定性风险，相关风险将由设备负责人承担，请负责人确认后操作。MCP 工具列表请参考运维文档。
      </div>
    ),
    confirmBtn: '确定',
    cancelBtn: '取消',
    onConfirm: ({ e }) => {
      confirmDia.destroy();
      createTask('');
    },
    onClose: () => {
      confirmDia.destroy();
    },
  });
};
const handlerChangeOutput = (data) => {
  const lastOutput = data[0]?.content || '';
  const index = outputList.value.findIndex(v => v.payload?.output[0]?.content === lastOutput);
  emit('toggle', {outputStr: lastOutput, isLast: index === outputList.value.length - 1});
};
const backNew = () => {
  const outputLen = outputList.value.length;
  const lastOutput = outputList.value[outputLen - 1]?.payload?.output[0]?.content || '';
  if (lastOutput.length) {
    emit('toggle', {outputStr: lastOutput, isLast: true});
  }
};
const fetchHistory = () => emit('updateHistory', keyword.value);

// 监听数据变化，如果是初次加载数据，滚动到底部
watch(() => chartList.value, (newList, oldList) => {
  // 如果是从空数据到有数据，且不是首页，滚动到底部
  if (type.value !== 'home' && (!oldList || oldList.length === 0) && newList && newList.length > 0) {
    scrollToBottomSmooth();
  }
}, { immediate: true });

watch(
  () => type.value,
  (val) => {
    if (val === 'home') emit('updateHome');
    // 切换到非首页时，滚动到底部
    if (val !== 'home' && chartList.value.length > 0) {
      nextTick(() => scrollToBottomSmooth());
    }
  }
);

watch(
  () => isRunning.value,
  (val) => emit('updateRunning', val)
);

onMounted(() => {
  nextTick(() => {
    setTimeout(() => {
      const { task_id } = route.query;
      if (task_id) toHistory({ task_id, query: '分享案例', task_count: 999, is_running: false});

    }, 300);
    setTimeout(() => {
      tableHeightStr.value = JSON.parse(JSON.stringify(tableHeight.value));
      setTimeout(() => isFirst.value = false, 50);
    }, 500);
  });
});

defineExpose({ select_task_id, select_task_count, isRunning, backNew });
</script>

<style scoped lang="less">
.monitor-chart {
  position: relative;
  width: 508px;
  height: 100%;
  background-color: #f5f6f7;
  border-radius: 8px;
  .mt8 {
    margin-top: 8px;
  }
  &-header {
    position: relative;
    width: 100%;
    height: 56px;
    padding: 0 20px;
    display: flex;
    justify-content: center;
    align-items: center;
    border-radius: 8px 8px 0 0;
    border-bottom: 2px solid #EFEFF0;
    background-color: #F5F6F7;
    &-content {
      display: flex;
      flex-direction: row;
      justify-content: center;
      align-items: center;
      color: #333;
      max-width: calc(100% - 96px);
      gap: 8px;
      p {
        font-size: 20px;
        font-weight: 600;
        max-width: calc(100% - 36px);
      }
    }
    .back, .fold {
      position: absolute;
      top: 14px;
      cursor: pointer;
    }
    .back {
      left: 20px;
    }
    .fold {
      right: 20px;
    }
  }
  &-content {
    position: relative;
    padding: 10px 20px;
    width: 100%;
    overflow: hidden;
    overflow-y: auto;

    .loading-more {
      text-align: center;
      padding: 15px 0;
      color: #666;
      font-size: 14px;
      background: linear-gradient(to bottom, #f8f9fa, transparent);
      border-bottom: 1px solid #eee;
      transition: all 0.3s ease;

      &:hover {
        background: linear-gradient(to bottom, #f0f1f2, transparent);
      }
    }

    .history-list {
      width: 100%;
      padding: 10px 20px;
      background: #fff;
      overflow: hidden;
      border-radius: 4px;
      -webkit-box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
      box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
      &-title {
        display: flex;
        flex-direction: row;
        align-items: center;
        font-size: 16px;
        font-weight: 600;
        gap: 8px;
        color: #333;
      }
      &-content {
        display: flex;
        flex-direction: column;
        // max-height: 270px;
        overflow: hidden;
        overflow-y: auto;
        .history-item {
          padding: 4px 0;
          cursor: pointer;
          .query {
            color: #0052d9;
            font-weight: 600;
            display: flex;
            flex-direction: row;
            justify-content: flex-start;
            align-items: center;
            gap: 8px;
            p {
              max-width: calc(100% - 30px);
            }
          }
          .created_at {
            margin-left: 22px;
          }
        }
        .borderBottom {
          border-bottom: 1px solid #EFEFF0;
        }
      }
    }
    .case-list {
      width: 100%;
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 8px;
      color: #333;
      margin-top: 12px;
      border-radius: 4px;
      -webkit-box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
      box-shadow: 3px 3px 8px 2px rgba(0, 0, 0, 0.06);
      p {
        width: 100%;
        background: #fff;
        padding: 10px 20px;
        cursor: pointer;
      }
    }
  }
}
.empty {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
}
</style>
