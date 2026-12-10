<template>
  <!-- 仓库节点：复刻原版 nodes.vue（标题计数 + 统计卡 + 筛选 + 节点表 + 探测/新建/删除）。 -->
  <div class="page-container">
    <div class="repo-page-header">
      <div class="repo-page-header__left">
        <span class="repo-page-header__title">仓库节点</span>
        <span class="repo-page-header__count">{{ rows.length }} 个节点</span>
      </div>
      <t-space size="10px">
        <t-button variant="outline" @click="reload">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
        <t-button variant="outline" @click="openRegister">
          <template #icon><t-icon name="user-add" /></template>
          手动注册
        </t-button>
        <t-button theme="primary" @click="openCreate">
          <template #icon><t-icon name="add" /></template>
          新建节点
        </t-button>
      </t-space>
    </div>

    <t-tabs v-model="activeTab" class="node-tabs">
      <t-tab-panel value="nodes" label="节点列表">
        <div class="node-stats">
      <div class="node-stat">
        <div class="node-stat__label">节点总数</div>
        <div class="node-stat__num">{{ rows.length }}</div>
      </div>
      <div class="node-stat">
        <div class="node-stat__label">在线/正常</div>
        <div class="node-stat__num ok">{{ countByStatus.ok }}</div>
      </div>
      <div class="node-stat">
        <div class="node-stat__label">异常</div>
        <div class="node-stat__num" :class="{ bad: countByStatus.error > 0 }">{{ countByStatus.error }}</div>
      </div>
      <div class="node-stat">
        <div class="node-stat__label">未探测</div>
        <div class="node-stat__num">{{ countByStatus.unknown }}</div>
      </div>
        </div>

        <SearchBox show-reset @query="reload" @reset="clearFilters">
      <t-form-item label="状态">
        <t-select v-model="statusFilter" clearable :options="statusOptions" style="width: 160px" />
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" clearable placeholder="名称、地址或根路径" @enter="reload" />
      </t-form-item>
    </SearchBox>

    <t-table row-key="id" :data="rows" :columns="columns" :loading="loading" stripe hover>
      <template #kind="{ row }">
        <t-tag v-if="row.kind === 'remote'" theme="primary" light variant="light-outline">remote</t-tag>
        <t-tag v-else theme="default" light>local</t-tag>
      </template>
      <template #status="{ row }">
        <t-tag :theme="statusTheme(row.status)" light>{{ statusText(row.status) }}</t-tag>
      </template>
      <template #last_probe="{ row }">
        {{ formatTime(row.last_probe_at) }}
      </template>
      <template #worker_version="{ row }">
        {{ row.worker_version || '-' }}
      </template>
      <template #last_heartbeat="{ row }">
        {{ formatTime(row.last_heartbeat_at) }}
      </template>
      <template #action="{ row }">
        <t-space size="8px" separator="|">
          <t-link theme="primary" :disabled="probingId === row.id" @click="onProbe(row)">
            {{ probingId === row.id ? '探测中…' : '立即探测' }}
          </t-link>
          <t-link theme="primary" @click="openOverview(row)">详情</t-link>
          <t-link v-if="row.kind === 'remote'" theme="primary" @click="openAccess(row, 'install')">接入</t-link>
          <t-link theme="danger" @click="onDelete(row)">删除</t-link>
        </t-space>
      </template>
    </t-table>
      </t-tab-panel>

      <t-tab-panel value="sources" label="Node RPM 安装源">
        <SearchBox :show-query="false">
          <t-form-item label="仓库">
            <t-select v-model="sourceRepoId" filterable :options="repoOptions" placeholder="选择仓库" style="width: 320px" @change="loadInstallSources" />
          </t-form-item>
        </SearchBox>
        <div class="node-panel-actions">
          <t-button theme="primary" size="small" :disabled="!sourceRepoId" @click="openSourceDialog">
            <template #icon><t-icon name="add" /></template>
            添加安装源
          </t-button>
        </div>
        <t-table row-key="id" :data="installSources" :columns="sourceColumns" :loading="sourceLoading" stripe hover>
          <template #source_action="{ row }">
            <t-link theme="danger" @click="removeInstallSource(row)">删除</t-link>
          </template>
        </t-table>
      </t-tab-panel>

      <t-tab-panel value="allowlist" label="注册白名单">
        <div class="node-panel-actions">
          <t-button theme="primary" size="small" @click="openAllowDialog">
            <template #icon><t-icon name="add" /></template>
            添加白名单
          </t-button>
        </div>
        <t-table row-key="id" :data="allowlists" :columns="allowColumns" :loading="allowLoading" stripe hover>
          <template #allow_action="{ row }">
            <t-link theme="danger" @click="removeAllowlist(row)">删除</t-link>
          </template>
        </t-table>
      </t-tab-panel>
    </t-tabs>

    <t-dialog
      v-model:visible="createVisible"
      header="新建仓库节点"
      :footer="false"
      width="640px"
      :close-on-overlay-click="false"
      destroy-on-close
    >
      <t-alert v-if="createdToken" theme="success" class="create-token">
        节点已创建。一次性注册令牌（仅显示一次）：
        <code>{{ createdToken }}</code>
      </t-alert>
      <t-form :data="form" label-align="top" @submit="submitCreate">
        <t-form-item label="节点名称" help="必填，项目内唯一">
          <t-input v-model="form.name" />
        </t-form-item>
        <t-form-item label="类型">
          <t-radio-group v-model="form.kind">
            <t-radio-button value="local">local（本机镜像目录）</t-radio-button>
            <t-radio-button value="remote">remote（远程存储节点）</t-radio-button>
          </t-radio-group>
        </t-form-item>
        <template v-if="form.kind === 'remote'">
          <t-form-item label="存储地址" help="例如 https://node.example.com:8090">
            <t-input v-model="form.base_url" placeholder="https://" />
          </t-form-item>
          <t-form-item label="根路径">
            <t-input v-model="form.root_path" placeholder="/data/repository-storage" />
          </t-form-item>
        </template>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="createVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="saving">创建</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>

    <!-- 手动注册：选择远程节点后轮换令牌 -->

    <t-dialog v-model:visible="overviewVisible" :header="`节点详情 · ${overviewNode?.name || ''}`" :footer="false"
      width="920px" :close-on-overlay-click="false">
      <t-loading :loading="overviewLoading" size="small">
        <div class="node-panel-actions"><span class="detail-muted">仓库分发（{{ overview?.repositories?.length || 0 }}）</span></div>
        <t-empty v-if="!overview?.repositories?.length" title="该节点还没有仓库分发记录" />
        <t-table v-else row-key="repository_id" size="small" :data="overview.repositories" :columns="overviewRepoColumns" max-height="220">
          <template #updated_at="{ row }">{{ formatTime(row.updated_at) }}</template>
          <template #revision_id="{ row }">{{ row.revision_id || '-' }}</template>
        </t-table>

        <div class="node-panel-actions"><span class="detail-muted">空间检查（{{ overview?.preflights?.length || 0 }}）</span></div>
        <t-empty v-if="!overview?.preflights?.length" title="还没有空间检查记录（在仓库运维页对该节点执行预检）" />
        <t-table v-else row-key="id" size="small" :data="overview.preflights" :columns="overviewPreflightColumns" max-height="200">
          <template #status="{ row }">
            <t-tag :theme="row.status === 'success' ? 'success' : 'danger'" light>
              {{ row.status === 'success' ? '通过' : '失败' }}
            </t-tag>
          </template>
          <template #created_at="{ row }">{{ formatTime(row.created_at) }}</template>
        </t-table>

        <div class="node-panel-actions"><span class="detail-muted">最近任务（{{ overview?.tasks?.length || 0 }}）</span></div>
        <t-empty v-if="!overview?.tasks?.length" title="该节点还没有远程任务" />
        <t-table v-else row-key="id" size="small" :data="overview.tasks" :columns="overviewTaskColumns" max-height="220">
          <template #progress="{ row }">{{ row.progress }}%</template>
          <template #created_at="{ row }">{{ formatTime(row.created_at) }}</template>
        </t-table>
      </t-loading>
    </t-dialog>
    <t-dialog v-model:visible="registerVisible" header="手动注册仓库节点" :footer="false" width="520px" :close-on-overlay-click="false">
      <t-alert theme="warning">注册会轮换该节点的接入令牌，旧令牌立即失效。</t-alert>
      <t-form label-align="top" style="margin-top: 12px">
        <t-form-item label="远程节点">
          <t-select v-model="registerNodeId" :options="remoteOptions" placeholder="选择 kind=remote 的节点" />
        </t-form-item>
      </t-form>
      <div class="console-dialog-actions">
        <t-space size="10px">
          <t-button variant="outline" @click="registerVisible = false">取消</t-button>
          <t-button theme="primary" @click="submitRegister">生成接入指令</t-button>
        </t-space>
      </div>
    </t-dialog>

    <!-- 接入指令：安装 / 升级 / 轮换令牌 -->
    <t-dialog v-model:visible="accessVisible" :header="`节点接入 · ${access?.node_name || ''}`" :footer="false" width="760px" :close-on-overlay-click="false">
      <t-loading :loading="accessLoading">
        <t-alert theme="info">在目标主机执行以下指令；令牌只在本次注册后可见，请立即保存。</t-alert>
        <div v-if="access?.token" class="access-row">
          <span>接入令牌</span>
          <code>{{ access.token }}</code>
          <t-link theme="primary" @click="copyAccess(access.token)">复制</t-link>
        </div>
        <div class="access-block">
          <div class="access-block__head">
            <span>安装</span>
            <t-link theme="primary" @click="copyAccess(access?.install_command)">复制</t-link>
          </div>
          <pre>{{ access?.install_command }}</pre>
        </div>
        <div class="access-block">
          <div class="access-block__head">
            <span>升级</span>
            <t-link theme="primary" @click="copyAccess(access?.upgrade_command)">复制</t-link>
          </div>
          <pre>{{ access?.upgrade_command }}</pre>
        </div>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="accessVisible = false">关闭</t-button>
            <t-button theme="primary" :loading="accessLoading" @click="rotateAccess">轮换令牌</t-button>
          </t-space>
        </div>
      </t-loading>
    </t-dialog>

    <!-- 添加安装源 -->
    <t-dialog v-model:visible="sourceDialogVisible" header="添加 Node RPM 安装源" :footer="false" width="560px" :close-on-overlay-click="false">
      <t-form :data="sourceForm" label-align="top" @submit="submitSource">
        <t-form-item label="名称">
          <t-input v-model="sourceForm.name" placeholder="例如 Node RPM 源" />
        </t-form-item>
        <t-form-item label="地址" help="节点安装时读取的仓库地址">
          <t-input v-model="sourceForm.url" placeholder="https://mirrors.example.com/node/rpm" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="sourceDialogVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="sourceSaving">保存</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>

    <!-- 添加注册白名单 -->
    <t-dialog v-model:visible="allowDialogVisible" header="添加注册白名单" :footer="false" width="560px" :close-on-overlay-click="false">
      <t-form :data="allowForm" label-align="top" @submit="submitAllow">
        <t-form-item label="匹配模式" help="支持 * 通配，例如 10.60.226.* 或 node-*.example.com">
          <t-input v-model="allowForm.pattern" placeholder="10.60.226.*" />
        </t-form-item>
        <t-form-item label="备注">
          <t-input v-model="allowForm.note" placeholder="可选" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="allowDialogVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="allowSaving">保存</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  repositoryApi,
  repositoryProfileApi,
  storageNodeApi,
  type StorageNode,
  type StorageNodeAccess,
  type StorageNodeOverview,
} from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import { formatTime } from '@/manage/format';
import SearchBox from '@/manage/components/SearchBox.vue';

