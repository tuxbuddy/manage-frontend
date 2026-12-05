<template>
  <t-card :bordered="false" title="软件仓库">
    <template #actions>
      <t-space>
        <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="reload">
          <t-option v-for="project in projects" :key="project.id" :value="project.id" :label="project.name" />
        </t-select>
        <t-button theme="primary" :disabled="!projectId" @click="openCreate">新建仓库</t-button>
      </t-space>
    </template>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && repos.length === 0" title="暂无仓库（先选择项目并新建）" />
      <t-table v-else row-key="id" hover stripe :data="repos" :columns="columns">
        <template #package_format="{ row }">
          <t-tag :theme="row.package_format === 'deb' ? 'warning' : 'primary'" variant="light">{{ row.package_format }}</t-tag>
        </template>
        <template #status="{ row }">
          <t-tag :theme="row.status === 'enabled' ? 'success' : 'default'">{{ row.status }}</t-tag>
        </template>
        <template #action="{ row }">
          <t-space size="small">
            <t-button variant="text" size="small" @click="openSources(row)">上游源</t-button>
            <t-button variant="text" size="small" @click="openPackages(row)">包</t-button>
            <t-button variant="text" size="small" :loading="syncing === row.id" @click="sync(row)">同步</t-button>
          </t-space>
        </template>
      </t-table>
    </t-loading>
  </t-card>

  <!-- 新建仓库 -->
  <t-dialog v-model:visible="createVisible" header="新建仓库" :footer="false" width="480px">
    <t-form ref="createFormRef" :data="createForm" :rules="createRules" label-align="top" @submit="submitCreate">
      <t-form-item label="名称" name="name"><t-input v-model="createForm.name" placeholder="例如：el9 基础源" /></t-form-item>
      <t-form-item label="包格式" name="package_format">
        <t-select v-model="createForm.package_format">
          <t-option value="rpm" label="rpm（RHEL / CentOS / OpenCloudOS）" />
          <t-option value="deb" label="deb（Debian / Ubuntu）" />
        </t-select>
      </t-form-item>
      <t-form-item label="架构" name="arch">
        <t-input v-model="createForm.arch" placeholder="x86_64 / aarch64 / amd64 / noarch" />
      </t-form-item>
      <t-form-item label="镜像路径" name="mirror_path">
        <t-input v-model="createForm.mirror_path" placeholder="/repo/el9/x86_64" />
      </t-form-item>
      <t-form-item label="描述"><t-input v-model="createForm.description" /></t-form-item>
      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="createVisible = false">取消</t-button>
        <t-button theme="primary" type="submit" :loading="creating">创建</t-button>
      </div>
    </t-form>
  </t-dialog>

  <!-- 上游源 -->
  <t-dialog v-model:visible="sourcesVisible" :header="`上游源 · ${current?.name || ''}`" :footer="false" width="720px">
    <t-loading :loading="sourcesLoading">
      <t-empty v-if="sources.length === 0" title="暂无上游源" />
      <t-table v-else row-key="id" :data="sources" :columns="sourceColumns" size="small">
        <template #enabled="{ row }">
          <t-tag :theme="row.enabled ? 'success' : 'default'">{{ row.enabled ? '启用' : '停用' }}</t-tag>
        </template>
      </t-table>
    </t-loading>
    <t-divider>添加源</t-divider>
    <t-form :data="sourceForm" label-align="top" @submit="submitSource">
      <t-form-item label="名称"><t-input v-model="sourceForm.name" placeholder="例如：tuna" /></t-form-item>
      <t-form-item label="URL">
        <t-input v-model="sourceForm.url" placeholder="https://mirror.example.com/centos/9-stream/BaseOS/x86_64/os/" />
      </t-form-item>
      <t-form-item>
        <t-space>
          <t-button theme="primary" type="submit" :loading="sourceAdding">添加</t-button>
          <t-button variant="outline" :loading="checking" @click="checkSources">检查可达性</t-button>
        </t-space>
      </t-form-item>
    </t-form>
    <p class="manage-tip">检查 / 同步会针对该仓库所有启用的上游源执行；rpm 同步要求源提供 repodata/repomd.xml 与 gzip 的 primary。</p>
  </t-dialog>

  <!-- 包列表 -->
  <t-dialog v-model:visible="packagesVisible" :header="`包索引 · ${current?.name || ''}`" :footer="false" width="880px">
    <div class="manage-toolbar">
      <t-input v-model="packageKeyword" placeholder="包名 / 摘要" clearable style="width: 220px" @enter="reloadPackages" />
      <t-button variant="outline" @click="reloadPackages">查询</t-button>
    </div>
    <t-loading :loading="packagesLoading">
      <t-empty v-if="!packagesLoading && packages.length === 0" title="暂无包（请先执行同步）" />
      <t-table v-else row-key="id" :data="packages" :columns="packageColumns" size="small" />
    </t-loading>
    <div v-if="packageTotal > 0" class="manage-pager">
      <t-pagination v-model="packagePage" v-model:pageSize="packagePageSize" :total="packageTotal" @change="loadPackages" />
    </div>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, repositoryApi, type Project, type Repository, type RepositoryPackage, type UpstreamSource } from '@/manage/api';

