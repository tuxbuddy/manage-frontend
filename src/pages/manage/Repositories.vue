<template>
  <!-- 仓库管理：复刻原版 index.vue（标题计数 + 上游源/仓库节点入口 + 筛选 + 仓库表 +
       行内同步/发布 + 安全删除）。详情、下发、任务请进仓库详情页。 -->
  <div class="page-container">
    <div class="repo-page-header">
      <div class="repo-page-header__left">
        <span class="repo-page-header__title">软件仓库</span>
        <span class="repo-page-header__count">{{ total }} 个仓库</span>
      </div>
      <t-space size="10px">
        <t-button variant="text" @click="goSources">
          <template #icon><t-icon name="link" /></template>
          上游源
        </t-button>
        <t-button variant="text" @click="goNodes">
          <template #icon><t-icon name="server" /></template>
          仓库节点
        </t-button>
        <t-button variant="outline" @click="reload">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
        <t-button theme="primary" @click="openCreate">
          <template #icon><t-icon name="add" /></template>
          创建仓库
        </t-button>
      </t-space>
    </div>

    <SearchBox :show-query="false">
      <t-form-item label="包格式">
        <t-select v-model="formatFilter" clearable :options="formatOptions" style="width: 140px" @change="reload" />
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" clearable placeholder="名称或描述" @enter="reload" @clear="reload" />
      </t-form-item>
    </SearchBox>

    <t-table row-key="id" :data="repos" :columns="columns" :loading="loading" stripe hover :empty="'暂无仓库（可先创建）'">
      <template #name="{ row }">
        <t-link theme="primary" @click="goDetail(row)">{{ row.name }}</t-link>
      </template>
      <template #package_format="{ row }">
        <t-tag :theme="row.package_format === 'deb' ? 'warning' : 'primary'" light>{{ row.package_format }}</t-tag>
      </template>
      <template #status="{ row }">
        <t-tag :theme="row.status === 'disabled' ? 'default' : 'success'" light>
          {{ row.status === 'disabled' ? '已停用' : '可用' }}
        </t-tag>
      </template>
      <template #updated="{ row }">{{ formatTime(row.updated_at, 'm') }}</template>
      <template #action="{ row }">
        <t-space size="8px" separator="|">
          <t-link theme="primary" @click="goDetail(row)">查看详情</t-link>
          <t-link :disabled="syncingId === row.id" @click="sync(row)">
            {{ syncingId === row.id ? '同步中…' : '同步' }}
          </t-link>
          <t-link :disabled="publishingId === row.id" @click="publish(row)">
            {{ publishingId === row.id ? '发布中…' : '发布' }}
          </t-link>
          <t-link theme="danger" @click="onDelete(row)">删除</t-link>
        </t-space>
      </template>
    </t-table>
    <t-pagination
      v-model="page"
      v-model:page-size="pageSize"
      :total="total"
      :page-size-options="[20, 50]"
      style="margin-top: 12px; justify-content: flex-end"
      @change="loadRepos"
    />

    <!-- 创建仓库 -->
    <t-dialog v-model:visible="createVisible" header="创建仓库" :footer="false" width="640px" :close-on-overlay-click="false" destroy-on-close>
      <t-alert theme="info" class="create-tip">
        创建后先配置上游源并同步，再发布生成不可变版本；镜像路径在项目内必须唯一。
      </t-alert>
      <t-form ref="createFormRef" :data="createForm" :rules="createRules" label-align="top" @submit="submitCreate">
        <t-form-item label="仓库名称" name="name" help="仅支持字母、数字及 . _ + -">
          <t-input v-model="createForm.name" placeholder="例如 oc9-base-x86_64" />
        </t-form-item>
        <div class="form-grid">
          <t-form-item label="包格式" name="package_format">
            <t-select v-model="createForm.package_format">
              <t-option value="rpm" label="rpm（RHEL / OpenCloudOS 系）" />
              <t-option value="deb" label="deb（Debian / Ubuntu 系）" />
            </t-select>
          </t-form-item>
          <t-form-item label="架构" name="arch">
            <t-select v-model="createForm.arch" :options="ARCH_OPTIONS" />
          </t-form-item>
          <t-form-item label="镜像路径" name="mirror_path">
            <t-input v-model="createForm.mirror_path" placeholder="/repo/oc9/x86_64" />
          </t-form-item>
        </div>
        <t-form-item label="描述">
          <t-textarea v-model="createForm.description" :autosize="{ minRows: 2 }" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="createVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="creating">创建</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>

    <!-- 安全删除：输入仓库名确认（复刻原版输入名匹配才能删） -->
    <t-dialog v-model:visible="deleteVisible" header="删除仓库" :footer="false" width="480px" :close-on-overlay-click="false">
      <t-alert theme="warning">
        这将永久删除仓库「{{ deleteRow?.name }}」，包括仓库内的软件包与发布版本，所有引用该仓库的功能将受到影响。
      </t-alert>
      <t-form label-align="top" @submit="submitDelete">
        <t-form-item label="请输入仓库名以确认删除">
          <t-input v-model="deleteName" :placeholder="deleteRow?.name" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="deleteVisible = false">取消</t-button>
            <t-button theme="danger" type="submit" :disabled="deleteNameMismatch" :loading="deleteSaving">删除</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  repositoryApi,
  repositoryExtraApi,
  type Repository,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { ARCH_OPTIONS } from '@/manage/terms';
import { useProjectScope } from '@/manage/projectScope';
import SearchBox from '@/manage/components/SearchBox.vue';

const route = useRoute();
const router = useRouter();
const { projectId, bindScope } = useProjectScope();

const repos = ref<Repository[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const formatFilter = ref('');
const keyword = ref('');
const loading = ref(false);
const syncingId = ref(0);
const publishingId = ref(0);

const formatOptions = [
  { label: 'rpm', value: 'rpm' },
  { label: 'deb', value: 'deb' },
];

const columns = [
  { colKey: 'name', title: '仓库名称', width: 220 },
  { colKey: 'package_format', title: '格式', width: 90 },
  { colKey: 'arch', title: '架构', width: 110 },
  { colKey: 'system', title: '系统/版本', width: 170, ellipsis: true },
  { colKey: 'mirror_path', title: '镜像路径', width: 200, ellipsis: true },
  { colKey: 'source_count', title: '上游源', width: 80 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'updated', title: '更新时间', width: 160 },
  { colKey: 'action', title: '操作', width: 240 },
];

async function loadRepos() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await repositoryApi.list(projectId.value, {
      page: page.value,
      page_size: pageSize.value,
      package_format: formatFilter.value || undefined,
      keyword: keyword.value || undefined,
    });
    repos.value = (data.list || []).map((item) => ({
      ...item,
      system: [item.system_product, item.product_version].filter(Boolean).join(' ') || '-',
    }));
    total.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载仓库失败');
  } finally {
    loading.value = false;
  }
}

function reload() {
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
    MessagePlugin.error(error?.message || '同步失败');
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
    MessagePlugin.error(error?.message || '发布失败');
  } finally {
    publishingId.value = 0;
  }
}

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

const deleteVisible = ref(false);
const deleteRow = ref<Repository | null>(null);
const deleteName = ref('');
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
    MessagePlugin.error(error?.message || '删除失败');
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
    MessagePlugin.error(error?.message || '创建失败');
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
</style>
