<template>
  <t-card :bordered="false" title="受管节点">
    <template #actions>
      <t-button variant="outline" :loading="loading" @click="load">刷新</t-button>
    </template>

    <div class="manage-toolbar">
      <t-select v-model="status" style="width: 160px" @change="reload">
        <t-option value="" label="全部状态" />
        <t-option value="allowed" label="allowed（已准入）" />
        <t-option value="blocked" label="blocked（已封禁）" />
      </t-select>
      <t-input v-model="keyword" placeholder="主机名 / IP / MAC" clearable style="width: 240px" @enter="reload" />
      <t-button variant="outline" @click="reload">查询</t-button>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="暂无节点" />
      <t-table v-else row-key="id" hover stripe :data="rows" :columns="columns">
        <template #status="{ row }">
          <t-tag :theme="row.status === 'allowed' ? 'success' : 'danger'">{{ row.status }}</t-tag>
        </template>
        <template #online="{ row }">
          <t-tag :theme="row.online === 'online' ? 'success' : 'default'" variant="light">
            {{ row.online === 'online' ? '在线' : '离线' }}
          </t-tag>
        </template>
        <template #action="{ row }">
          <t-space size="small">
            <t-button
              v-if="row.status === 'allowed'"
              variant="text"
              size="small"
              theme="danger"
              @click="changeStatus(row, 'blocked')"
            >
              封禁
            </t-button>
            <t-button v-else variant="text" size="small" @click="changeStatus(row, 'allowed')">解禁</t-button>
            <t-button v-if="row.online === 'online'" variant="text" size="small" @click="kick(row)">踢下线</t-button>
          </t-space>
        </template>
      </t-table>
    </t-loading>

    <div v-if="total > 0" class="manage-pager">
      <t-pagination v-model="page" v-model:pageSize="pageSize" :total="total" @change="load" />
    </div>
    <p class="manage-tip">列表每 15 秒自动刷新；离线判定阈值由服务端 agent.offline_threshold_sec 控制（默认 180 秒）。</p>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, type Agent } from '@/manage/api';
import { formatTime } from '@/manage/format';

const loading = ref(false);
const status = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<Agent[]>([]);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'hostname', title: '主机名', width: 150 },
  { colKey: 'ip', title: 'IP', width: 130 },
  { colKey: 'mac', title: 'MAC', width: 160 },
  { colKey: 'os_display', title: '操作系统', width: 170 },
  { colKey: 'agent_version', title: 'Agent 版本', width: 110 },
  { colKey: 'status', title: '准入', width: 100 },
  { colKey: 'online', title: '在线', width: 90 },
  { colKey: 'last_seen_display', title: '最后心跳', width: 170 },
  { colKey: 'action', title: '操作', width: 170 },
];
const rows = computed(() =>
  list.value.map((item) => ({
    ...item,
    os_display: [item.os_family, item.os_version_id].filter(Boolean).join(' ') || item.os_name || '-',
    last_seen_display: formatTime(item.last_seen_at),
  })),
);

async function load() {
  loading.value = true;
  try {
    const data = await manageApi.listAgents({
      page: page.value,
      page_size: pageSize.value,
      status: status.value || undefined,
      keyword: keyword.value || undefined,
    });
    list.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载节点失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

async function changeStatus(row: Agent, next: 'allowed' | 'blocked') {
  try {
    await manageApi.updateAgentStatus(row.id, next);
    MessagePlugin.success(next === 'blocked' ? '节点已封禁' : '节点已解禁');
    await load();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '操作失败');
  }
}

async function kick(row: Agent) {
  try {
    await manageApi.kickAgent(row.id);
    MessagePlugin.success('已断开旧 TCP 连接');
    await load();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '踢下线失败（仅超管可用）');
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  load();
  timer = setInterval(load, 15000);
});
onUnmounted(() => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
});
</script>

<style lang="less" scoped>
.manage-toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}
.manage-pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
.manage-tip {
  margin: 12px 0 0;
  color: #999;
  font-size: 12px;
}
</style>