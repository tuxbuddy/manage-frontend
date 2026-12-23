<template>
  <!-- 仓库管理：复刻原版 index.vue（标题计数 + 上游源/仓库节点入口 + 筛选 + 仓库表 +
       行内同步/发布 + 安全删除）。详情、下发、任务请进仓库详情页。 -->
  <div class="page-container">
    <div class="repo-page-header">
      <div class="repo-page-header__left">
        <span class="repo-page-header__title">软件仓库</span>
        <span class="repo-page-header__count">{{ total }} 个仓库</span>
      </div>
      <el-space :size="10">
        <el-button text @click="goSources">
          <template #icon><MIcon name="link"/></template>
          上游源
        </el-button>
        <el-button text @click="goNodes">
          <template #icon><MIcon name="server"/></template>
          仓库节点
        </el-button>
        <el-button plain @click="openBatch">
          <template #icon><MIcon name="file-paste"/></template>
          批量配置
        </el-button>
        <el-button plain @click="columnVisible = true">
          <template #icon><MIcon name="view-list"/></template>
          列配置
        </el-button>
        <el-button plain @click="reload">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
        <el-button type="primary" @click="openCreate">
          <template #icon><MIcon name="add"/></template>
          创建仓库
        </el-button>
      </el-space>
    </div>

    <search-box show-reset @query="reload" @reset="clearFilters">
      <el-form-item label="包格式">
        <el-select v-model="formatFilter" clearable :options="formatOptions" style="width: 140px"/>
      </el-form-item>
      <el-form-item label="架构">
        <el-select v-model="archFilter" clearable :options="ARCH_OPTIONS" style="width: 140px" @change="applyLocalFilters"/>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="statusFilter" clearable :options="statusOptions" style="width: 140px" @change="applyLocalFilters"/>
      </el-form-item>
      <el-form-item label="关键字">
        <el-input v-model="keyword" clearable placeholder="名称或描述" @enter="reload"/>
      </el-form-item>
    </search-box>

    <MTable row-key="id" :data="repos" :columns="columns" :loading="loading" stripe hover>
      <template #empty>
        <div class="repo-empty">
          <MIcon name="server" size="48px"/>
          <p>暂无软件仓库</p>
        </div>
      </template>
      <template #name="{ row }">
        <el-link underline="never" type="primary" @click="goDetail(row)">{{ row.name }}</el-link>
      </template>
      <template #package_format="{ row }">
        <el-tag :type="row.package_format === 'deb' ? 'warning' : 'primary'" light>{{ row.package_format }}</el-tag>
      </template>
      <template #status="{ row }">
        <el-tag :type="row.status === 'disabled' ? 'info' : 'success'" light>
          {{ row.status === 'disabled' ? '已停用' : '可用' }}
        </el-tag>
      </template>
      <template #updated="{ row }">{{ formatTime(row.updated_at, 'm') }}</template>
      <template #action="{ row }">
        <el-space :size="8" separator="|">
          <el-link underline="never" type="primary" @click="goDetail(row)">查看详情</el-link>
          <el-link underline="never" :disabled="syncingId === row.id" @click="sync(row)">
            {{ syncingId === row.id ? '同步中…' : '同步' }}
          </el-link>
          <el-link underline="never" :disabled="publishingId === row.id" @click="publish(row)">
            {{ publishingId === row.id ? '发布中…' : '发布' }}
          </el-link>
          <el-link underline="never" type="danger" @click="onDelete(row)">删除</el-link>
        </el-space>
      </template>
    </MTable>
    <el-pagination
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="total"
      layout="total, sizes, prev, pager, next"
      :page-sizes="[20, 50]"
      style="margin-top: 12px; justify-content: flex-end"
      @change="applyLocalFilters"/>

    <!-- 批量 Repo 配置：粘贴 JSON 定义，按 mirror_path 创建或更新 -->
    <el-dialog v-model="batchVisible" title="批量 Repo 配置"  width="760px" :close-on-click-modal="false">
      <el-alert type="info" class="create-tip">
        粘贴仓库定义 JSON（数组或单条）。字段：name、package_format（rpm/deb）、arch、mirror_path、description，
        可选 system_product、product_version、type、gpg_policy、sync_mode。按 mirror_path 匹配已有仓库并更新。
      </el-alert>
      <el-input v-model="batchText" :autosize="{ minRows: 10, maxRows: 18 }" placeholder="[{&quot;name&quot;:&quot;oc9-base-x86_64&quot;,…}]" type="textarea" />
      <div v-if="batchPreview.length" class="batch-preview">
        <div class="batch-preview__title">预览 · 共 {{ batchPreview.length }} 条（按 mirror_path 匹配创建或更新）</div>
        <MTable size="small" :data="batchPreview" :columns="previewColumns" max-height="220"/>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px">
        <el-button plain @click="fillBatchSample">填入示例</el-button>
        <el-button plain @click="previewBatch">预览</el-button>
        <el-button type="primary" :loading="batching" :disabled="!batchPreview.length" @click="submitBatch">确认应用</el-button>
      </div>
    </el-dialog>

    <!-- 列配置 -->
    <el-dialog v-model="columnVisible" title="列配置"  width="560px" :close-on-click-modal="false">
      <el-checkbox-group v-model="visibleColumns" :options="columnOptions" @change="saveColumns"/>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px">
        <el-button plain @click="resetColumns">恢复默认</el-button>
        <el-button type="primary" @click="columnVisible = false">完成</el-button>
      </div>
    </el-dialog>

    <!-- 创建仓库 -->
    <el-dialog v-model="createVisible" title="创建仓库"  width="640px" :close-on-click-modal="false" destroy-on-close>
      <el-alert type="info" class="create-tip">
        创建后先配置上游源并同步，再发布生成不可变版本；镜像路径在项目内必须唯一。
      </el-alert>
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-position="top" @submit.prevent="submitCreate">
        <el-form-item label="仓库名称" name="name" help="仅支持字母、数字及 . _ + -">
          <el-input v-model="createForm.name" placeholder="例如 oc9-base-x86_64"/>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="包格式" name="package_format">
            <el-select v-model="createForm.package_format">
              <el-option value="rpm" label="rpm（RHEL / OpenCloudOS / Rocky / Kylin 系）"/>
              <el-option value="deb" label="deb（Debian / Ubuntu 系）"/>
            </el-select>
          </el-form-item>
          <el-form-item label="架构" name="arch">
            <el-select v-model="createForm.arch" :options="ARCH_OPTIONS"/>
          </el-form-item>
          <el-form-item label="镜像路径" name="mirror_path">
            <el-input v-model="createForm.mirror_path" placeholder="/repo/oc9/x86_64"/>
          </el-form-item>
        </div>
        <el-form-item label="描述">
          <el-input v-model="createForm.description" :autosize="{ minRows: 2 }" type="textarea" />
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="createVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="creating">创建</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 安全删除：输入仓库名确认（复刻原版输入名匹配才能删） -->
    <el-dialog v-model="deleteVisible" title="删除仓库"  width="480px" :close-on-click-modal="false">
      <el-alert type="warning">
        这将永久删除仓库「{{ deleteRow?.name }}」，包括仓库内的软件包与发布版本，所有引用该仓库的功能将受到影响。
      </el-alert>
      <el-form label-position="top" @submit.prevent="submitDelete">
        <el-form-item label="请输入仓库名以确认删除">
          <el-input v-model="deleteName" :placeholder="deleteRow?.name"/>
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="deleteVisible = false">取消</el-button>
            <el-button type="danger" native-type="submit" :disabled="deleteNameMismatch" :loading="deleteSaving">删除</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  repositoryApi,
  repositoryExtraApi,
  storageNodeApi,
  type Repository,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { ARCH_OPTIONS } from '@/manage/terms';
