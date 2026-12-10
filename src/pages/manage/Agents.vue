<template>
  <!-- 节点准入：套用 OCM 列表页模式（统计行 + search-box + 着色状态 + 链接操作），
       保留 15s 自动刷新与封禁/解禁/踢下线逻辑。 -->
  <div class="page-container">
    <ToolBox tips="封禁后节点心跳与任务下发都会被拒绝；踢下线仅断开旧 TCP 连接，节点会自动重连。">
      <template #left>
        <t-button variant="outline" @click="load">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
      </template>
      <template #right>
        <span class="agents-auto-tip">每 15 秒自动刷新</span>
      </template>
    </ToolBox>

    <SearchBox :show-query="false">
      <t-form-item label="准入状态">
        <t-select v-model="status" style="width: 170px" @change="reload">
          <t-option value="" label="全部状态" />
          <t-option value="allowed" label="allowed（已准入）" />
          <t-option value="blocked" label="blocked（已封禁）" />
        </t-select>
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" placeholder="主机名 / IP / MAC" clearable style="width: 240px" @enter="reload" @clear="reload" />
      </t-form-item>
    </SearchBox>

    <div class="agents-stats">
      <div class="agents-stat">
        <div class="agents-stat__label">节点总数</div>
        <div class="agents-stat__num">{{ total }}</div>
      </div>
      <div class="agents-stat">
        <div class="agents-stat__label">已封禁</div>
        <div class="agents-stat__num" :class="{ bad: blockedCount > 0 }">{{ blockedCount }}</div>
      </div>
      <div class="agents-stat">
        <div class="agents-stat__label">离线判定阈值</div>
        <div class="agents-stat__num agents-stat__num--small">180 秒（agent.offline_threshold_sec）</div>
      </div>
    </div>

    <t-table row-key="id" hover stripe :data="rows" :columns="columns" :loading="loading" :empty="'暂无节点'">
      <template #status="{ row }">
        <t-tag :theme="row.status === 'allowed' ? 'success' : 'danger'" light>
          {{ row.status === 'allowed' ? '已准入' : '已封禁' }}
        </t-tag>
      </template>
      <template #online="{ row }">
        <StatusText :status="agentStatusOf(row)" />
      </template>
      <template #last_seen_display="{ row }">{{ formatTime(row.last_seen_at, 'm') }}</template>
      <template #action="{ row }">
        <t-space size="8px" separator="|">
          <t-link v-if="row.status === 'allowed'" theme="danger" @click="changeStatus(row, 'blocked')">封禁</t-link>
          <t-link v-else theme="primary" @click="changeStatus(row, 'allowed')">解禁</t-link>
          <t-link v-if="row.online === 'online'" theme="warning" @click="kick(row)">踢下线</t-link>
        </t-space>
      </template>
    </t-table>
    <t-pagination
      v-if="total > 0"
      v-model="page"
      v-model:page-size="pageSize"
      :total="total"
      style="margin-top: 12px; justify-content: flex-end"
      @change="load"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { usePublishSelection } from '@/manage/pageContext';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, type Agent } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { agentStatusOf } from '@/manage/terms';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import StatusText from '@/manage/components/StatusText.vue';

const loading = ref(false);
const status = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<Agent[]>([]);

usePublishSelection(() => {
  const filter: Record<string, unknown> = { kind: '节点准入', total: total.value };
  if (status.value) filter.status = status.value;
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});

const blockedCount = computed(() => list.value.filter((item) => item.status === 'blocked').length);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'hostname', title: '主机名', width: 160 },
  { colKey: 'ip', title: 'IP', width: 140 },
  { colKey: 'mac', title: 'MAC', width: 170 },
  { colKey: 'os_display', title: '操作系统', width: 180, ellipsis: true },
  { colKey: 'agent_version', title: 'Agent 版本', width: 110 },
  { colKey: 'status', title: '准入', width: 100 },
  { colKey: 'online', title: '在线', width: 90 },
  { colKey: 'last_seen_display', title: '最后心跳', width: 160 },
  { colKey: 'action', title: '操作', width: 150, fixed: 'right' },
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
@import '@/manage/style/page';

.agents-auto-tip {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.agents-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 12px;
}

.agents-stat {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__label {
    margin-bottom: 4px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__num {
    font-size: 26px;
    font-weight: 600;

    &.bad {
      color: #d54941;
    }

    &--small {
      font-size: 14px;
      line-height: 34px;
      color: var(--td-text-color-secondary);
      font-weight: 400;
    }
  }
}
</style>
