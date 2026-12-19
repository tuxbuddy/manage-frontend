<template>
  <!-- 节点准入：套用 OCM 列表页模式（统计行 + search-box + 着色状态 + 链接操作），
       保留 15s 自动刷新与封禁/解禁/踢下线逻辑。
       issue #13 增补 agent 版本漂移视图：版本分布（按版本计数）+ 漂移高亮
       （推荐 vs 落后）+ 低版本命令通道告警 + 升级入口；列表改为整机群
       客户端筛选（版本分布与版本筛选都要全量视图，服务端没有版本参数）。 -->
  <div class="page-container">
    <ToolBox tips="封禁后节点心跳与任务下发都会被拒绝；踢下线仅断开旧 TCP 连接，节点会自动重连。">
      <template #left>
        <t-button variant="outline" @click="load({ withRelease: true })">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
      </template>
      <template #right>
        <span class="agents-auto-tip">每 15 秒自动刷新</span>
      </template>
    </ToolBox>

    <div class="agents-stats">
      <div class="agents-stat">
        <div class="agents-stat__label">节点总数</div>
        <div class="agents-stat__num">{{ total }}</div>
      </div>
      <div class="agents-stat">
        <div class="agents-stat__label">已封禁</div>
        <div class="agents-stat__num" :class="{ bad: blockedCount > 0 }">{{ blockedCount }}</div>
      </div>
      <div
        class="agents-stat"
        :class="{ 'agents-stat--clickable': versionSummary.lagging > 0 }"
        @click="filterLagging"
      >
        <div class="agents-stat__label">版本落后</div>
        <div class="agents-stat__num" :class="{ warn: versionSummary.lagging > 0 }">
          {{ versionSummary.lagging }}
        </div>
      </div>
      <div class="agents-stat">
        <div class="agents-stat__label">离线判定阈值</div>
        <div class="agents-stat__num agents-stat__num--small">180 秒（agent.offline_threshold_sec）</div>
      </div>
    </div>

    <!-- 版本漂移视图（issue #13 判据 1/3）：分布计数 + 推荐参照 + 升级入口 -->
    <div class="agents-versions">
      <div class="agents-versions__head">
        <span class="agents-versions__title">Agent 版本分布</span>
        <t-button size="small" variant="outline" @click="upgradeVisible = true">升级 agent</t-button>
      </div>
      <div class="agents-versions__chips">
        <t-tag
          v-for="stat in versionSummary.stats"
          :key="stat.version"
          :theme="stat.latest ? 'success' : stat.commandChannelOk ? 'default' : 'danger'"
          variant="light"
          class="agents-version-chip"
          :class="{ 'agents-version-chip--active': versionFilter === stat.version }"
          @click="toggleVersionFilter(stat.version)"
        >
          {{ stat.version }} × {{ stat.count }}
        </t-tag>
        <span v-if="!versionSummary.stats.length" class="agents-versions__empty">
          {{ loading ? '版本统计加载中…' : '暂无版本数据' }}
        </span>
      </div>
      <div v-if="versionSummary.stats.length" class="agents-versions__meta">
        推荐版本 {{ versionSummary.recommended || '-' }}（{{ recommendedSourceText }}）；
        {{ versionSummary.lagging }} 台落后
        <template v-if="versionSummary.lowCommand">
          ，{{ versionSummary.lowCommand }} 台低于命令通道下限 {{ COMMAND_CHANNEL_MIN_VERSION }}
          （不领取命令任务，下发只会等到超时）
        </template>
        <t-link v-if="versionSummary.lagging" theme="primary" @click="versionFilter = 'lagging'">只看落后</t-link>
        <t-link v-if="versionSummary.lowCommand" theme="danger" @click="versionFilter = 'low'">只看低版本</t-link>
      </div>
    </div>

    <t-alert v-if="versionSummary.lagging > 0" theme="warning" class="agents-drift-alert">
      <template #message>
        {{ versionSummary.lagging }} 台节点 agent 版本落后（推荐 {{ versionSummary.recommended || '机群最高' }}）。
        低版本不领取命令任务（manage-service#62），命令下发会一直等到超时——建议按升级入口滚动升级。
      </template>
      <template #operation>
        <t-space size="16px">
          <t-link theme="primary" @click="upgradeVisible = true">查看升级命令</t-link>
          <t-link theme="primary" @click="filterLagging">筛选落后节点</t-link>
        </t-space>
      </template>
    </t-alert>

    <SearchBox :show-query="false">
      <t-form-item label="准入状态">
        <t-select v-model="status" style="width: 170px" @change="reload">
          <t-option value="" label="全部状态" />
          <t-option value="allowed" label="allowed（已准入）" />
          <t-option value="blocked" label="blocked（已封禁）" />
        </t-select>
      </t-form-item>
      <t-form-item label="Agent 版本">
        <t-select v-model="versionFilter" style="width: 240px" filterable @change="page = 1">
          <t-option v-for="option in versionOptions" :key="option.value" :value="option.value" :label="option.label" />
        </t-select>
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" placeholder="主机名 / IP / MAC" clearable style="width: 240px" @enter="reload" @clear="reload" />
      </t-form-item>
    </SearchBox>

    <t-table row-key="id" hover stripe :data="rows" :columns="columns" :loading="loading" :empty="'暂无节点'">
      <template #status="{ row }">
        <t-tag :theme="row.status === 'allowed' ? 'success' : 'danger'" light>
          {{ row.status === 'allowed' ? '已准入' : '已封禁' }}
        </t-tag>
      </template>
      <template #agent_version="{ row }">
        <!-- 版本可视标识（issue #13 判据 1）：低于命令通道下限红标，落后推荐版本黄标 -->
        <span class="agents-version-cell" :title="versionRowTitle(row)">
          {{ row.agent_version || '未知' }}
          <t-tag v-if="isLowCommand(row)" theme="danger" variant="light" size="small">命令通道不可用</t-tag>
          <t-tag v-else-if="isLagging(row)" theme="warning" variant="light" size="small">落后</t-tag>
        </span>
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
      v-if="total > pageSize"
      v-model="page"
      v-model:page-size="pageSize"
      :total="total"
      :page-size-options="[20, 50, 100]"
      style="margin-top: 12px; justify-content: flex-end"
    />
    <p class="manage-tip agents-load-tip">
      列表为整机群客户端筛选（最多加载 1000 台{{ fleetCapped ? '，当前已触顶，仅统计前 1000 台' : '' }}）：
      版本分布与版本筛选基于全量视图，关键字在 IP / 主机名 / MAC 上本地匹配。
    </p>

    <!-- 升级入口（issue #13 判据 3）：控制台不直接执行脚本，给可复制的一键命令 -->
    <t-dialog :visible="upgradeVisible" header="升级 Agent" :footer="false" width="720px" :close-on-overlay-click="false" @close="upgradeVisible = false">
      <div class="agents-upgrade">
        <p class="agents-upgrade__tip">
          升级脚本在 manage 仓库 <code>scripts/</code> 目录（本控制台只读不执行）：
          先 <b>inventory</b> 只读巡检 → <b>金丝雀 1 台</b>观察 → <b>批量滚动</b> → <b>verify</b> 复核；
          每台升级前会自动备份二进制与配置，可 rollback。低于 {{ COMMAND_CHANNEL_MIN_VERSION }} 的节点
          不领取命令任务，建议优先升级。
        </p>
        <pre class="agents-upgrade__pre">{{ UPGRADE_COMMAND_TEXT }}</pre>
        <div class="agents-upgrade__actions">
          <t-button theme="primary" @click="copyUpgradeCommand">复制命令</t-button>
          <t-button variant="outline" @click="upgradeVisible = false">关闭</t-button>
        </div>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { usePolling } from '@/manage/usePolling';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, type Agent } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { agentStatusOf } from '@/manage/terms';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';