const { projectId, bindScope } = useProjectScope();

const rows = ref<StorageNode[]>([]);
const loading = ref(false);
const statusFilter = ref('');
const keyword = ref('');
const probingId = ref<number | null>(null);

const statusOptions = [
  { label: '在线/正常', value: 'ok' },
  { label: '异常', value: 'error' },
  { label: '未探测', value: 'unknown' },
];

const columns = [
  { colKey: 'name', title: '节点名称', width: 200 },
  { colKey: 'kind', title: '类型', width: 100 },
  { colKey: 'status', title: '状态', width: 100 },
  // 对齐原版节点表的「节点组件版本 / 最近心跳」；local 节点无 worker，恒显示 '-'。
  { colKey: 'worker_version', title: '节点组件版本', width: 130, ellipsis: true },
  { colKey: 'last_heartbeat', title: '最近心跳', width: 170 },
  { colKey: 'base_url', title: '存储地址', ellipsis: true },
  { colKey: 'root_path', title: '根路径', width: 220, ellipsis: true },
  { colKey: 'last_probe', title: '最近探测', width: 170 },
  { colKey: 'message', title: '最近消息', ellipsis: true },
  { colKey: 'action', title: '操作', width: 170 },
];

// 后端 storage-node 状态有两套来源：探测写 success / failed（见 storage_nodes.go ProbeStorageNode），
// 节点 worker 心跳与注册写 online（见 node_tasks.go HeartbeatNode / ExchangeEnrollment），其余为 unknown。
// 这里统一成「正常 / 在线 / 异常 / 未探测」，并兼容旧的 ok、error 取值，避免把在线节点显示成「未探测」。
function isOkStatus(status?: string): boolean {
  return status === 'success' || status === 'ok' || status === 'online';
}
function isFailedStatus(status?: string): boolean {
  return status === 'failed' || status === 'error';
}

