<template>
  <div class="page-container">
    <ToolBox @create="openCreate">
      <template #left>
        <span class="ops-title">运维任务</span>
        <el-button type="primary" @click="openCreate">
          <template #icon><MIcon name="add"/></template>
          新建任务
        </el-button>
        <el-button plain :loading="loading" @click="load">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
        <el-button plain type="danger" @click="cleanupTasks">
          <template #icon><MIcon name="delete"/></template>
          清理历史
        </el-button>
      </template>
    </ToolBox>

    <SearchBox show-reset @query="reload" @reset="clearFilters">
      <el-form-item label="状态">
        <el-select v-model="status" style="width: 170px">
          <el-option value="" label="全部状态"/>
          <el-option value="pending" label="等待执行"/>
          <el-option value="running" label="执行中"/>
          <el-option value="success" label="已完成"/>
          <el-option value="partial_success" label="部分成功"/>
          <el-option value="failed" label="失败"/>
          <el-option value="canceled" label="已取消"/>
        </el-select>
      </el-form-item>
      <el-form-item label="动作">
        <el-select v-model="action" style="width: 200px">
          <el-option value="" label="全部动作"/>
          <el-option v-for="item in actions" :key="item.value" :value="item.value" :label="item.label"/>
        </el-select>
      </el-form-item>
    </SearchBox>

    <div v-loading="loading">
      <el-empty v-if="!loading && rows.length === 0" description="暂无运维任务"/>
      <MTable v-else row-key="id" hover stripe :data="tableRows" :columns="columns">
        <template #status="{ row }">
          <el-tag :type="statusTheme(row.status)" light>{{ statusLabel(row.status) }}</el-tag>
        </template>
        <!-- 插槽名必须与「操作」列的 colKey 一致：此前写成 #action，把同名的
             「动作」列整个顶掉，导致动作名不显示、操作列空白。 -->
        <template #action_op="{ row }">
          <el-space :size="8" separator="|">
            <el-link underline="never" theme="primary" @click="openDetail(row)">详情</el-link>
            <el-link underline="never" v-if="['pending', 'running'].includes(row.status)" theme="danger" @click="cancel(row)">取消</el-link>
            <el-link underline="never" v-if="['failed', 'partial_success', 'canceled'].includes(row.status)" theme="primary" @click="retry(row)">重试</el-link>
          </el-space>
        </template>
      </MTable>
    </div>
    <el-pagination
      v-if="total > 0"
      v-model="page"
      v-model:page-size="pageSize"
      :total="total"
      style="margin-top: 12px; justify-content: flex-end"
      @change="() => load()"/>
  </div>

  <el-dialog v-model="createVisible" title="新建运维任务"  width="720px">
    <el-form :model="form" label-position="top" @submit.prevent="submitCreate">
      <el-form-item label="动作">
        <el-select v-model="form.action" @change="onActionChange">
          <el-option v-for="item in actions" :key="item.value" :value="item.value" :label="item.label"/>
        </el-select>
      </el-form-item>
      <el-form-item label="目标节点">
        <el-select v-model="form.agent_ids" multiple filterable clearable>
          <el-option v-for="agent in agents" :key="agent.id" :value="agent.id"
            :label="`${agent.hostname || agent.ip}（${agent.ip}）`"/>
        </el-select>
      </el-form-item>
      <el-form-item label="载荷 JSON">
        <el-input type="textarea" v-model="form.payload" :autosize="{ minRows: 6, maxRows: 14 }"
          placeholder='例如 restart: {"reason":"maintenance"}；config_push: {"files":[{"path":"/etc/x.conf","content":"..."}]}；file_pull: {"local_path":"/var/log/messages"}；plugin_action: {"plugin":"sysinfo-collector","action":"status"}' />
      </el-form-item>
      <p class="manage-tip">
        节点 agent 需开启运维能力（enable_ops）；升级/重启/包安装还需分别开启
        allow_upgrade / allow_restart / allow_package_install——以各节点 agent 配置为准。
      </p>
      <div class="manage-dialog-actions">
        <el-button plain @click="createVisible = false">取消</el-button>
        <el-button type="primary" native-native-type="submit" :loading="creating">下发</el-button>
      </div>
    </el-form>
  </el-dialog>

  <el-drawer v-model="detailVisible" :title="`任务详情 · #${detail?.id || ''}`" size="760px" >
    <div v-loading="detailLoading">
      <template v-if="detail">
        <p class="manage-tip">
          {{ actionLabel(detail.action) }} · {{ statusLabel(detail.status) }} · {{ summaryLabel(detail.summary) }}
        </p>
        <!-- 失败原因置顶：详情此前只有一张 target 表，用户要自己在「消息」列里找 -->
        <el-alert v-if="detail.reason" type="error" :message="failureReason(detail.reason)" class="detail-reason"/>
        <h4 class="detail-title">任务载荷</h4>
        <pre class="manage-code">{{ JSON.stringify(detail.payload, null, 2) }}</pre>
        <MTable row-key="id" size="small" :data="detail.targets || []" :columns="targetColumns">
          <template #target_status="{ row }">
            <el-tag :type="statusTheme(row.status)" effect="light">{{ statusLabel(row.status) }}</el-tag>
          </template>
          <template #hostname="{ row }">
            <!-- 节点记录已删除时主机名取不到：明确标出来，空白会让人以为是加载失败 -->
            <span v-if="row.hostname">{{ row.hostname }}</span>
            <span v-else-if="row.agent_missing" class="manage-tip">节点已删除（#{{ row.agent_id }}）</span>
            <span v-else>-</span>
          </template>
          <template #message="{ row }">
            <span :title="row.message">{{ failureReason(row.message) || '-' }}</span>
          </template>
          <template #result="{ row }">
            <pre class="manage-code manage-result">{{ JSON.stringify(row.result || {}, null, 2) }}</pre>
          </template>
        </MTable>
      </template>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import { instanceApi, opsApi, type Agent, type OpsTask } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import { actionLabel, failureReason, statusLabel, summaryLabel } from '@/pages/manage/utils/ops-labels';