import StatusText from '@/manage/components/StatusText.vue';
import {
  COMMAND_CHANNEL_MIN_VERSION,
  UNKNOWN_VERSION,
  fetchAllAgents,
  manifestLatestVersion,
  summarizeAgentVersions,
  type AgentVersionSummary,
} from '@/pages/manage/utils/agent-version';

const loading = ref(false);
const status = ref('');
const keyword = ref('');
const versionFilter = ref('');
const page = ref(1);
const pageSize = ref(20);
const fleetAgents = ref<Agent[]>([]);
const fleetCapped = ref(false);
// 升级清单（推荐版本权威来源）：拉失败按「未配置」处理，回落机群最高版本。
const releaseLatest = ref('');
const upgradeVisible = ref(false);

const versionSummary = computed<AgentVersionSummary>(() =>
  summarizeAgentVersions(fleetAgents.value, releaseLatest.value),
);
const recommendedSourceText = computed(() => {
  if (versionSummary.value.recommendedSource === 'manifest') return '控制面升级清单';
  if (versionSummary.value.recommendedSource === 'fleet') return '机群最高版本';
  return '暂无参照';
});

const blockedCount = computed(() => fleetAgents.value.filter((item) => item.status === 'blocked').length);

// ---------- 整机群客户端筛选（服务端没有版本参数，分布也要全量视图） ----------

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const filter = versionFilter.value;
  return fleetAgents.value.filter((agent) => {
    if (status.value && agent.status !== status.value) return false;
    if (kw) {
      const hit = [agent.ip, agent.hostname, agent.mac].some((field) =>
        (field || '').toLowerCase().includes(kw),
      );
      if (!hit) return false;
    }
    if (filter) {
      const version = (agent.agent_version || '').trim() || UNKNOWN_VERSION;
      const stat = versionSummary.value.stats.find((item) => item.version === version);
      if (filter === 'lagging' && !(stat && !stat.latest)) return false;
      if (filter === 'low' && !(stat && !stat.commandChannelOk)) return false;
      if (filter !== 'lagging' && filter !== 'low' && version !== filter) return false;
    }
    return true;
  });
});