const countByStatus = computed(() => ({
  ok: rows.value.filter((row) => isOkStatus(row.status)).length,
  error: rows.value.filter((row) => isFailedStatus(row.status)).length,
  unknown: rows.value.filter((row) => !isOkStatus(row.status) && !isFailedStatus(row.status)).length,
}));

function statusText(status: string) {
  if (status === 'online') return '在线';
  if (isOkStatus(status)) return '正常';
  if (isFailedStatus(status)) return '异常';
  return '未探测';
}
function statusTheme(status: string): 'success' | 'danger' | 'warning' {
  if (isOkStatus(status)) return 'success';
  if (isFailedStatus(status)) return 'danger';
  return 'warning';
}

function clearFilters() {
  statusFilter.value = '';
  keyword.value = '';
  reload();
}

async function reload() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await storageNodeApi.list(projectId.value);
    let list = data.list || [];
    if (statusFilter.value) {
      list = list.filter((row) =>
        statusFilter.value === 'error'
          ? isFailedStatus(row.status)
          : statusFilter.value === 'ok'
            ? isOkStatus(row.status)
            : !isOkStatus(row.status) && !isFailedStatus(row.status),
      );
    }
    const kw = keyword.value.trim().toLowerCase();
    if (kw) {
      list = list.filter(
        (row) =>
          row.name.toLowerCase().includes(kw) ||
          (row.base_url || '').toLowerCase().includes(kw) ||
          (row.root_path || '').toLowerCase().includes(kw),
      );
    }
    rows.value = list;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载仓库节点失败');
  } finally {
    loading.value = false;
  }
}

