<template>
  <!-- 主机文件管理（只读）：经 manage-agent 出站轮询执行 list/stat/read/download，
       没有写入口；节点需开启 enable_file_manager 且在线。 -->
  <div class="page-container files-page">
    <h3 class="files-intro">
      浏览目标主机的文件系统（只读）：支持目录浏览、文本预览与文件下载，不提供修改或删除操作。
      路径解析、符号链接重落地与拒绝清单（/proc、/sys、/dev 等）由节点 agent 执行。
    </h3>

    <div class="files-toolbar">
      <el-select
        v-model="agentId"
        filterable
        clearable
        placeholder="选择主机（当前部门）"
        style="width: 320px"
        @change="onAgentChange">
        <el-option
          v-for="agent in agents"
          :key="agent.id"
          :value="agent.id"
          :label="`${agent.hostname || agent.ip}（${agent.ip}）${agent.online === 'online' ? ' · 在线' : ' · 离线'}`"/>
      </el-select>
      <el-button :disabled="!agentId" :loading="loadingList" @click="loadList">刷新</el-button>
      <span v-if="currentAgentLabel" class="files-hint">主机：{{ currentAgentLabel }}</span>
    </div>

    <el-alert
      type="info"
      show-icon
      :closable="false"
      title="文件管理依赖节点 agent 开启 enable_file_manager（默认关闭）；节点离线、未开启能力或路径命中拒绝清单时请求会直接失败。"
      class="files-notice"/>

    <div v-if="agentId" class="files-path-row">
      <el-button size="small" :disabled="currentPath === '/'" @click="goUp">上级</el-button>
      <el-breadcrumb separator="/" class="files-breadcrumb">
        <el-breadcrumb-item>
          <a class="files-crumb" @click="openPath('/')">/</a>
        </el-breadcrumb-item>
        <el-breadcrumb-item v-for="crumb in crumbs" :key="crumb.path">
          <a class="files-crumb" @click="openPath(crumb.path)">{{ crumb.name }}</a>
        </el-breadcrumb-item>
      </el-breadcrumb>
      <el-input
        v-model="pathInput"
        size="small"
        class="files-path-input"
        placeholder="输入绝对路径后回车跳转，如 /etc"
        @enter="jumpToPath"/>
      <el-button size="small" type="primary" @click="jumpToPath">前往</el-button>
      <el-input
        v-model="filterText"
        size="small"
        clearable
        class="files-filter-input"
        placeholder="按名称过滤当前目录"/>
    </div>

    <el-alert
      v-if="listError"
      type="error"
      show-icon
      :closable="false"
      :title="listError"
      class="files-error"/>

    <div v-if="!agentId" class="files-empty">请选择目标主机后浏览文件。</div>

    <el-table
      v-else
      v-loading="loadingList"
      :data="filteredEntries"
      row-key="name"
      empty-text="目录为空或没有匹配项"
      class="files-table">
      <el-table-column label="名称" min-width="260">
        <template #default="{ row }">
          <span class="files-name">
            <el-tag size="small" :type="typeTag(row.type)" light>{{ typeLabel(row.type) }}</el-tag>
            <a v-if="row.type === 'dir'" class="files-link" @click="enterDir(row)">{{ row.name }}</a>
            <span v-else class="files-plain">{{ row.name }}</span>
            <span v-if="row.symlink_target" class="files-symlink">→ {{ row.symlink_target }}</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="大小" width="110">
        <template #default="{ row }">
          <span>{{ row.type === 'dir' ? '—' : formatSize(row.size) }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="mode" label="权限" width="110"/>
      <el-table-column label="属主" width="110">
        <template #default="{ row }">{{ row.uid }}:{{ row.gid }}</template>
      </el-table-column>
      <el-table-column label="修改时间" width="180">
        <template #default="{ row }">{{ formatTime(row.mtime) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="170" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.type === 'dir'"
            link
            type="primary"
            size="small"
            @click="enterDir(row)">
            打开
          </el-button>
          <el-button
            v-else-if="row.type === 'file' || row.type === 'symlink'"
            link
            type="primary"
            size="small"
            @click="openPreview(row)">
            查看
          </el-button>
          <el-button
            v-if="row.type !== 'dir'"
            link
            type="primary"
            size="small"
            :loading="downloadingName === row.name"
            :disabled="!!downloadingName && downloadingName !== row.name"
            @click="downloadEntry(row)">
            下载
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <div v-if="truncated" class="files-truncated">目录条目超过上限，仅显示前一部分，请用名称过滤缩小范围。</div>

    <el-dialog v-model="previewVisible" :title="previewTitle" width="760px" destroy-on-close>
      <div v-loading="previewLoading">
        <el-alert
          v-if="previewError"
          type="error"
          show-icon
          :closable="false"
          :title="previewError"/>
        <template v-else-if="previewData">
          <div class="files-preview-meta">
            <span>路径：{{ previewData.path }}</span>
            <span>大小：{{ formatSize(previewData.size) }}</span>
            <span>偏移：{{ previewData.offset }}</span>
            <span>编码：{{ previewData.encoding }}</span>
            <el-tag v-if="previewData.truncated" size="small" type="warning" light>仅显示前 {{ previewData.content.length }} 字符</el-tag>
          </div>
          <el-alert
            v-if="previewData.encoding === 'binary'"
            type="warning"
            show-icon
            :closable="false"
            title="二进制文件不支持文本预览，可下载后查看。"/>
          <pre v-else class="files-preview">{{ previewData.content }}</pre>
        </template>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage as MessagePlugin } from 'element-plus';