const total = computed(() => filtered.value.length);

usePublishSelection(() => {
  const filter: Record<string, unknown> = { kind: '节点准入', total: total.value };
  if (status.value) filter.status = status.value;
  if (keyword.value) filter.keyword = keyword.value;
  if (versionFilter.value) filter.version = versionFilter.value;
  return filter;
});

const paged = computed(() => {
  const start = (page.value - 1) * pageSize.value;
  return filtered.value.slice(start, start + pageSize.value);
});

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'hostname', title: '主机名', width: 160 },
  { colKey: 'ip', title: 'IP', width: 140 },
  { colKey: 'mac', title: 'MAC', width: 170 },
  { colKey: 'os_display', title: '操作系统', width: 180, ellipsis: true },
  // 版本列放宽以容纳「命令通道不可用 / 落后」角标（issue #13 判据 1）。
  { colKey: 'agent_version', title: 'Agent 版本', width: 230 },
  { colKey: 'status', title: '准入', width: 100 },
  { colKey: 'online', title: '在线', width: 90 },
  { colKey: 'last_seen_display', title: '最后心跳', width: 160 },
  { colKey: 'action', title: '操作', width: 150, fixed: 'right' },
];
const rows = computed(() =>
  paged.value.map((item) => ({
    ...item,
    os_display: [item.os_family, item.os_version_id].filter(Boolean).join(' ') || item.os_name || '-',
    last_seen_display: formatTime(item.last_seen_at),
  })),
);

const versionOptions = computed(() => [
  { value: '', label: '全部版本' },
  { value: 'lagging', label: `仅落后版本（${versionSummary.value.lagging}）` },
  { value: 'low', label: `仅命令通道不可用（${versionSummary.value.lowCommand}）` },
  ...versionSummary.value.stats.map((stat) => ({
    value: stat.version,
    label: `${stat.version}（${stat.count}）`,
  })),
]);

function statOf(agent: Agent) {
  const version = (agent.agent_version || '').trim() || UNKNOWN_VERSION;
  return versionSummary.value.stats.find((item) => item.version === version);
}

function isLagging(agent: Agent): boolean {
  const stat = statOf(agent);
  return !!stat && !stat.latest;
}

function isLowCommand(agent: Agent): boolean {
  const stat = statOf(agent);
  return !!stat && !stat.commandChannelOk;
}

function versionRowTitle(agent: Agent): string {
  const current = (agent.agent_version || '').trim() || UNKNOWN_VERSION;
  const recommended = versionSummary.value.recommended || '-';
  return `当前 ${current}；推荐版本 ${recommended}；命令通道下限 ${COMMAND_CHANNEL_MIN_VERSION}（低于该版本不领取命令任务，manage-service#62）`;
}

function toggleVersionFilter(version: string) {
  versionFilter.value = versionFilter.value === version ? '' : version;
  page.value = 1;
}

// 统计卡/提示条的「只看落后」入口：没有落后节点时点击不动作。
function filterLagging() {
  if (!versionSummary.value.lagging) return;
  versionFilter.value = 'lagging';
  page.value = 1;
}

// 推荐版本 60s 节流（issue #25，与 Workbench 的版本漂移提示同节奏）：
// 15s 静默轮询只在节流窗口外重拉升级清单，不让清单接口给轮询加压。
const RELEASE_REFRESH_INTERVAL_MS = 60000;
let lastReleaseLoad = 0;