async function onProbe(row: StorageNode) {
  probingId.value = row.id;
  try {
    const data = await storageNodeApi.probe(row.id);
    MessagePlugin.success(isOkStatus(data.node?.status) ? '节点预检通过' : '节点预检未通过');
    reload();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '探测失败');
  } finally {
    probingId.value = null;
  }
}

// ---------- Node RPM 安装源 / 注册白名单（原版节点页两个页签） ----------
const activeTab = ref('nodes');
const repos = ref<Array<{ id: number; name: string }>>([]);
const repoOptions = computed(() => repos.value.map((item) => ({ label: item.name, value: item.id })));
const sourceRepoId = ref<number>();
const sourceLoading = ref(false);
const installSources = ref<Array<Record<string, any>>>([]);
const sourceDialogVisible = ref(false);
const sourceSaving = ref(false);
const sourceForm = reactive({ name: '', url: '' });
const sourceColumns = [
  { colKey: 'name', title: '名称', width: 200 },
  { colKey: 'url', title: '地址', ellipsis: true },
  { colKey: 'enabled_display', title: '状态', width: 90 },
  { colKey: 'created_display', title: '创建时间', width: 170 },
  { colKey: 'source_action', title: '操作', width: 90 },
];

const allowLoading = ref(false);
const allowlists = ref<Array<Record<string, any>>>([]);
const allowDialogVisible = ref(false);
const allowSaving = ref(false);
const allowForm = reactive({ pattern: '', note: '' });
const allowColumns = [
  { colKey: 'pattern', title: '匹配模式', width: 240 },
  { colKey: 'note', title: '备注', ellipsis: true },
  { colKey: 'created_display', title: '创建时间', width: 170 },
  { colKey: 'allow_action', title: '操作', width: 90 },
];

