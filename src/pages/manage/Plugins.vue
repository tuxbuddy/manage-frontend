<template>
  <div class="page-container">
    <ToolBox>
      <template #left>
        <span class="plugins-title">插件管理</span>
        <t-button variant="outline" :loading="loading" @click="load">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
        <t-button theme="primary" :disabled="!agentId" :loading="refreshing" @click="refreshAgent">
          刷新选中节点清单
        </t-button>
        <t-button variant="outline" :disabled="!agentId" @click="openInstall">
          <template #icon><t-icon name="add" /></template>
          安装插件
        </t-button>
      </template>
    </ToolBox>

    <t-alert
      theme="info"
      message="插件状态来自 agent 周期上报的清单；启用/禁用/运行需要 agent 开启 control_plane.enable_ops 与 allow_plugin_management，并通过运维任务下发。"
    />

    <div class="plugins-stats">
      <div class="plugins-stat"><div class="plugins-stat__label">插件条目</div><div class="plugins-stat__num">{{ filtered.length }}</div></div>
      <div class="plugins-stat"><div class="plugins-stat__label">运行中</div><div class="plugins-stat__num ok">{{ runningCount }}</div></div>
      <div class="plugins-stat"><div class="plugins-stat__label">启用</div><div class="plugins-stat__num">{{ enabledCount }}</div></div>
      <div class="plugins-stat"><div class="plugins-stat__label">失败</div><div class="plugins-stat__num" :class="{ bad: failedCount > 0 }">{{ failedCount }}</div></div>
    </div>

    <SearchBox :show-query="false">
      <t-form-item label="节点">
        <t-select v-model="agentId" style="width: 260px" clearable placeholder="全部节点" @change="applyFilter">
          <t-option v-for="agent in agents" :key="agent.id" :value="agent.id"
            :label="`${agent.hostname || agent.ip}（${agent.ip}）`" />
        </t-select>
      </t-form-item>
      <t-form-item label="状态">
        <t-select v-model="statusFilter" style="width: 150px" clearable placeholder="全部" @change="applyFilter">
          <t-option value="running" label="运行中" />
          <t-option value="idle" label="空闲" />
          <t-option value="failed" label="失败" />
          <t-option value="disabled" label="已禁用" />
          <t-option value="installed" label="仅安装" />
        </t-select>
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" placeholder="插件名 / 节点" clearable style="width: 220px" @enter="applyFilter" @clear="applyFilter" />
      </t-form-item>
    </SearchBox>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && filtered.length === 0"
        title="暂无插件数据（节点需开启 control_plane.enable_inventory）" />
      <t-table v-else row-key="row_key" size="small" :data="filtered" :columns="columns">
        <template #agent="{ row }">
          <div>{{ row.hostname || '-' }}</div>
          <div class="plugin-muted">{{ row.ip }}</div>
        </template>
        <template #plugin="{ row }">
          <div>{{ row.name }}</div>
          <div class="plugin-muted">{{ row.description || row.version || '-' }}</div>
        </template>
        <template #status="{ row }">
          <t-tag :theme="statusTheme(row.status)" variant="light">{{ statusLabel(row.status) }}</t-tag>
        </template>
        <template #enabled="{ row }">
          <t-tag :theme="row.enabled ? 'success' : 'default'" variant="outline">
            {{ row.enabled ? '启用' : '禁用' }}
          </t-tag>
        </template>
        <template #last_run="{ row }">
          <div>{{ formatTime(row.last_run_at) }}</div>
          <div v-if="row.last_exit_code !== undefined && row.last_exit_code !== null" class="plugin-muted">
            退出码 {{ row.last_exit_code }}
          </div>
        </template>
        <template #last_message="{ row }">
          <span class="plugin-muted" :title="row.last_message || ''">{{ pluginResultLabel(row.last_message) }}</span>
        </template>
        <template #action="{ row }">
          <t-space size="small">
            <t-button variant="text" size="small" @click="act(row, 'run')">运行</t-button>
            <t-button v-if="row.running" variant="text" size="small" @click="act(row, 'stop')">停止</t-button>
            <t-button v-if="row.enabled" variant="text" size="small" theme="warning" @click="act(row, 'disable')">
              禁用
            </t-button>
            <t-button v-else variant="text" size="small" theme="success" @click="act(row, 'enable')">启用</t-button>
            <t-button variant="text" size="small" theme="danger" @click="uninstall(row)">卸载</t-button>
          </t-space>
        </template>
      </t-table>
    </t-loading>

    <t-dialog v-model:visible="installVisible" header="安装插件" :footer="false" width="680px">
      <p class="manage-tip">
        artifact 为插件可执行文件；YAML 中的 name 会被覆盖为插件名，exec_path 会指向 agent 下载后的绝对路径。
        安装成功后 agent 会重启以加载插件。
      </p>
      <t-form :data="installForm" label-align="top" @submit="submitInstall">
        <div class="manage-form-grid">
          <t-form-item label="插件名">
            <t-input v-model="installForm.plugin" placeholder="sysinfo-collector" />
          </t-form-item>
          <t-form-item label="物料">
            <t-select v-model="installForm.artifact_id" filterable placeholder="选择 artifact">
              <t-option v-for="artifact in artifacts" :key="artifact.id" :value="artifact.id"
                :label="`${artifact.name}（${artifact.filename}）`" />
            </t-select>
          </t-form-item>
          <t-form-item label="文件名（可选）">
            <t-input v-model="installForm.filename" placeholder="留空使用 artifact 文件名" />
          </t-form-item>
          <t-form-item label="安装后启用">
            <t-switch v-model="installForm.enable" />
          </t-form-item>
        </div>
        <t-form-item label="插件 YAML">
          <t-textarea v-model="installForm.config" :autosize="{ minRows: 6, maxRows: 14 }"
            placeholder="name: sysinfo-collector&#10;cron: '0 */5 * * * *'&#10;timeout: 60" />
        </t-form-item>
        <div class="manage-dialog-actions">
          <t-button variant="outline" @click="installVisible = false">取消</t-button>
          <t-button theme="primary" type="submit" :loading="installing">安装</t-button>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  artifactApi,
  instanceApi,
  manageApi,
  opsApi,
  type Agent,
  type Artifact,
  type OpsTask,
  type ProjectPlugin,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { pluginResultLabel } from '@/pages/manage/utils/ops-labels';