import { useProjectScope } from '@/manage/projectScope';
import { fetchAllPages } from '@/manage/fetchAll';
import SearchBox from '@/manage/components/SearchBox.vue';

defineOptions({ name: 'ManageRepositories' });

const router = useRouter();
const { projectId, bindScope } = useProjectScope();

const repos = ref<Repository[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const formatFilter = ref('');
const archFilter = ref('');
const statusFilter = ref('');
const allRepos = ref<Repository[]>([]);
const storageNodeNames = ref<Record<number, string>>({});

// 原版「当前内容大小」列：按 1024 进制展示。
function formatBytes(value: number): string {
  if (!value) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size >= 100 || index === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`;
}
const keyword = ref('');
usePublishSelection(() => {
  const filter: Record<string, unknown> = { kind: '仓库列表', total: total.value };
  if (formatFilter.value) filter.format = formatFilter.value;
  if (archFilter.value) filter.arch = archFilter.value;
  if (statusFilter.value) filter.status = statusFilter.value;
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});
const loading = ref(false);
const syncingId = ref(0);
const publishingId = ref(0);

const formatOptions = [
  { label: 'rpm', value: 'rpm' },
  { label: 'deb', value: 'deb' },
];

// 状态筛选：与原版“可用/停用”口径一致。
const statusOptions = [
  { label: '可用', value: 'enabled' },
  { label: '已停用', value: 'disabled' },
];

// 列配置：与原版「设置」一致，允许控制展示列并本地记忆。
const ALL_COLUMNS = [
  { colKey: 'name', title: '仓库名称', width: 190 },
  { colKey: 'package_format', title: '格式', width: 80 },
  { colKey: 'arch', title: '架构', width: 90 },
  { colKey: 'system', title: '系统/版本', width: 150, ellipsis: true },
  { colKey: 'storage_node', title: '存储节点', width: 120, ellipsis: true },
  { colKey: 'package_count', title: '软件包数量', width: 100 },
  { colKey: 'content_bytes_display', title: '内容大小', width: 100 },
  { colKey: 'last_sync_display', title: '最近同步', width: 150 },
  { colKey: 'published_display', title: '发布版本', width: 110, ellipsis: true },
  { colKey: 'mirror_path', title: '镜像路径', width: 180, ellipsis: true },
  { colKey: 'source_count', title: '上游源', width: 80 },
  { colKey: 'status', title: '状态', width: 80 },
  { colKey: 'updated', title: '更新时间', width: 150 },
  { colKey: 'action', title: '操作', width: 200, fixed: 'right' },
];
const FIXED_COLUMN_KEYS = ['action'];
// 默认展示与原版仓库列表一致的核心列；镜像路径/上游源/更新时间可在列配置里开启。
const DEFAULT_VISIBLE_COLUMNS = [
  'name', 'package_format', 'arch', 'system', 'storage_node',
  'package_count', 'content_bytes_display', 'last_sync_display', 'published_display', 'status',
];
const COLUMN_STORAGE_KEY = 'repo-list-visible-columns';

function loadVisibleColumns(): string[] {
  try {
    const raw = localStorage.getItem(COLUMN_STORAGE_KEY);
    if (!raw) return [...DEFAULT_VISIBLE_COLUMNS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_VISIBLE_COLUMNS];
    const valid = parsed.filter(
      (key) => typeof key === 'string' && ALL_COLUMNS.some((column) => column.colKey === key),
    );
    return valid.length ? valid : [...DEFAULT_VISIBLE_COLUMNS];
  } catch {
    return [...DEFAULT_VISIBLE_COLUMNS];
  }
}

const visibleColumns = ref<string[]>(loadVisibleColumns());
const columnVisible = ref(false);
const columnOptions = ALL_COLUMNS.filter((column) => !FIXED_COLUMN_KEYS.includes(column.colKey)).map(
  (column) => ({ label: column.title, value: column.colKey }),
);
const columns = computed(() =>
  ALL_COLUMNS.filter(
    (column) => FIXED_COLUMN_KEYS.includes(column.colKey) || visibleColumns.value.includes(column.colKey),
  ),
);

function saveColumns() {
  localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(visibleColumns.value));
}

function resetColumns() {
  visibleColumns.value = [...DEFAULT_VISIBLE_COLUMNS];
  saveColumns();
}

// ---------- 批量 Repo 配置（对应原版「批量 Repo 配置 / 导入仓库定义」） ----------
const batchVisible = ref(false);
const batching = ref(false);
const batchText = ref('');
const batchItems = ref<Array<Record<string, unknown>>>([]);
const batchPreview = ref<Array<{ name: string; package_format: string; arch: string; mirror_path: string }>>([]);
const previewColumns = [
  { colKey: 'name', title: '名称', width: 180 },
  { colKey: 'package_format', title: '格式', width: 90 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'mirror_path', title: '镜像路径', ellipsis: true },
];
const BATCH_SAMPLE = JSON.stringify(
  [
    {
      name: 'rhel9-base-x86_64',
      package_format: 'rpm',
      arch: 'x86_64',
      mirror_path: '/repo/rhel9/x86_64',
      description: 'RHEL 9 基础源（示例：rpm 系任意发行版均可）',
    },
    {
      name: 'ubuntu22-main',
      package_format: 'deb',
      arch: 'x86_64',
      mirror_path: '/repo/ubuntu22/main',
      description: 'Ubuntu 22 main 源（示例：deb 系）',
    },
  ],
  null,
  2,
);

function openBatch() {
  if (!batchText.value) batchText.value = BATCH_SAMPLE;
  batchVisible.value = true;
}

function fillBatchSample() {
  batchText.value = BATCH_SAMPLE;
}

// 定义变更后必须重新预览，避免「预览的是旧的、提交的是新的」。
watch(batchText, () => {
  batchItems.value = [];
  batchPreview.value = [];
});

// 第一步：解析并校验定义，展示预览（对应原版「预览导入」）。
function previewBatch() {
  let parsed: unknown;
  try {
    parsed = JSON.parse(batchText.value || '[]');
  } catch {
    MessagePlugin.warning('仓库定义不是合法 JSON');
    return;
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const items = list as Array<Record<string, any>>;
  if (!items.length) {
    MessagePlugin.warning('请先填写至少一条仓库定义');
    return;
  }
  const incomplete = items.filter(
    (item) =>
      !String(item.name || '').trim() ||
      !String(item.package_format || '').trim() ||
      !String(item.arch || '').trim() ||
      !String(item.mirror_path || '').trim(),
  );
  if (incomplete.length) {
    MessagePlugin.warning(`${incomplete.length} 条缺少 name / package_format / arch / mirror_path`);
    return;
  }
  batchItems.value = items;
  batchPreview.value = items.map((item) => ({
    name: String(item.name),
    package_format: String(item.package_format),
    arch: String(item.arch),
    mirror_path: String(item.mirror_path),
  }));
}

function applyLocalFilters() {
  const filtered = allRepos.value.filter((item) => {
    if (archFilter.value && item.arch !== archFilter.value) return false;
    if (statusFilter.value === 'enabled' && item.status === 'disabled') return false;
    if (statusFilter.value === 'disabled' && item.status !== 'disabled') return false;
    return true;
  });
  total.value = filtered.length;
  const start = (page.value - 1) * pageSize.value;
  repos.value = filtered.slice(start, start + pageSize.value);
}

async function loadRepos() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    // 架构/状态后端暂未支持，按新模型在客户端过滤（仓库数量少，一次拉取即可）。
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const result = await fetchAllPages((page, pageSize) =>
      repositoryApi.list(projectId.value, {
        page,
        page_size: pageSize,
        package_format: formatFilter.value || undefined,
        keyword: keyword.value || undefined,
      }),
    );
    // 存储节点名称映射（原版「存储节点」列）；节点接口失败不影响仓库列表。
    if (!Object.keys(storageNodeNames.value).length) {
      try {
        const nodes = await storageNodeApi.list(projectId.value);
        storageNodeNames.value = Object.fromEntries(
          (nodes.list || []).map((node) => [node.id, node.name]),
        );
      } catch {
        storageNodeNames.value = {};
      }
    }
    allRepos.value = result.items.map((item) => ({
      ...item,
      system: [item.system_product, item.product_version].filter(Boolean).join(' ') || '-',
      storage_node:
        storageNodeNames.value[Number(item.primary_storage_node_id || 0)] ||
        (item.primary_storage_node_id ? `#${item.primary_storage_node_id}` : '本地'),
      package_count: item.package_count ?? 0,
      content_bytes_display: formatBytes(item.content_bytes || 0),
      last_sync_display: item.last_sync_at ? formatTime(item.last_sync_at, 'm') : '-',
      published_display: item.published_revision || '-',
    }));
    applyLocalFilters();
  } catch (error: any) {
    notifyError(error, '加载仓库失败');
  } finally {
    loading.value = false;
  }
}