async function loadReposForSources() {
  if (!projectId.value || repos.value.length) return;
  try {
    const data = await repositoryApi.list(projectId.value, { page: 1, page_size: 200 });
    repos.value = (data.list || []).map((item) => ({ id: item.id, name: item.name }));
    if (!sourceRepoId.value && repos.value.length) sourceRepoId.value = repos.value[0].id;
  } catch {
    repos.value = [];
  }
}

async function loadInstallSources() {
  if (!sourceRepoId.value) {
    installSources.value = [];
    return;
  }
  sourceLoading.value = true;
  try {
    const data = await repositoryProfileApi.installSources(sourceRepoId.value);
    installSources.value = (data.list || []).map((item) => ({
      ...item,
      enabled_display: item.enabled === false ? '停用' : '启用',
      created_display: formatTime(item.created_at as string | number | undefined, 'm'),
    }));
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载安装源失败');
  } finally {
    sourceLoading.value = false;
  }
}

async function loadAllowlists() {
  if (!projectId.value) return;
  allowLoading.value = true;
  try {
    const data = await repositoryProfileApi.allowlists(projectId.value);
    allowlists.value = (data.list || []).map((item) => ({
      ...item,
      created_display: formatTime(item.created_at as string | number | undefined, 'm'),
    }));
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载白名单失败');
  } finally {
    allowLoading.value = false;
  }
}

function openSourceDialog() {
  if (!sourceRepoId.value) {
    MessagePlugin.warning('请先选择仓库');
    return;
  }
  sourceForm.name = '';
  sourceForm.url = '';
  sourceDialogVisible.value = true;
}

async function submitSource() {
  if (!sourceRepoId.value) return;
  if (!sourceForm.name.trim() || !sourceForm.url.trim()) {
    MessagePlugin.warning('名称与地址不能为空');
    return;
  }
  sourceSaving.value = true;
  try {
    await repositoryProfileApi.createInstallSource(sourceRepoId.value, {
      name: sourceForm.name.trim(),
      url: sourceForm.url.trim(),
    });
    MessagePlugin.success('安装源已添加');
    sourceDialogVisible.value = false;
    await loadInstallSources();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '添加失败');
  } finally {
    sourceSaving.value = false;
  }
}