import { fetchAllPages } from '@/manage/fetchAll';
import { useProjectScope } from '@/manage/projectScope';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

const { projectId, bindScope } = useProjectScope();
const agents = ref<Agent[]>([]);
const agentId = ref<number>();
const statusFilter = ref('');
const keyword = ref('');
const rows = ref<ProjectPlugin[]>([]);

usePublishSelection(() => {
  const filter: Record<string, unknown> = { kind: '插件列表', count: rows.value.length };
  if (agentId.value) filter.agent_id = agentId.value;
  if (statusFilter.value) filter.status = statusFilter.value;
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});
const loading = ref(false);
const refreshing = ref(false);
const installVisible = ref(false);
const installing = ref(false);
const artifacts = ref<Artifact[]>([]);
const installForm = reactive({
  plugin: '', artifact_id: 0, filename: '', enable: true,
  config: "name: sysinfo-collector\ncron: '0 */5 * * * *'\ntimeout: 60\n",
});

// 控制面错误是英文，界面按码表翻译；未收录的原样透出，便于排查。
const ERROR_TEXT: Record<string, string> = {
  'invalid plugin name': '插件名不合法（字母或数字开头，只能包含字母、数字、点、下划线、短横线，最长 64 位）',
  'plugin name is too long': '插件名过长（最长 128 位）',
  'plugin is required': '请填写插件名',
  'plugin (YAML) is required': '请填写插件 YAML',
  'config (YAML) is required': '请填写插件 YAML',
  'config (YAML) is invalid': '插件 YAML 格式错误',
  'config (YAML) must be a mapping': '插件 YAML 必须是键值映射（key: value）',
  'config (YAML) is too large': '插件 YAML 过大（上限 64KB）',
  'artifact_id is required': '请选择物料',
  'unsupported plugin action': '不支持的插件操作',
  'agent is not assigned to a project': '该节点未归入任何项目',
  'project admin required': '需要项目管理员权限',
};
const pluginNamePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function errorText(error: any, fallback: string): string {
  const raw = String(error?.message || '').trim();
  return ERROR_TEXT[raw] || raw || fallback;
}