import { notifyError } from '@/manage/notify';
import { useProjectScope } from '@/manage/projectScope';
import { fetchAllPages } from '@/manage/fetchAll';
import {
  downloadFile,
  filesApi,
  manageApi,
  type Agent,
  type FileEntry,
  type FileListResult,
  type FileOp,
  type FileReadResult,
  type FileRequestResult,
} from '@/manage/api';

defineOptions({ name: 'ManageFiles' });

const REQUEST_POLL_MS = 500;
const REQUEST_TIMEOUT_MS = 20000;
const PREVIEW_LIMIT_BYTES = 65536;

const route = useRoute();
const { projectId, bindScope } = useProjectScope();
const agents = ref<Agent[]>([]);
const agentId = ref<number | undefined>(undefined);
const currentPath = ref('/');
const pathInput = ref('/');
const entries = ref<FileEntry[]>([]);
const truncated = ref(false);
const filterText = ref('');
const loadingList = ref(false);
const listError = ref('');
const downloadingName = ref('');

const previewVisible = ref(false);
const previewLoading = ref(false);
const previewError = ref('');
const previewData = ref<FileReadResult | null>(null);
const previewName = ref('');

let listSeq = 0;

const currentAgentLabel = computed(() => {
  const hit = agents.value.find((item) => item.id === agentId.value);
  return hit ? `${hit.hostname || hit.ip}（${hit.ip}）` : '';
});

const crumbs = computed(() => {
  const segments = currentPath.value.split('/').filter(Boolean);
  const out: Array<{ name: string; path: string }> = [];
  let acc = '';
  for (const seg of segments) {
    acc += `/${seg}`;
    out.push({ name: seg, path: acc });
  }
  return out;
});

const filteredEntries = computed(() => {
  const keyword = filterText.value.trim().toLowerCase();
  if (!keyword) return entries.value;
  return entries.value.filter((entry) => entry.name.toLowerCase().includes(keyword));
});

const previewTitle = computed(() => (previewName.value ? `预览：${previewName.value}` : '文件预览'));

function typeLabel(type: string) {
  switch (type) {
    case 'dir':
      return '目录';
    case 'file':
      return '文件';
    case 'symlink':
      return '链接';
    default:
      return '其他';
  }
}

function typeTag(type: string): 'success' | 'primary' | 'warning' | 'info' {
  switch (type) {
    case 'dir':
      return 'primary';
    case 'file':
      return 'success';
    case 'symlink':
      return 'warning';
    default:
      return 'info';
  }
}

function formatSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[idx]}`;
}

function formatTime(value: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

function joinPath(dir: string, name: string) {
  return dir === '/' ? `/${name}` : `${dir}/${name}`;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function isTerminalFailure(status: string) {
  return status === 'failed' || status === 'denied' || status === 'expired';
}

// 轮询请求直至终态；超时/失败抛错，由调用方统一提示。
async function runFileRequest(op: FileOp, path: string, args?: Record<string, unknown>): Promise<FileRequestResult> {
  const targetAgent = agentId.value;
  if (!targetAgent) throw new Error('请先选择目标主机');
  const created = await filesApi.createRequest({ agent_id: targetAgent, op, path, ...(args ? { args } : {}) });
  const requestId = created.request.id;
  const deadline = Date.now() + REQUEST_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const data = await filesApi.getRequest(requestId);
    const status = data.request.status;
    if (status === 'done') return data;
    if (isTerminalFailure(status)) {
      const detail = data.request.error || data.request.error_code || status;
      throw new Error(`请求失败（${status}）：${detail}`);
    }
    await sleep(REQUEST_POLL_MS);
  }
  throw new Error('请求超时：节点未在 20 秒内回执，请确认 agent 在线且已开启文件管理能力');
}

async function loadList() {
  const targetAgent = agentId.value;
  const path = currentPath.value;
  if (!targetAgent) return;
  const seq = ++listSeq;
  loadingList.value = true;
  listError.value = '';
  try {
    const data = await runFileRequest('list', path, { limit: 2000 });
    if (seq !== listSeq) return;
    const result = data.result as FileListResult | undefined;
    entries.value = result?.entries || [];
    truncated.value = !!result?.truncated;
    if (result?.path && result.path !== currentPath.value) {
      currentPath.value = result.path;
      pathInput.value = result.path;
    }
  } catch (error: unknown) {
    if (seq !== listSeq) return;
    entries.value = [];
    truncated.value = false;
    listError.value = error instanceof Error ? error.message : '加载目录失败';
    notifyError(error, '加载目录失败');
  } finally {
    if (seq === listSeq) loadingList.value = false;
  }
}

function openPath(next: string) {
  const clean = next.startsWith('/') ? next : `/${next}`;
  currentPath.value = clean;
  pathInput.value = clean;
  filterText.value = '';
  loadList();
}

function jumpToPath() {
  const raw = pathInput.value.trim();
  if (!raw) return;
  if (!raw.startsWith('/')) {
    MessagePlugin.warning('请输入以 / 开头的绝对路径');
    return;
  }
  openPath(raw);
}

function goUp() {
  if (currentPath.value === '/') return;
  const idx = currentPath.value.lastIndexOf('/');
  openPath(idx <= 0 ? '/' : currentPath.value.slice(0, idx));
}

function enterDir(entry: FileEntry) {
  openPath(joinPath(currentPath.value, entry.name));
}

function onAgentChange() {
  listSeq += 1;
  loadingList.value = false;
  currentPath.value = '/';
  pathInput.value = '/';
  filterText.value = '';
  entries.value = [];
  truncated.value = false;
  listError.value = '';
  if (agentId.value) loadList();
}

async function openPreview(entry: FileEntry) {
  previewName.value = entry.name;
  previewData.value = null;
  previewError.value = '';
  previewVisible.value = true;
  previewLoading.value = true;
  try {
    const data = await runFileRequest('read', joinPath(currentPath.value, entry.name), {
      offset: 0,
      limit: PREVIEW_LIMIT_BYTES,
    });
    previewData.value = (data.result as FileReadResult | undefined) || null;
    if (!previewData.value) previewError.value = '节点未返回预览内容';
  } catch (error: unknown) {
    previewError.value = error instanceof Error ? error.message : '预览失败';
  } finally {
    previewLoading.value = false;
  }
}

async function downloadEntry(entry: FileEntry) {
  if (downloadingName.value) return;
  downloadingName.value = entry.name;
  try {
    const data = await runFileRequest('download', joinPath(currentPath.value, entry.name));
    await downloadFile(filesApi.contentUrl(data.request.id), entry.name);
    MessagePlugin.success(`已开始下载 ${entry.name}`);
  } catch (error: unknown) {
    notifyError(error, '下载文件失败');
  } finally {
    downloadingName.value = '';
  }
}

async function loadAgents() {
  const result = await fetchAllPages<Agent>((page, pageSize) =>
    manageApi.listAgents({ page, page_size: pageSize }),
  );
  agents.value = result.items.filter((item) => item.project_id === projectId.value);
  if (result.capped) MessagePlugin.warning(`节点超过 ${result.items.length} 台，主机下拉仅显示前 ${result.items.length} 台`);
}

onMounted(async () => {
  try {
    await bindScope();
    await loadAgents();
    const preset = Number(route.query.agent_id || 0);
    if (preset && agents.value.some((item) => item.id === preset)) {
      agentId.value = preset;
      await loadList();
    }
  } catch (error: unknown) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.files-page {
  padding: 24px 32px;
}

.files-intro {
  margin: 0 0 12px;
  color: var(--td-text-color-secondary);
  font-size: 14px;
  font-weight: 400;
}

.files-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 10px;
}

.files-hint {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.files-notice {
  margin-bottom: 10px;
}

.files-path-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin-bottom: 12px;
}

.files-breadcrumb {
  display: flex;
  align-items: center;
}

.files-crumb {
  color: var(--td-brand-color);
  cursor: pointer;
}

.files-path-input {
  width: 280px;
}

.files-filter-input {
  width: 200px;
  margin-left: auto;
}

.files-error {
  margin-bottom: 10px;
}

.files-empty {
  padding: 40px 0;
  color: var(--td-text-color-secondary);
  font-size: 14px;
  text-align: center;
}

.files-name {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.files-link {
  color: var(--td-brand-color);
  cursor: pointer;
}

.files-plain {
  word-break: break-all;
}

.files-symlink {
  color: var(--td-text-color-secondary);
  font-size: 12px;
  word-break: break-all;
}

.files-truncated {
  margin-top: 8px;
  color: var(--td-warning-color);
  font-size: 12px;
}

.files-preview-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 10px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.files-preview {
  max-height: 60vh;
  margin: 0;
  padding: 12px;
  overflow: auto;
  background: #0d1117;
  border-radius: 6px;
  color: #e6edf3;
  font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