// 第二步：用预览通过的完整定义提交（对应原版「确认导入」）。
async function submitBatch() {
  if (!projectId.value) return;
  if (!batchPreview.value.length) {
    MessagePlugin.warning('请先点击「预览」确认仓库定义');
    return;
  }
  const items = batchItems.value;
  batching.value = true;
  try {
    const res = await repositoryExtraApi.batchApply(projectId.value, items);
    const ok = res.list?.length || 0;
    const failures = res.failures || [];
    if (failures.length) {
      MessagePlugin.warning(
        `已应用 ${ok} 个，失败 ${failures.length} 条：${failures.slice(0, 2).map((item) => item.error).join('；')}`,
      );
    } else {
      MessagePlugin.success(`已应用 ${ok} 个仓库`);
    }
    batchVisible.value = false;
    await loadRepos();
  } catch (error: any) {
    notifyError(error, '批量配置失败');
  } finally {
    batching.value = false;
  }
}

function reload() {
  page.value = 1;
  loadRepos();
}

function clearFilters() {
  formatFilter.value = '';
  archFilter.value = '';
  statusFilter.value = '';
  keyword.value = '';
  page.value = 1;
  loadRepos();
}

function goDetail(row: Repository) {
  router.push({ path: `/manage/repositories/${row.id}`, query: { project_id: String(projectId.value || '') } });
}
function goSources() {
  router.push({ path: '/manage/repository-sources', query: { project_id: String(projectId.value || '') } });
}
function goNodes() {
  router.push({ path: '/manage/repository-nodes', query: { project_id: String(projectId.value || '') } });
}