let loadInFlight = false;
let loadQueued = false;
async function load(options: { silent?: boolean; withRelease?: boolean } = {}) {
  const { silent = false, withRelease = false } = options;
  // in-flight 守卫（issue #25）：上一轮未完成时不重叠拉全量（10 段串行链），
  // 结束后补跑一轮保证最新数据不丢。
  if (loadInFlight) {
    loadQueued = true;
    return;
  }
  loadInFlight = true;
  if (!silent) loading.value = true;
  try {
    const { agents, capped } = await fetchAllAgents<Agent>((pageNo, pageSizeNo) =>
      manageApi.listAgents({ page: pageNo, page_size: pageSizeNo }),
    );
    fleetAgents.value = agents;
    fleetCapped.value = capped;
    const now = Date.now();
    if (withRelease || !releaseLatest.value || now - lastReleaseLoad >= RELEASE_REFRESH_INTERVAL_MS) {
      lastReleaseLoad = now;
      try {
        const statusData = await manageApi.releaseStatus();
        releaseLatest.value = manifestLatestVersion(statusData.manifest);
      } catch {
        // 清单未配置 / 无权限：回落机群最高版本，不打断列表。
        releaseLatest.value = '';
      }
    }
  } catch (error: any) {
    notifyError(error, '加载节点失败');
  } finally {
    loadInFlight = false;
    if (!silent) loading.value = false;
    if (loadQueued) {
      loadQueued = false;
      void load({ silent: true });
    }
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
    await load({ silent: true });
  } catch (error: any) {
    notifyError(error, '操作失败');
  }
}

async function kick(row: Agent) {
  try {
    await manageApi.kickAgent(row.id);
    MessagePlugin.success('已断开旧 TCP 连接');
    await load({ silent: true });
  } catch (error: any) {
    notifyError(error, '踢下线失败（仅超管可用）');
  }
}

// 升级命令（issue #13 判据 3）：脚本在 manage 仓库，控制台提供可复制的一键入口。
const UPGRADE_COMMAND_TEXT = `# systemd 节点滚动升级（脚本位于 manage 仓库 scripts/ 目录）
# 0. 只读巡检（不改任何东西）
bash scripts/upgrade-agent-fleet.sh inventory --hosts hosts/agent-fleet.txt
# 1. 金丝雀 1 台，观察 ≥10 分钟
bash scripts/upgrade-agent-fleet.sh upgrade --host <节点IP> --yes
bash scripts/upgrade-agent-fleet.sh verify  --host <节点IP>
# 2. 批量滚动（分批、失败继续）+ 复核
bash scripts/upgrade-agent-fleet.sh upgrade --hosts hosts/agent-fleet.txt --batch 5 --keep-going --yes
bash scripts/upgrade-agent-fleet.sh verify  --hosts hosts/agent-fleet.txt
# 3. 出问题回滚单台
bash scripts/upgrade-agent-fleet.sh rollback --host <节点IP> --backup /root/agent-upgrade-backup-<ts>

# k8s 集群（DaemonSet：逐 master 灌镜像 + 补 OCM_HOST_ROOT + rollout restart）
./scripts/rollout-agent-fleet.sh /tmp/ma-<版本>.tgz containerd <master-ip> [<master-ip> ...]`;

async function copyUpgradeCommand() {
  try {
    await navigator.clipboard.writeText(UPGRADE_COMMAND_TEXT);
    MessagePlugin.success('升级命令已复制');
  } catch {
    MessagePlugin.error('复制失败，请手动选中命令复制');
  }
}

// 15s 静默轮询（issue #25）改 usePolling：in-flight 守卫、document.hidden
// 暂停（隐藏标签页零请求）、恢复可见立即补拉、卸载清理；不再整表闪 loading。
const agentsPoller = usePolling(() => load({ silent: true }), { interval: 15000, immediate: false });

onMounted(() => {
  load({ withRelease: true });
  agentsPoller.start();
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
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 12px;

  @media (max-width: 1200px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.agents-stat {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &--clickable {
    cursor: pointer;

    &:hover {
      border-color: var(--td-warning-color);
    }
  }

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

    &.warn {
      color: #ed7b2f;
    }

    &--small {
      font-size: 14px;
      line-height: 34px;
      color: var(--td-text-color-secondary);
      font-weight: 400;
    }
  }
}

// 版本漂移面板（issue #13）
.agents-versions {
  margin-bottom: 12px;
  padding: 12px 16px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  &__title {
    font-size: 14px;
    font-weight: 600;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 6px;
  }

  &__empty {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }

  &__meta {
    color: var(--td-text-color-secondary);
    font-size: 12px;
    line-height: 1.8;

    .t-link {
      margin-left: 8px;
      font-size: 12px;
    }
  }
}

.agents-version-chip {
  cursor: pointer;

  &--active {
    outline: 2px solid var(--td-brand-color);
  }
}

.agents-drift-alert {
  margin-bottom: 12px;
}

.agents-version-cell {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.agents-load-tip {
  margin-top: 8px;
}

.agents-upgrade {
  &__tip {
    margin-bottom: 10px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
    line-height: 1.8;
  }

  &__pre {
    max-height: 320px;
    margin: 0;
    padding: 12px;
    overflow: auto;
    background: var(--td-bg-color-container-hover);
    border: 1px solid var(--td-component-border);
    border-radius: 4px;
    font-size: 12px;
    line-height: 1.7;
    white-space: pre-wrap;
    word-break: break-all;
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
}
</style>