async function removeInstallSource(row: Record<string, any>) {
  if (!sourceRepoId.value) return;
  try {
    await repositoryProfileApi.deleteInstallSource(sourceRepoId.value, Number(row.id));
    MessagePlugin.success('已删除');
    await loadInstallSources();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}

function openAllowDialog() {
  allowForm.pattern = '';
  allowForm.note = '';
  allowDialogVisible.value = true;
}

async function submitAllow() {
  if (!projectId.value) return;
  if (!allowForm.pattern.trim()) {
    MessagePlugin.warning('匹配模式不能为空');
    return;
  }
  allowSaving.value = true;
  try {
    await repositoryProfileApi.createAllowlist(projectId.value, {
      pattern: allowForm.pattern.trim(),
      note: allowForm.note.trim(),
    });
    MessagePlugin.success('白名单已添加');
    allowDialogVisible.value = false;
    await loadAllowlists();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '添加失败');
  } finally {
    allowSaving.value = false;
  }
}

async function removeAllowlist(row: Record<string, any>) {
  if (!projectId.value) return;
  try {
    await repositoryProfileApi.deleteAllowlist(projectId.value, Number(row.id));
    MessagePlugin.success('已删除');
    await loadAllowlists();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}

watch(activeTab, (tab) => {
  if (tab === 'sources') {
    loadReposForSources().then(loadInstallSources);
  }
  if (tab === 'allowlist') {
    loadAllowlists();
  }
});

// ---------- 手动注册 / 安装 / 升级 ----------
const accessVisible = ref(false);
const accessLoading = ref(false);
const access = ref<StorageNodeAccess | null>(null);
const registerVisible = ref(false);
const registerNodeId = ref<number>();

const remoteOptions = computed(() =>
  rows.value
    .filter((row) => row.kind === 'remote')
    .map((row) => ({ label: `${row.name}（${row.base_url || '未填地址'}）`, value: row.id })),
);

async function openAccess(row: StorageNode, mode: 'install' | 'upgrade' | 'register') {
  accessLoading.value = true;
  accessVisible.value = true;
  try {
    const res =
      mode === 'register'
        ? await storageNodeApi.register(row.id, true)
        : mode === 'install'
          ? await storageNodeApi.install(row.id)
          : await storageNodeApi.upgrade(row.id);
    access.value = res.access;
    if (mode === 'register') {
      MessagePlugin.success('接入令牌已轮换');
      await reload();
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '获取接入指令失败');
    accessVisible.value = false;
  } finally {
    accessLoading.value = false;
  }
}

function openRegister() {
  if (!remoteOptions.value.length) {
    MessagePlugin.warning('先新建一个 kind=remote 的仓库节点');
    return;
  }
  registerNodeId.value = remoteOptions.value[0].value;
  registerVisible.value = true;
}

async function submitRegister() {
  const row = rows.value.find((item) => item.id === registerNodeId.value);
  if (!row) {
    MessagePlugin.warning('请选择远程节点');
    return;
  }
  registerVisible.value = false;
  await openAccess(row, 'register');
}

async function rotateAccess() {
  if (!access.value) return;
  const row = rows.value.find((item) => item.id === access.value?.node_id);
  if (row) await openAccess(row, 'register');
}

async function copyAccess(text?: string) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    MessagePlugin.success('已复制');
  } catch {
    MessagePlugin.warning('浏览器拒绝剪贴板访问，请手动选择复制');
  }
}

const createVisible = ref(false);
const saving = ref(false);
const createdToken = ref('');
const form = reactive({ name: '', kind: 'local', base_url: '', root_path: '' });

function openCreate() {
  createdToken.value = '';
  Object.assign(form, { name: '', kind: 'local', base_url: '', root_path: '' });
  createVisible.value = true;
}