async function sync(row: Repository) {
  syncingId.value = row.id;
  try {
    const data = await repositoryApi.triggerSync(row.id);
    MessagePlugin.success(`同步任务已创建：${data.task?.id ?? ''}`);
    loadRepos();
  } catch (error: any) {
    notifyError(error, '同步失败');
  } finally {
    syncingId.value = 0;
  }
}

async function publish(row: Repository) {
  publishingId.value = row.id;
  try {
    const data = await repositoryApi.publish(row.id);
    MessagePlugin.success(`发布任务已创建：${data.task?.id ?? ''}`);
    loadRepos();
  } catch (error: any) {
    notifyError(error, '发布失败');
  } finally {
    publishingId.value = 0;
  }
}

const deleteVisible = ref(false);
const deleteRow = ref<Repository | null>(null);
const deleteName = ref('');

// 安全删除：与原版一致，先核对当前包数与进行中任务，再输入仓库名确认。
async function onDelete(row: Repository) {
  let packages = 0;
  let tasks = 0;
  let keys = 0;
  let checkFailed = false;
  try {
    const [pkgData, taskData, keyData] = await Promise.all([
      repositoryApi.listPackages(row.id, { page: 1, page_size: 1 }),
      repositoryApi.listTasks(row.id, { page: 1, page_size: 100 }),
      repositoryExtraApi.listGPGKeys(row.id),
    ]);
    packages = pkgData.total || 0;
    tasks = (taskData.list || []).filter((item) => item.status === 'running' || item.status === 'pending').length;
    keys = (keyData.list || []).length;
  } catch {
    checkFailed = true;
  }
  if (checkFailed) {
    DialogPlugin.alert({
      header: '无法删除',
      body: '无法确认仓库是否为空，请刷新后重试。为避免误删，本次暂不允许继续。',
    });
    return;
  }
  if (packages > 0 || tasks > 0 || keys > 0) {
    DialogPlugin.alert({
      header: '不能删除',
      body: `当前仓库仍有 ${packages} 个当前软件包、${keys} 个 GPG 公钥、${tasks} 个进行中的任务，请先在仓库详情中处理后再删除。`,
    });
    return;
  }
  // 原版语义：删除需手动输入仓库名一致才可确认。
  deleteRow.value = row;
  deleteName.value = '';
  deleteVisible.value = true;
}

