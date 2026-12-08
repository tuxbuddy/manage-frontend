<template>
  <t-card :bordered="false" title="运维任务">
    <template #actions>
      <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="reload">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button theme="primary" :disabled="!projectId" @click="openCreate">新建任务</t-button>
      <t-button variant="outline" :loading="loading" @click="load">刷新</t-button>
    </template>

    <div class="manage-toolbar">
      <t-select v-model="status" style="width: 160px" @change="reload">
        <t-option value="" label="全部状态" />
        <t-option value="pending" label="pending" />
        <t-option value="running" label="running" />
        <t-option value="success" label="success" />
        <t-option value="partial_success" label="partial_success" />
        <t-option value="failed" label="failed" />
        <t-option value="canceled" label="canceled" />
      </t-select>
      <t-select v-model="action" style="width: 180px" @change="reload">
        <t-option value="" label="全部动作" />
        <t-option v-for="item in actions" :key="item.value" :value="item.value" :label="item.label" />
      </t-select>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && rows.length === 0" title="暂无运维任务" />
      <t-table v-else row-key="id" hover stripe :data="rows" :columns="columns">
        <template #status="{ row }">
          <t-tag :theme="statusTheme(row.status)" variant="light">{{ row.status }}</t-tag>
        </template>
        <template #action="{ row }">
          <t-space size="small">
            <t-button variant="text" size="small" @click="openDetail(row)">详情</t-button>
            <t-button v-if="['pending', 'running'].includes(row.status)" variant="text" size="small" theme="danger" @click="cancel(row)">取消</t-button>
            <t-button v-if="['failed', 'partial_success', 'canceled'].includes(row.status)" variant="text" size="small" @click="retry(row)">重试</t-button>
          </t-space>
        </template>
      </t-table>
    </t-loading>
    <div v-if="total > 0" class="manage-pager">
      <t-pagination v-model="page" v-model:pageSize="pageSize" :total="total" @change="load" />
    </div>
  </t-card>

  <t-dialog v-model:visible="createVisible" header="新建运维任务" :footer="false" width="720px">
    <t-form :data="form" label-align="top" @submit="submitCreate">
      <t-form-item label="动作">
        <t-select v-model="form.action">
          <t-option v-for="item in actions" :key="item.value" :value="item.value" :label="item.label" />
        </t-select>
      </t-form-item>
      <t-form-item label="目标节点">
        <t-select v-model="form.agent_ids" multiple filterable clearable>
          <t-option v-for="agent in agents" :key="agent.id" :value="agent.id"
            :label="`${agent.hostname || agent.ip}（${agent.ip}）`" />
        </t-select>
      </t-form-item>
      <t-form-item label="载荷 JSON">
        <t-textarea v-model="form.payload" :autosize="{ minRows: 6, maxRows: 14 }"
          placeholder='例如 restart: {"reason":"maintenance"}；config_push: {"files":[{"path":"/etc/x.conf","content":"..."}]}' />
      </t-form-item>
      <p class="manage-tip">agent 需开启 control_plane.enable_ops；升级/重启/包安装还分别需要 allow_upgrade / allow_restart / allow_package_install。</p>
      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="createVisible = false">取消</t-button>
        <t-button theme="primary" type="submit" :loading="creating">下发</t-button>
      </div>
    </t-form>
  </t-dialog>

  <t-drawer v-model:visible="detailVisible" :header="`任务详情 · #${detail?.id || ''}`" size="760px" :footer="false">
    <t-loading :loading="detailLoading">
      <template v-if="detail">
        <p class="manage-tip">{{ detail.action }} · {{ detail.status }} · {{ detail.summary }}</p>
        <pre class="manage-code">{{ JSON.stringify(detail.payload, null, 2) }}</pre>
        <t-table row-key="id" size="small" :data="detail.targets || []" :columns="targetColumns">
          <template #target_status="{ row }">
            <t-tag :theme="statusTheme(row.status)" variant="light">{{ row.status }}</t-tag>
          </template>
          <template #result="{ row }">
            <pre class="manage-code manage-result">{{ JSON.stringify(row.result || {}, null, 2) }}</pre>
          </template>
        </t-table>
      </template>
    </t-loading>
  </t-drawer>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, opsApi, type Agent, type OpsTask, type Project } from '@/manage/api';