const columns = [
  { colKey: 'agent', title: '节点', width: 170 },
  { colKey: 'plugin', title: '插件', width: 180 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'enabled', title: '启用', width: 80 },
  { colKey: 'cron', title: '调度', width: 150 },
  { colKey: 'last_run', title: '最近运行', width: 160 },
  { colKey: 'last_message', title: '最近结果', ellipsis: true },
  { colKey: 'action', title: '操作', width: 190 },
];

const filtered = computed(() =>
  rows.value.filter((row) => {
    if (agentId.value && row.agent_id !== agentId.value) return false;
    if (statusFilter.value && row.status !== statusFilter.value) return false;
    if (keyword.value.trim()) {
      const kw = keyword.value.trim().toLowerCase();
      const text = `${row.name} ${row.hostname} ${row.ip}`.toLowerCase();
      if (!text.includes(kw)) return false;
    }
    return true;
  }),
);
const runningCount = computed(() => filtered.value.filter((row) => row.running).length);
const enabledCount = computed(() => filtered.value.filter((row) => row.enabled).length);
const failedCount = computed(() => filtered.value.filter((row) => row.status === 'failed').length);

function statusTheme(status: string) {
  switch (status) {
    case 'running': return 'success';
    case 'failed': return 'danger';
    case 'disabled': return 'default';
    case 'idle': return 'primary';
    default: return 'warning';
  }
}
function statusLabel(status: string) {
  switch (status) {
    case 'running': return '运行中';
    case 'idle': return '空闲';
    case 'failed': return '失败';
    case 'disabled': return '已禁用';
    case 'installed': return '仅安装';
    default: return status || '-';
  }
}
function applyFilter() {
  // computed 已处理筛选；此处仅保留事件入口，便于后续扩展服务端筛选。
}

async function loadAgents() {
  // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:500 静默截断。
  const result = await fetchAllPages((page, pageSize) =>
    manageApi.listAgents({ page, page_size: pageSize }),
  );
  agents.value = result.items;
  if (result.capped) MessagePlugin.warning(`节点超过 ${result.items.length} 台，主机下拉仅显示前 ${result.items.length} 台`);
}
async function load() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await instanceApi.projectPlugins(projectId.value);
    rows.value = (data.list || []).map((row) => ({
      ...row,
      row_key: `${row.agent_id}-${row.name}`,
    }));
  } catch (error: any) {
    notifyError(error, '加载插件失败', ERROR_TEXT);
  } finally {
    loading.value = false;
  }
}

const terminalStatuses = ['success', 'failed', 'partial_success', 'canceled'];

// 卸载取消（issue #25）：离开页面后等待循环最多再跑 40s 并触发一次全量刷新，
// 置位后 wait/收尾立即放弃。
let taskWaitAborted = false;
onBeforeUnmount(() => {
  taskWaitAborted = true;
});

async function waitForTask(task?: OpsTask): Promise<OpsTask | null> {
  if (!task?.id) return null;
  // agent 默认 10s 轮询一次运维任务；最多等 40s。
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (taskWaitAborted) return null;
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (taskWaitAborted) return null;
    try {
      const data = await opsApi.get(task.id);
      if (terminalStatuses.includes(data.task.status)) return data.task;
    } catch {
      // 轮询失败继续重试，最终由超时兜底。
    }
  }
  return null;
}

async function finishAction(task?: OpsTask) {
  const done = await waitForTask(task);
  // 离开页面后不再触发全量刷新
  if (taskWaitAborted) return;
  if (done?.status === 'failed') {
    MessagePlugin.warning(`任务 #${done.id} 执行失败，请查看运维任务详情`);
  } else if (done) {
    MessagePlugin.success(`任务 #${done.id} 已完成`);
  } else {
    MessagePlugin.info(`任务 #${task?.id || ''} 仍在执行，稍后刷新`);
  }
  await load();
}