const deleteSaving = ref(false);
const deleteNameMismatch = computed(() => deleteName.value !== (deleteRow.value?.name || ''));

async function submitDelete() {
  if (!deleteRow.value || deleteNameMismatch.value) return;
  deleteSaving.value = true;
  try {
    await repositoryExtraApi.remove(deleteRow.value.id);
    MessagePlugin.success('仓库已删除');
    deleteVisible.value = false;
    loadRepos();
  } catch (error: any) {
    notifyError(error, '删除失败');
  } finally {
    deleteSaving.value = false;
  }
}

// 创建
const createVisible = ref(false);
const creating = ref(false);
const createFormRef = ref();
const createForm = reactive({ name: '', package_format: 'rpm', arch: 'x86_64', mirror_path: '', description: '' });
const createRules = {
  name: [
    { required: true, message: '请输入仓库名称', type: 'error' as const },
    { pattern: /^[A-Za-z0-9._+-]+$/, message: '仅支持字母、数字及 . _ + -', type: 'error' as const },
  ],
  mirror_path: [
    { required: true, message: '请输入镜像路径', type: 'error' as const },
    // 控制面要求镜像路径以 / 开头；在此拦截，避免提交后才收到 400。
    { pattern: /^\//, message: '镜像路径需以 / 开头，例如 /repo/oc9/x86_64', type: 'error' as const },
  ],
};

function openCreate() {
  Object.assign(createForm, { name: '', package_format: 'rpm', arch: 'x86_64', mirror_path: '', description: '' });
  createVisible.value = true;
}

async function submitCreate() {
  const valid = await createFormRef.value?.validate();
  if (valid !== true) return;
  creating.value = true;
  try {
    const mirrorPath = createForm.mirror_path.trim();
    await repositoryApi.create(projectId.value, {
      ...createForm,
      mirror_path: mirrorPath.startsWith('/') ? mirrorPath : `/${mirrorPath}`,
    });
    MessagePlugin.success('仓库已创建');
    createVisible.value = false;
    loadRepos();
  } catch (error: any) {
    notifyError(error, '创建失败');
  } finally {
    creating.value = false;
  }
}

onMounted(async () => {
  await bindScope();
  loadRepos();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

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

.create-tip {
  margin-bottom: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0 16px;
}

.batch-preview {
  margin-top: 12px;

  &__title {
    margin-bottom: 8px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.repo-empty {
  padding: 32px 0;
  color: var(--td-text-color-placeholder);
  text-align: center;

  p {
    margin: 8px 0 0;
    font-size: 14px;
  }
}
</style>
