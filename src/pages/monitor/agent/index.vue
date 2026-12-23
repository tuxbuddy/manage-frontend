<template>
  <t-drawer
    placement="left"
    class="monitor-agent-drawer"
    :class="{ 'monitor-agent-drawer--progress': progressVisible }"
    attach="#ipDetailRef"
    :visible="props.visible"
    :destroyOnClose="true"
    :size="agentSize"
    :mode="mode"
    :show-overlay="false"
    :closeOnOverlayClick="false"
    :closeBtn="false"
    :header="false"
    :footer="false"
    :preventScrollThrough="true"
    @close="emit('close')"
  >
    <div class="monitor-agent">
      <monitor-chart
        ref="chartRef"
        :progressVisible="progressVisible"
        :casesList="casesList"
        :historyList="historyList"
        @updateHome="updateHome"
        @updateRunning="updateRunning"
        @updateHistory="updateHistory"
        @toggle="toggleVisible"
        @close="emit('close')"
      />
      <monitor-progress
        v-if="progressVisible"
        :visible="progressVisible"
        :isLastOutput="isLastOutput"
        :output="output"
        :canShare="canShare"
        @share="handlerShare"
        @backNew="backNew"
      />
    </div>
  </t-drawer>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { monitorApi } from "@/service/index";
import { getUserStore } from '@/store/modules/user';
import { MessagePlugin } from 'tdesign-vue-next';
import MonitorChart from './components/chart.vue';
import MonitorProgress from './components/progress.vue';
import useClipboard from 'vue-clipboard3';

defineOptions({ name: 'MonitorAgentPage' });

const { toClipboard } = useClipboard(); // 直接引入
const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
});
const emit = defineEmits(['close']);
const route = useRoute();
const chartRef = ref(null);
const agentSize = ref('540px');
const mode = ref('push');
const progressVisible = ref(false);
const output = ref(''); // 经典案例列表
const isLastOutput = ref(true); // 经典案例列表
const casesList = ref([]); // 经典案例列表
const historyList = ref([]); // 历史记录列表
const canShare = ref(true);

// 获取经典案例
const getListCases = async() => {
  try {
    const { ip } = route.query;
    const { cases = [] } = await monitorApi.fetchListCases({by_ip: !!ip });
    casesList.value = cases;
  } catch (error) {
    casesList.value = [];
    MessagePlugin.error(error.msg || '');
  }
};
watch(
  () => progressVisible.value,
  (val) => {
    if (val) {
      const { isRunning } = chartRef.value;
      const { task_id } = route.query;
      canShare.value =!isRunning && !task_id;
    }
  },
);
const updateRunning = (val) => {
  const { task_id } = route.query;
  canShare.value =!val && !task_id;
};
// 获取历史任务
const getHistoryTasks = async(keyword = '') => {
  try {
    const { ip } = route.query;
    const userInfo = getUserStore().userInfo || {};
    const user = userInfo?.login_name || userInfo?.user?.login_name || '';
    const { tasks = [] } = await monitorApi.fetchHistoryTasks({
      user,
      keyword,
      ...(ip ? {ip} : {}),
    });
    historyList.value = tasks;
  } catch (error) {
    historyList.value = [];
    MessagePlugin.error(error.msg || '');
  }
};
const updateHistory = (val) => getHistoryTasks(val);
const updateHome = async() => {
  await getListCases();
  getHistoryTasks();
};
const toggleVisible = (val) => {
  const { outputStr, isLast } = val;
  isLastOutput.value = isLast;
  progressVisible.value = !!outputStr.length;
  mode.value = outputStr ? 'overlay' : 'push';
  output.value = outputStr.length ? outputStr : '';
  agentSize.value = outputStr ? '58vw' : '540px';
};

const resizeHandler = () => {
  agentSize.value = progressVisible.value ? '58vw' : '540px';
};
const handlerShare = () => {
  if (chartRef.value) {
    const { select_task_id } = chartRef.value;
    const { ip } = route.query;
    const task_id = select_task_id || '';
    if (task_id) {
      const result = `${window.location.href}${ip || window.location.href.includes('?') ? '&' : '?'}task_id=${task_id}`;
      toClipboard(result).then(() => {
        MessagePlugin.success('复制成功');
      }).catch(() => {
        MessagePlugin.error('复制失败');
      }); // 调用库方法
    }
  }
};
const backNew = () => {
  if (chartRef.value) {
    chartRef.value.backNew();
  }
};

watch(
  () => props.visible,
  (val) => { if (val) updateHome(); },
  { immediate: true }
);

onMounted(() => window.addEventListener('resize', resizeHandler));
onBeforeUnmount(() => window.removeEventListener('resize', resizeHandler));
</script>

<style scoped lang="less">
.monitor-agent-drawer {
  position: relative;
  .monitor-agent {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: row;
    gap: 16px;
  }

}
:global(.monitor-agent-drawer .t-drawer__content-wrapper) {
  background: #ededed;
  height: calc(100vh - 56px);
  margin-top: 56px;
}
:global(.monitor-agent-drawer--progress .t-drawer__content-wrapper) {
  min-width: 1064px;
}
</style>