import { fetchAllPages } from '@/manage/fetchAll';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

const actions = [
  { value: 'upgrade', label: '升级（upgrade）' },
  { value: 'config_push', label: '配置下发（config_push）' },
  { value: 'config_fetch', label: '配置回取（config_fetch）' },
  { value: 'restart', label: '重启（restart）' },
  { value: 'run_artifact', label: '物料执行（run_artifact）' },
  { value: 'package_install', label: '包安装（package_install）' },
  // 后端 8 种动作里这两项此前没进下拉，导致「文件拉取」「插件操作」只能绕到 API 才能下发。
  { value: 'file_pull', label: '文件拉取（file_pull）' },
  { value: 'plugin_action', label: '插件操作（plugin_action）' },
];

const route = useRoute();
const { projectId, bindScope } = useProjectScope();
const agents = ref<Agent[]>([]);
const rows = ref<OpsTask[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const status = ref('');
const action = ref('');
const loading = ref(false);

const columns = [
  { colKey: 'id', title: 'ID', width: 64 },
  { colKey: 'action_display', title: '动作', width: 140 },
  { colKey: 'status', title: '状态', width: 100 },
  // 失败/超时任务直接给出原因；不设固定宽度，让它吃掉剩余空间，
  // 否则固定列加总超过视口会把「摘要」和「操作」挤没。
  { colKey: 'reason_display', title: '原因', ellipsis: true },
  { colKey: 'summary_display', title: '摘要', width: 150, ellipsis: true },
  { colKey: 'creator_name', title: '创建人', width: 90, ellipsis: true },
  { colKey: 'created_display', title: '创建时间', width: 150 },
  { colKey: 'action_op', title: '操作', width: 120, fixed: 'right' },
];
const tableRows = computed(() =>
  rows.value.map((row) => ({
    ...row,
    // 后端 action / summary 都是英文机器值，展示层统一本地化（历史任务同样生效）。
    action_display: actionLabel(row.action),
    summary_display: summaryLabel(row.summary),
    reason_display: failureReason(row.reason),
    created_display: formatTime(row.created_at),
    action_op: '',
  })),
);
const targetColumns = [
  { colKey: 'agent_id', title: '节点 ID', width: 90 },
  { colKey: 'hostname', title: '主机名', width: 150 },
  { colKey: 'target_status', title: '状态', width: 120 },
  { colKey: 'message', title: '消息', width: 180, ellipsis: true },
  { colKey: 'result', title: '结果', ellipsis: true },
];

// 状态中文名统一走 utils/ops-labels 的 statusLabel（含 target 的 sent / timeout / canceled）
function statusTheme(value: string) {
  if (value === 'success') return 'success';
  if (value === 'failed' || value === 'timeout' || value === 'canceled') return 'danger';
  if (value === 'partial_success') return 'warning';
  if (value === 'running' || value === 'sent') return 'primary';
  return 'default';
}

// 目标节点只列「当前项目 + 在线」的主机：全局 agents 会混入其它项目与离线节点，
// 选中它们只会得到「等待执行 → 超时」。
async function loadAgents() {
  if (!projectId.value) return;
  // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
  const result = await fetchAllPages((page, pageSize) =>
    instanceApi.listInstances(projectId.value, { page, page_size: pageSize }),
  );
  agents.value = result.items.filter((item) => item.online === 'online' && item.status !== 'blocked');
  if (result.capped) MessagePlugin.warning(`实例超过 ${result.items.length} 台，目标节点下拉不完整`);
}
// silent=true 用于 15s 自动刷新：不闪 loading，页面切走时跳过。
async function load(silent = false) {
  if (!projectId.value) return;
  if (!silent) loading.value = true;
  try {
    const data = await opsApi.list(projectId.value, {
      page: page.value, page_size: pageSize.value,
      status: status.value || undefined, action: action.value || undefined,
    });
    rows.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    if (!silent) notifyError(error, '加载任务失败');
  } finally {
    if (!silent) loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

function clearFilters() {
  status.value = '';
  action.value = '';
  reload();
}

// 归档清理：先 dry-run 看命中数，确认后再真删；在途任务后端一律保留。
async function cleanupTasks() {
  if (!projectId.value) return;
  let matched = 0;
  try {
    const dry = await opsApi.cleanup(projectId.value, { dry_run: true });
    matched = dry.matched;
  } catch (error: any) {
    notifyError(error, '统计可清理任务失败');
    return;
  }
  if (!matched) {
    MessagePlugin.info('没有可清理的终态任务（等待执行与执行中的任务不参与清理）');
    return;
  }
  const dialog = DialogPlugin.confirm({
    header: '清理运维任务',
    body: `将永久删除 ${matched} 条终态任务（已完成 / 部分成功 / 失败 / 已取消）及其执行明细。等待执行与执行中的任务会保留。`,
    confirmBtn: '删除',
    theme: 'danger',
    onConfirm: async () => {
      dialog.hide();
      try {
        const res = await opsApi.cleanup(projectId.value as number, { dry_run: false });
        MessagePlugin.success(`已清理 ${res.deleted} 条运维任务`);
        page.value = 1;
        await load();
      } catch (error: any) {
        notifyError(error, '清理失败');
      }
    },
  });
}

const createVisible = ref(false);
const creating = ref(false);
// 每个动作的必填载荷模板（与 agent 侧校验一致，避免下发后才发现缺参数）。
const ACTION_TEMPLATES: Record<string, string> = {
  upgrade: '{"md5":"<制品 MD5>"}',
  config_push: '{"files":[{"path":"/etc/example.conf","content":"..."}]}',
  config_fetch: '{"paths":["/etc/os-release"]}',
  restart: '{"reason":"manual"}',
  run_artifact: '{"artifact_id":1}',
  package_install: '{"packages":["vim"]}',
  file_pull: '{"local_path":"/var/log/messages"}',
  plugin_action: '{"plugin":"sysinfo-collector","action":"status"}',
};

// 默认选只读的配置回取：agent 默认未授权 restart/upgrade，避免一进页面就下发必然失败的动作。
const form = reactive({ action: 'config_fetch', agent_ids: [] as number[], payload: ACTION_TEMPLATES.config_fetch });
function openCreate() {
  form.action = 'config_fetch';
  form.agent_ids = [];
  form.payload = ACTION_TEMPLATES.config_fetch;
  createVisible.value = true;
}

// 切换动作时换成该动作的模板（用户已自定义载荷时不覆盖）。
function onActionChange() {
  const template = ACTION_TEMPLATES[form.action] || '{}';
  const current = form.payload.trim();
  if (!current || current === '{}' || Object.values(ACTION_TEMPLATES).includes(current)) {
    form.payload = template;
  }
}

// 下发前按动作校验载荷必填项，返回提示文案（空字符串表示通过）。
function validatePayload(actionName: string, payload: Record<string, unknown>): string {
  const data = payload as Record<string, any>;
  const hasList = (value: unknown) => Array.isArray(value) && value.length > 0;
  switch (actionName) {
    case 'config_fetch':
      return hasList(data.paths) ? '' : '配置回取需提供 paths 数组，例如 {"paths":["/etc/os-release"]}';
    case 'config_push':
      return hasList(data.files) || hasList(data.commands) ? '' : '配置下发需提供 files 或 commands';
    case 'upgrade':
      return String(data.md5 || '').trim() ? '' : '升级需提供制品 md5';
    case 'plugin_action':
      if (!String(data.plugin || '').trim()) return '插件操作需要提供 plugin 名称';
      return String(data.action || '').trim() ? '' : '插件操作需要提供 action（如 status）';
    case 'file_pull':
      return String(data.local_path || '').trim() ? '' : '文件拉取需要提供 local_path';
    case 'package_install':
      return hasList(data.packages) ? '' : '包安装需要提供 packages 数组';
    case 'run_artifact':
      return data.artifact_id ? '' : '物料执行需要提供 artifact_id';
    default:
      return '';
  }
}
async function submitCreate() {
  if (!form.agent_ids.length) {
    MessagePlugin.warning('请先选择目标节点');
    return;
  }
  let payload: Record<string, unknown> = {};
  if (form.payload.trim()) {
    try {
      payload = JSON.parse(form.payload);
    } catch {
      MessagePlugin.warning('载荷不是合法 JSON');
      return;
    }
  }
  const payloadError = validatePayload(form.action, payload);
  if (payloadError) {
    MessagePlugin.warning(payloadError);
    return;
  }
  creating.value = true;
  try {
    await opsApi.create(projectId.value, { action: form.action, agent_ids: form.agent_ids, payload });
    MessagePlugin.success('任务已下发，agent 将在约 10 秒内领取');
    createVisible.value = false;
    await load();
  } catch (error: any) {
    notifyError(error, '下发失败');
  } finally {
    creating.value = false;
  }
}

const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<OpsTask | null>(null);

usePublishSelection(() => {
  const t = detail.value;
  if (t) return { kind: '运维任务', id: t.id, status: t.status, action: t.action };
  const filter: Record<string, unknown> = { kind: '运维任务列表', total: total.value };
  if (status.value) filter.status = status.value;
  if (action.value) filter.action = action.value;
  return filter;
});
async function openDetail(row: OpsTask) {
  detailVisible.value = true;
  detailLoading.value = true;
  try {
    const data = await opsApi.get(row.id);
    detail.value = data.task;
  } catch (error: any) {
    notifyError(error, '加载详情失败');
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
    notifyError(error, '取消失败');
  }
}
async function retry(row: OpsTask) {
  try {
    await opsApi.retry(row.id);
    MessagePlugin.success('已重试');
    await load();
  } catch (error: any) {
    notifyError(error, '重试失败');
  }
}

// 任务领取/执行由 agent 异步完成，页面按 15s 静默刷新，避免停留在「等待执行」。
let refreshTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  try {
    await bindScope();
    await Promise.all([loadAgents(), load()]);
    // 支持从其他页面（如中继管理下发任务）带 task_id 直达任务详情。
    const deepLinkTaskId = Number(route.query.task_id);
    if (Number.isFinite(deepLinkTaskId) && deepLinkTaskId > 0) {
      await openDetail({ id: deepLinkTaskId } as OpsTask);
    }
    refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, 15000);
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});

onBeforeUnmount(() => {
  if (refreshTimer) clearInterval(refreshTimer);
});
</script>

<style scoped>
.manage-result {
  max-height: 160px;
  overflow: auto;
  margin: 0;
}
</style>