import { formatTime } from '@/manage/format';

const actions = [
  { value: 'upgrade', label: '升级（upgrade）' },
  { value: 'config_push', label: '配置下发（config_push）' },
  { value: 'config_fetch', label: '配置回取（config_fetch）' },
  { value: 'restart', label: '重启（restart）' },
  { value: 'run_artifact', label: '物料执行（run_artifact）' },
  { value: 'package_install', label: '包安装（package_install）' },
];

const projects = ref<Project[]>([]);
const projectId = ref(0);
const agents = ref<Agent[]>([]);
const rows = ref<OpsTask[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const status = ref('');
const action = ref('');
const loading = ref(false);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'action', title: '动作', width: 150 },
  { colKey: 'status', title: '状态', width: 140 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'creator_name', title: '创建人', width: 110 },
  { colKey: 'created_display', title: '创建时间', width: 170 },
  { colKey: 'action_op', title: '操作', width: 150 },
];
const tableRows = computed(() =>
  rows.value.map((row) => ({ ...row, created_display: formatTime(row.created_at), action_op: '' })),
);
const targetColumns = [
  { colKey: 'agent_id', title: '节点 ID', width: 90 },
  { colKey: 'hostname', title: '主机名', width: 150 },
  { colKey: 'target_status', title: '状态', width: 120 },
  { colKey: 'message', title: '消息', width: 180, ellipsis: true },
  { colKey: 'result', title: '结果', ellipsis: true },
];

function statusTheme(value: string) {
  if (value === 'success') return 'success';
  if (value === 'failed' || value === 'timeout' || value === 'canceled') return 'danger';
  if (value === 'partial_success') return 'warning';
  if (value === 'running' || value === 'sent') return 'primary';
  return 'default';
}

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  if (!projectId.value && projects.value.length) projectId.value = projects.value[0].id;
}
async function loadAgents() {
  const data = await manageApi.listAgents({ page: 1, page_size: 200 });
  agents.value = data.list || [];
}
async function load() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await opsApi.list(projectId.value, {
      page: page.value, page_size: pageSize.value,
      status: status.value || undefined, action: action.value || undefined,
    });
    rows.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载任务失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

const createVisible = ref(false);
const creating = ref(false);
const form = reactive({ action: 'restart', agent_ids: [] as number[], payload: '{"reason":"manual"}' });
function openCreate() {
  form.action = 'restart';
  form.agent_ids = [];
  form.payload = '{"reason":"manual"}';
  createVisible.value = true;
}
async function submitCreate() {
  creating.value = true;
  try {
    let payload: Record<string, unknown> = {};
    if (form.payload.trim()) payload = JSON.parse(form.payload);
    await opsApi.create(projectId.value, { action: form.action, agent_ids: form.agent_ids, payload });
    MessagePlugin.success('任务已下发');
    createVisible.value = false;
    await load();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下发失败');
  } finally {
    creating.value = false;
  }
}

const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<OpsTask | null>(null);
async function openDetail(row: OpsTask) {
  detailVisible.value = true;
  detailLoading.value = true;
  try {
    const data = await opsApi.get(row.id);
    detail.value = data.task;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载详情失败');
  } finally {
    detailLoading.value = false;
  }
}
async function cancel(row: OpsTask) {
  try {
    await opsApi.cancel(row.id);
    MessagePlugin.success('已取消');
    await load();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '取消失败');
  }
}
async function retry(row: OpsTask) {
  try {
    await opsApi.retry(row.id);
    MessagePlugin.success('已重试');
    await load();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '重试失败');
  }
}

onMounted(async () => {
  try {
    await loadProjects();
    await Promise.all([loadAgents(), load()]);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>

<style scoped>
.manage-result {
  max-height: 160px;
  overflow: auto;
  margin: 0;
}
</style>