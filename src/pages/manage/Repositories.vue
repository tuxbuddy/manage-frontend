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
            <t-button variant="text" size="small" :loading="publishing === row.id" @click="publish(row)">发布</t-button>
            <t-button variant="text" size="small" @click="openDelivery(row)">下发</t-button>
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

  <!-- 发布与下发 -->
  <t-dialog v-model:visible="deliveryVisible" :header="`发布与下发 · ${current?.name || ''}`" :footer="false" width="900px">
    <t-loading :loading="deliveryLoading">
      <h4 class="manage-section-title">发布版本</h4>
      <div class="manage-toolbar">
        <t-button variant="outline" size="small" :disabled="!current" @click="gcRevisions">回收旧版本</t-button>
        <t-button variant="outline" size="small" :disabled="!current" @click="downloadValidationReport">校验报告（CSV）</t-button>
      </div>
      <t-empty v-if="revisions.length === 0" title="尚未发布（先同步，再点仓库行的“发布”）" />
      <template v-else>
        <t-select v-model="selectedRevision" style="width: 380px" @change="loadNodeConfig">
          <t-option
            v-for="rev in revisions"
            :key="rev.id"
            :value="rev.revision_key"
            :label="`${rev.revision_key} · ${rev.package_count} 包${rev.signed ? ' · 已签名' : ''}`"
          />
        </t-select>
        <t-space size="small" align="center" style="margin-top: 8px">
          <t-tag :theme="selectedRevisionMeta?.signed ? 'success' : 'warning'">
            {{ selectedRevisionMeta?.signed ? 'GPG 已签名' : '未签名' }}
          </t-tag>
          <span v-if="nodeConfig" class="manage-tip">
            {{ nodeConfig.package_format }} · {{ nodeConfig.arch }} · {{ nodeConfig.revision_url }}
          </span>
        </t-space>

        <template v-if="nodeConfig">
          <h4 class="manage-section-title">节点配置</h4>
          <t-empty v-if="nodeConfig.files.length === 0" title="无需要下发的文件" />
          <div v-for="file in nodeConfig.files" :key="file.path" class="manage-file">
            <div class="manage-file-head">
              <code>{{ file.path }}</code>
              <t-button variant="text" size="small" @click="copyText(file.content)">复制</t-button>
            </div>
            <pre class="manage-code">{{ file.content }}</pre>
          </div>
          <p v-if="nodeConfig.commands.length" class="manage-tip">
            应用后执行：<code>{{ nodeConfig.commands.join(' && ') }}</code>
          </p>
        </template>

        <h4 class="manage-section-title">下发到节点</h4>
        <t-space align="center">
          <t-select
            v-model="selectedAgentIds"
            multiple
            filterable
            clearable
            style="width: 420px"
            placeholder="选择节点"
          >
            <t-option
              v-for="agent in agents"
              :key="agent.id"
              :value="agent.id"
              :label="`${agent.hostname} · ${agent.os_family || '?'} ${agent.arch || ''} · ${agent.ip}`"
            />
          </t-select>
          <t-button
            theme="primary"
            :disabled="!selectedRevision || selectedAgentIds.length === 0"
            :loading="distributing"
            @click="distribute"
          >
            下发所选版本
          </t-button>
        </t-space>
        <p class="manage-tip">
          后端会校验节点 OS 家族与架构：deb 仓库只能下发给 debian 系节点，rpm 仓库反之。agent 通过 HTTP 拉取配置并回报状态。
        </p>

        <t-loading :loading="distributionLoading">
          <t-empty v-if="distributions.length === 0" title="尚无下发记录" />
          <t-table v-else row-key="id" :data="distributions" :columns="distributionColumns" size="small">
            <template #status="{ row }">
              <t-tag :theme="row.status === 'applied' ? 'success' : row.status === 'failed' ? 'danger' : 'warning'">
                {{ row.status }}
              </t-tag>
            </template>
          </t-table>
        </t-loading>
      </template>
    </t-loading>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, repositoryApi, repositoryContentApi, downloadFile, type Agent, type NodeConfig, type Project, type Repository, type RepositoryDistribution, type RepositoryPackage, type RepositoryRevision, type UpstreamSource } from '@/manage/api';

const loading = ref(false);
const projects = ref<Project[]>([]);
const projectId = ref<number | undefined>(undefined);
const repos = ref<Repository[]>([]);
const syncing = ref(0);
const publishing = ref(0);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'name', title: '名称', width: 160 },
  { colKey: 'package_format', title: '格式', width: 90 },
  { colKey: 'arch', title: '架构', width: 110 },
  { colKey: 'mirror_path', title: '镜像路径', width: 180 },
  { colKey: 'source_count', title: '上游源', width: 90 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'action', title: '操作', width: 300 },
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