async function refreshAgent() {
  if (!agentId.value) return;
  refreshing.value = true;
  try {
    const data = await instanceApi.pluginAction(agentId.value, '', 'list');
    MessagePlugin.info(`已下发清单刷新任务 #${data.task?.id || ''}`);
    await finishAction(data.task);
  } catch (error: any) {
    notifyError(error, '下发失败', ERROR_TEXT);
  } finally {
    refreshing.value = false;
  }
}

async function openInstall() {
  try {
    // 物料下发要整机群可选项，同样按 100/页取全量（issue #24）。
    const result = await fetchAllPages((page, pageSize) =>
      artifactApi.list({ page, page_size: pageSize }),
    );
    artifacts.value = result.items;
    installVisible.value = true;
  } catch (error: any) {
    notifyError(error, '加载物料失败', ERROR_TEXT);
  }
}

async function submitInstall() {
  if (!agentId.value || !installForm.plugin.trim() || !installForm.artifact_id) {
    MessagePlugin.warning('请选择节点、填写插件名并选择物料');
    return;
  }
  if (!pluginNamePattern.test(installForm.plugin.trim())) {
    MessagePlugin.warning('插件名不合法：字母或数字开头，只能包含字母、数字、点、下划线、短横线，最长 64 位');
    return;
  }
  installing.value = true;
  try {
    const data = await instanceApi.pluginAction(agentId.value, installForm.plugin.trim(), 'install', {
      artifact_id: installForm.artifact_id,
      filename: installForm.filename.trim() || undefined,
      config: installForm.config,
      enable: installForm.enable,
    });
    MessagePlugin.info(`已下发安装任务 #${data.task?.id || ''}，agent 将重启加载插件`);
    installVisible.value = false;
    await finishAction(data.task);
  } catch (error: any) {
    notifyError(error, '安装失败', ERROR_TEXT);
  } finally {
    installing.value = false;
  }
}

function uninstall(row: ProjectPlugin) {
  const dialog = DialogPlugin.confirm({
    header: '卸载插件',
    body: `确认从「${row.hostname || row.ip}」卸载插件「${row.name}」？将删除插件 YAML 与受管二进制。`,
    onConfirm: async () => {
      try {
        const data = await instanceApi.pluginAction(row.agent_id, row.name, 'uninstall');
        MessagePlugin.info(`已下发卸载任务 #${data.task?.id || ''}`);
        // 先关弹窗再轮询：waitForTask 最长等 40s，弹窗开着会一直挡住整页操作。
        dialog.hide();
        await finishAction(data.task);
      } catch (error: any) {
        dialog.hide();
        notifyError(error, '卸载失败', ERROR_TEXT);
      }
    },
  });
}

function act(row: ProjectPlugin, action: string) {
  const labels: Record<string, string> = {
    run: '立即运行', stop: '停止', enable: '启用', disable: '禁用',
  };
  const dialog = DialogPlugin.confirm({
    header: `${labels[action] || action}插件`,
    body: `确认对「${row.hostname || row.ip}」上的插件「${row.name}」执行${labels[action] || action}？`,
    onConfirm: async () => {
      try {
        const data = await instanceApi.pluginAction(row.agent_id, row.name, action);
        MessagePlugin.info(`已下发运维任务 #${data.task?.id || ''}`);
        dialog.hide();
        await finishAction(data.task);
      } catch (error: any) {
        dialog.hide();
        notifyError(error, '下发失败', ERROR_TEXT);
      }
    },
  });
}

onMounted(async () => {
  try {
    await bindScope();
    await Promise.all([loadAgents()]);
    await load();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.plugins-title {
  font-size: 18px;
  font-weight: 600;
}

.plugins-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 12px;
}

.plugins-stat {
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

    &.ok {
      color: #008858;
    }

    &.bad {
      color: #d54941;
    }
  }
}

.plugin-muted {
  color: #8a8a8a;
  font-size: 12px;
}
</style>