async function submitCreate() {
  if (!form.name.trim()) {
    MessagePlugin.warning('节点名称不能为空');
    return;
  }
  if (form.kind === 'remote' && !/^https?:\/\//.test(form.base_url.trim())) {
    MessagePlugin.warning('存储地址必须以 http(s):// 开头');
    return;
  }
  saving.value = true;
  try {
    const data = await storageNodeApi.create(projectId.value, {
      name: form.name.trim(),
      kind: form.kind,
      base_url: form.kind === 'remote' ? form.base_url.trim() : undefined,
      root_path: form.kind === 'remote' ? form.root_path.trim() : undefined,
    });
    createdToken.value = data.token || '';
    MessagePlugin.success('节点已创建');
    reload();
    if (!createdToken.value) createVisible.value = false;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建失败');
  } finally {
    saving.value = false;
  }
}

function onDelete(row: StorageNode) {
  const dialog = DialogPlugin.confirm({
    header: '删除仓库节点',
    body: `确定删除节点「${row.name}」？仍被仓库引用的节点不能删除。`,
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await storageNodeApi.remove(row.id);
        MessagePlugin.success('仓库节点已删除');
        dialog.destroy();
        reload();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

onMounted(async () => {
  await bindScope();
  reload();
});

// 节点详情：仓库分发 / 空间检查 / 最近任务（对齐原版 nodes.vue 展开一个节点时的三张子表）。
const overviewVisible = ref(false);
const overviewLoading = ref(false);
const overviewNode = ref<StorageNode | null>(null);
const overview = ref<StorageNodeOverview | null>(null);

const overviewRepoColumns = [
  { colKey: 'name', title: '仓库', width: 200, ellipsis: true },
  { colKey: 'package_format', title: '格式', width: 80 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'status', title: '分发状态', width: 110 },
  { colKey: 'revision_id', title: '发布版本', width: 110 },
  { colKey: 'updated_at', title: '更新时间', width: 170 },
];
const overviewPreflightColumns = [
  { colKey: 'repository_name', title: '仓库', width: 200, ellipsis: true },
  { colKey: 'status', title: '结果', width: 90 },
  { colKey: 'detail', title: '检查说明', ellipsis: true },
  { colKey: 'created_at', title: '检测时间', width: 170 },
];
const overviewTaskColumns = [
  { colKey: 'repository_name', title: '仓库', width: 180, ellipsis: true },
  { colKey: 'type', title: '类型', width: 170, ellipsis: true },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'progress', title: '进度', width: 80 },
  { colKey: 'message', title: '结果摘要', ellipsis: true },
  { colKey: 'created_at', title: '创建时间', width: 170 },
];

async function openOverview(row: StorageNode) {
  overviewNode.value = row;
  overview.value = null;
  overviewVisible.value = true;
  overviewLoading.value = true;
  try {
    overview.value = await storageNodeApi.overview(projectId.value, row.id);
  } catch (error) {
    MessagePlugin.error((error as Error)?.message || '加载节点详情失败');
  } finally {
    overviewLoading.value = false;
  }
}
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.node-panel-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.node-tabs {
  margin-bottom: 12px;
}

.access-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0;
  font-size: 13px;

  code {
    padding: 2px 6px;
    background: #f5f7fa;
    border-radius: 4px;
    word-break: break-all;
  }
}

.access-block {
  margin-top: 12px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  pre {
    margin: 0;
    padding: 12px;
    overflow: auto;
    color: #e2e8f0;
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    background: #0f172a;
    border-radius: 6px;
  }
}

.repo-page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0 12px;

  &__left {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  &__title {
    font-size: 18px;
    font-weight: 600;
  }

  &__count {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.node-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 12px;
}

.node-stat {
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
    font-size: 28px;
    font-weight: 600;

    &.ok {
      color: #008858;
    }

    &.bad {
      color: #d54941;
    }
  }
}

.create-token {
  margin-bottom: 12px;

  code {
    display: block;
    margin-top: 6px;
    word-break: break-all;
    user-select: all;
  }
}
</style>