async function publish(row: Repository) {
  publishing.value = row.id;
  try {
    const data = await repositoryApi.publish(row.id);
    const task = data.task;
    const theme = task.status === 'success' ? 'success' : 'error';
    MessagePlugin[theme](`发布${task.status === 'success' ? '完成' : '失败'}：${task.summary}`);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '发布失败');
  } finally {
    publishing.value = 0;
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

// 发布版本 / 节点配置 / 下发
const deliveryVisible = ref(false);
const deliveryLoading = ref(false);
const revisions = ref<RepositoryRevision[]>([]);
const selectedRevision = ref('');
const nodeConfig = ref<NodeConfig | null>(null);
const agents = ref<Agent[]>([]);
const selectedAgentIds = ref<number[]>([]);
const distributing = ref(false);
const distributionLoading = ref(false);
const distributions = ref<RepositoryDistribution[]>([]);
const selectedRevisionMeta = computed(() =>
  revisions.value.find((item) => item.revision_key === selectedRevision.value),
);
const validationReportUrl = computed(() =>
  current.value ? repositoryContentApi.validationReportUrl(current.value.id) : '#');
async function gcRevisions() {
  if (!current.value) return;
  try {
    const result = await repositoryApi.gcRevisions(current.value.id);
    MessagePlugin.success(`已回收 ${result.removed ?? 0} 个旧版本`);
    const data = await repositoryApi.listRevisions(current.value.id, { page: 1, page_size: 20 });
    revisions.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '回收失败');
  }
}
async function downloadValidationReport() {
  if (!current.value) return;
  try {
    await downloadFile(validationReportUrl.value, `repository-${current.value.id}-validation.csv`);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下载校验报告失败');
  }
}
const distributionColumns = [
  { colKey: 'agent_hostname', title: '节点', width: 140 },
  { colKey: 'revision_key', title: '版本', ellipsis: true },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'message', title: '结果', ellipsis: true },
];

async function openDelivery(row: Repository) {
  current.value = row;
  deliveryVisible.value = true;
  deliveryLoading.value = true;
  selectedRevision.value = '';
  selectedAgentIds.value = [];
  nodeConfig.value = null;
  revisions.value = [];
  distributions.value = [];
  try {
    const data = await repositoryApi.listRevisions(row.id, { page: 1, page_size: 20 });
    revisions.value = data.list || [];
    if (revisions.value.length > 0) {
      selectedRevision.value = revisions.value[0].revision_key;
      await loadNodeConfig();
    }
    await Promise.all([loadAgents(), loadDistributions()]);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载发布信息失败');
  } finally {
    deliveryLoading.value = false;
  }
}
async function loadNodeConfig() {
  if (!current.value || !selectedRevision.value) return;
  try {
    const data = await repositoryApi.getNodeConfig(current.value.id, selectedRevision.value);
    nodeConfig.value = data.config;
  } catch (error: any) {
    nodeConfig.value = null;
    MessagePlugin.warning(error?.message || '加载节点配置失败');
  }
}
async function loadAgents() {
  try {
    const data = await manageApi.listAgents({ page: 1, page_size: 200 });
    agents.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载节点失败');
  }
}
async function loadDistributions() {
  if (!current.value) return;
  distributionLoading.value = true;
  try {
    const data = await repositoryApi.listDistributions(current.value.id, { page: 1, page_size: 50 });
    distributions.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载下发记录失败');
  } finally {
    distributionLoading.value = false;
  }
}
async function distribute() {
  if (!current.value || !selectedRevision.value) return;
  distributing.value = true;
  try {
    const data = await repositoryApi.createDistribution(current.value.id, {
      agent_ids: selectedAgentIds.value,
      revision: selectedRevision.value,
    });
    MessagePlugin.success(`已下发 ${data.list.length} 个节点`);
    selectedAgentIds.value = [];
    await loadDistributions();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下发失败');
  } finally {
    distributing.value = false;
  }
}
function copyText(text: string) {
  navigator.clipboard
    ?.writeText(text)
    .then(() => MessagePlugin.success('已复制'))
    .catch(() => MessagePlugin.error('复制失败'));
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
.manage-section-title {
  margin: 16px 0 8px;
  font-size: 14px;
  font-weight: 600;
}
.manage-file {
  margin-bottom: 8px;
  border: 1px solid #e7e7e7;
  border-radius: 4px;
}
.manage-file-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  background: #f7f7f7;
}
.manage-code {
  margin: 0;
  padding: 8px;
  max-height: 160px;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>