const loading = ref(false);
const projects = ref<Project[]>([]);
const projectId = ref<number | undefined>(undefined);
const repos = ref<Repository[]>([]);
const syncing = ref(0);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'name', title: '名称', width: 160 },
  { colKey: 'package_format', title: '格式', width: 90 },
  { colKey: 'arch', title: '架构', width: 110 },
  { colKey: 'mirror_path', title: '镜像路径', width: 180 },
  { colKey: 'source_count', title: '上游源', width: 90 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'action', title: '操作', width: 200 },
];

async function loadProjects() {
  try {
    const data = await manageApi.listProjects({ page: 1, page_size: 100 });
    projects.value = data.list || [];
    if (!projectId.value && projects.value.length > 0) {
      projectId.value = projects.value[0].id;
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载项目失败');
  }
}
async function loadRepos() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await repositoryApi.list(projectId.value, { page: 1, page_size: 100 });
    repos.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载仓库失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  repos.value = [];
  loadRepos();
}

// 新建
const createVisible = ref(false);
const creating = ref(false);
const createFormRef = ref();
const createForm = reactive({ name: '', package_format: 'rpm', arch: 'x86_64', mirror_path: '', description: '' });
const createRules = {
  name: [{ required: true, message: '请输入仓库名称', type: 'error' as const }],
  arch: [{ required: true, message: '请输入架构', type: 'error' as const }],
  mirror_path: [{ required: true, message: '请输入镜像路径', type: 'error' as const }],
};
function openCreate() {
  createForm.name = '';
  createForm.package_format = 'rpm';
  createForm.arch = 'x86_64';
  createForm.mirror_path = '';
  createForm.description = '';
  createVisible.value = true;
}
async function submitCreate() {
  if (!projectId.value) return;
  const valid = await createFormRef.value?.validate();
  if (valid !== true) return;
  creating.value = true;
  try {
    await repositoryApi.create(projectId.value, { ...createForm });
    MessagePlugin.success('仓库已创建');
    createVisible.value = false;
    loadRepos();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建失败');
  } finally {
    creating.value = false;
  }
}

async function sync(row: Repository) {
  syncing.value = row.id;
  try {
    const data = await repositoryApi.triggerSync(row.id);
    const task = data.task;
    const theme = task.status === 'success' ? 'success' : 'warning';
    MessagePlugin[theme](`同步${task.status === 'success' ? '完成' : '部分完成'}：${task.summary}`);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '同步失败');
  } finally {
    syncing.value = 0;
  }
}

// 上游源
const current = ref<Repository | null>(null);
const sourcesVisible = ref(false);
const sourcesLoading = ref(false);
const sources = ref<UpstreamSource[]>([]);
const sourceAdding = ref(false);
const checking = ref(false);
const sourceForm = reactive({ name: '', url: '' });
const sourceColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'name', title: '名称', width: 140 },
  { colKey: 'url', title: 'URL', ellipsis: true },
  { colKey: 'enabled', title: '状态', width: 90 },
];
async function loadSources() {
  if (!current.value) return;
  sourcesLoading.value = true;
  try {
    const data = await repositoryApi.listSources(current.value.id);
    sources.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载上游源失败');
  } finally {
    sourcesLoading.value = false;
  }
}
async function openSources(row: Repository) {
  current.value = row;
  sourcesVisible.value = true;
  sourceForm.name = '';
  sourceForm.url = '';
  await loadSources();
}
async function submitSource() {
  if (!current.value) return;
  sourceAdding.value = true;
  try {
    await repositoryApi.createSource(current.value.id, { ...sourceForm });
    MessagePlugin.success('上游源已添加');
    sourceForm.name = '';
    sourceForm.url = '';
    await loadSources();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '添加失败');
  } finally {
    sourceAdding.value = false;
  }
}
async function checkSources() {
  if (!current.value) return;
  checking.value = true;
  try {
    const data = await repositoryApi.triggerCheck(current.value.id);
    MessagePlugin.info(`检查完成：${data.task.summary}`);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '检查失败');
  } finally {
    checking.value = false;
  }
}

// 包列表
const packagesVisible = ref(false);
const packagesLoading = ref(false);
const packages = ref<RepositoryPackage[]>([]);
const packageTotal = ref(0);
const packagePage = ref(1);
const packagePageSize = ref(20);
const packageKeyword = ref('');
const packageColumns = [
  { colKey: 'name', title: '包名', width: 160 },
  { colKey: 'version', title: '版本', width: 130 },
  { colKey: 'release', title: 'Release', width: 110 },
  { colKey: 'arch', title: '架构', width: 90 },
  { colKey: 'size', title: '大小(B)', width: 100 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
];
async function loadPackages() {
  if (!current.value) return;
  packagesLoading.value = true;
  try {
    const data = await repositoryApi.listPackages(current.value.id, {
      page: packagePage.value,
      page_size: packagePageSize.value,
      keyword: packageKeyword.value || undefined,
    });
    packages.value = data.list || [];
    packageTotal.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载包索引失败');
  } finally {
    packagesLoading.value = false;
  }
}
function reloadPackages() {
  packagePage.value = 1;
  loadPackages();
}
async function openPackages(row: Repository) {
  current.value = row;
  packagesVisible.value = true;
  packageKeyword.value = '';
  packagePage.value = 1;
  await loadPackages();
}

onMounted(async () => {
  await loadProjects();
  await loadRepos();
});
</script>

<style lang="less" scoped>
.manage-toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.manage-pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
.manage-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}
.manage-tip {
  margin: 8px 0 0;
  color: #999;
  font-size: 12px;
}
</style>