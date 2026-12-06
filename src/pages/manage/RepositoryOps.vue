<template>
  <t-card :bordered="false" title="仓库运维">
    <template #actions>
      <t-select v-model="projectId" style="width: 200px" placeholder="项目" @change="loadRepositories">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-select v-model="repositoryId" style="width: 220px" placeholder="仓库" @change="loadAll">
        <t-option v-for="repo in repositories" :key="repo.id" :value="repo.id" :label="`${repo.name}（${repo.package_format}）`" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="loadAll">刷新</t-button>
      <t-button variant="outline" :disabled="!repositoryId" @click="syncAsync">后台同步</t-button>
      <t-button variant="outline" :disabled="!repositoryId" @click="publishAsync">后台发布</t-button>
      <t-button theme="danger" variant="outline" :disabled="!repositoryId" @click="removeRepository">删除仓库</t-button>
    </template>

    <t-empty v-if="!repositoryId" title="请选择项目和仓库" />
    <template v-else>
      <t-row :gutter="16">
        <t-col :span="6">
          <t-card :bordered="false" title="定时同步" size="small">
            <t-form :data="scheduleForm" label-align="top" @submit="saveSchedule">
              <t-form-item label="间隔（秒，最小 60）">
                <t-input-number v-model="scheduleForm.interval_sec" :min="60" :step="60" style="width: 100%" />
              </t-form-item>
              <t-form-item label="启用">
                <t-switch v-model="scheduleForm.enabled" />
              </t-form-item>
              <div class="manage-dialog-actions">
                <t-button theme="primary" type="submit" :loading="scheduleSaving">保存</t-button>
                <t-button variant="outline" @click="pauseSchedule">暂停</t-button>
                <t-button variant="outline" @click="resumeSchedule">恢复</t-button>
              </div>
            </t-form>
            <p v-if="schedule" class="manage-tip">
              下次执行：{{ formatTime(schedule.next_run_at as number) }}；上次：{{ schedule.last_run_at ? formatTime(schedule.last_run_at as number) : '-' }}
            </p>
          </t-card>
        </t-col>
        <t-col :span="6">
          <t-card :bordered="false" title="包安装" size="small">
            <t-form :data="installForm" label-align="top" @submit="installPackages">
              <t-form-item label="目标节点">
                <t-select v-model="installForm.agent_ids" multiple filterable clearable>
                  <t-option v-for="agent in agents" :key="agent.id" :value="agent.id"
                    :label="`${agent.hostname || agent.ip}（${agent.ip}）`" />
                </t-select>
              </t-form-item>
              <t-form-item label="包名（逗号/换行分隔）">
                <t-textarea v-model="installForm.packagesText" :autosize="{ minRows: 2, maxRows: 4 }" />
              </t-form-item>
              <t-form-item label="动作">
                <t-select v-model="installForm.action">
                  <t-option value="install" label="安装" />
                  <t-option value="remove" label="卸载" />
                </t-select>
              </t-form-item>
              <t-button theme="primary" type="submit" :loading="installing">下发安装任务</t-button>
            </t-form>
          </t-card>
        </t-col>
      </t-row>

      <t-card :bordered="false" title="存储节点" size="small" class="manage-section">
        <div class="manage-toolbar">
          <t-button variant="outline" @click="openNode">新建节点</t-button>
        </div>
        <t-table row-key="id" size="small" :data="storageNodes" :columns="nodeColumns">
          <template #node_action="{ row }">
            <t-space size="small">
              <t-button variant="text" size="small" @click="probeNode(row)">探测</t-button>
              <t-button variant="text" size="small" @click="distributeNode(row)">分发最新版本</t-button>
              <t-button variant="text" size="small" theme="danger" @click="removeNode(row)">删除</t-button>
            </t-space>
          </template>
        </t-table>
      </t-card>

      <t-card :bordered="false" title="GPG 公钥" size="small" class="manage-section">
        <div class="manage-toolbar">
          <t-input v-model="gpgName" placeholder="密钥名称（可选）" style="width: 160px" />
          <t-button variant="outline" @click="openGPG">登记公钥</t-button>
        </div>
        <t-table row-key="id" size="small" :data="gpgKeys" :columns="gpgColumns">
          <template #gpg_action="{ row }">
            <t-button variant="text" size="small" theme="danger" @click="removeGPG(row.id)">删除</t-button>
          </template>
        </t-table>
      </t-card>

      <t-card :bordered="false" title="任务" size="small" class="manage-section">
        <t-table row-key="id" size="small" :data="tasks" :columns="taskColumns">
          <template #task_action="{ row }">
            <t-space size="small">
              <t-button variant="text" size="small" @click="openTask(row)">日志</t-button>
              <t-button v-if="['running','pending'].includes(row.status)" variant="text" size="small" theme="danger" @click="cancelTask(row)">取消</t-button>
              <t-button v-if="['failed','partial','canceled'].includes(row.status)" variant="text" size="small" @click="retryTask(row)">重试</t-button>
            </t-space>
          </template>
        </t-table>
      </t-card>

      <t-card :bordered="false" title="包索引" size="small" class="manage-section">
        <div class="manage-toolbar">
          <t-input v-model="packageKeyword" placeholder="包名 / 摘要" clearable style="width: 240px" @enter="loadPackages" />
          <t-button variant="outline" @click="loadPackages">查询</t-button>
          <t-link theme="primary" :href="inventoryExportUrl" target="_blank">导出 CSV</t-link>
        </div>
        <t-table row-key="id" size="small" :data="packages" :columns="packageColumns">
          <template #pkg_action="{ row }">
            <t-space size="small">
              <t-button v-if="!row.quarantined" variant="text" size="small" theme="warning" @click="quarantine(row)">隔离</t-button>
              <t-button v-else variant="text" size="small" @click="release(row)">解除隔离</t-button>
              <t-button variant="text" size="small" theme="danger" @click="removePackage(row)">删除</t-button>
            </t-space>
          </template>
        </t-table>
        <div v-if="packageTotal > 0" class="manage-pager">
          <t-pagination v-model="packagePage" v-model:pageSize="packagePageSize" :total="packageTotal" @change="loadPackages" />
        </div>
      </t-card>
    </template>

    <t-dialog v-model:visible="gpgVisible" header="登记 GPG 公钥" :footer="false" width="680px">
      <t-form :data="gpgForm" label-align="top" @submit="submitGPG">
        <t-form-item label="名称"><t-input v-model="gpgForm.name" /></t-form-item>
        <t-form-item label="ASCII-armored 公钥">
          <t-textarea v-model="gpgForm.public_key" :autosize="{ minRows: 8, maxRows: 16 }" />
        </t-form-item>
        <div class="manage-dialog-actions">
          <t-button variant="outline" @click="gpgVisible = false">取消</t-button>
          <t-button theme="primary" type="submit" :loading="gpgSaving">登记</t-button>
        </div>
      </t-form>
    </t-dialog>

    <t-dialog v-model:visible="nodeVisible" header="新建存储节点" :footer="false" width="520px">
      <t-form :data="nodeForm" label-align="top" @submit="submitNode">
        <t-form-item label="名称"><t-input v-model="nodeForm.name" /></t-form-item>
        <t-form-item label="类型">
          <t-select v-model="nodeForm.kind">
            <t-option value="local" label="local（本机目录）" />
            <t-option value="remote" label="remote（repository-node）" />
          </t-select>
        </t-form-item>
        <t-form-item label="根目录（local）"><t-input v-model="nodeForm.root_path" /></t-form-item>
        <t-form-item label="Base URL（remote）"><t-input v-model="nodeForm.base_url" placeholder="http://10.0.0.5:19090" /></t-form-item>
        <div class="manage-dialog-actions">
          <t-button variant="outline" @click="nodeVisible = false">取消</t-button>
          <t-button theme="primary" type="submit" :loading="nodeSaving">创建</t-button>
        </div>
      </t-form>
    </t-dialog>

    <t-drawer v-model:visible="taskVisible" :header="`任务日志 · #${taskDetail?.task?.id || ''}`" size="720px" :footer="false">
      <p v-if="taskDetail" class="manage-tip">{{ taskDetail.task.status }} · {{ taskDetail.task.summary }}</p>
      <t-timeline v-if="taskDetail">
        <t-timeline-item v-for="log in taskDetail.logs" :key="log.id" :label="formatTime(log.created_at)">
          {{ log.message }}
        </t-timeline-item>
      </t-timeline>
    </t-drawer>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import {
  manageApi,
  repositoryApi,
  repositoryExtraApi,
  storageNodeApi,
  type Agent,
  type Project,
  type Repository,
  type RepositoryPackage,
  type RepositoryTask,
  type RepositoryTaskLog,
  type StorageNode,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

const projects = ref<Project[]>([]);
const projectId = ref(0);
const repositories = ref<Repository[]>([]);
const repositoryId = ref(0);
const agents = ref<Agent[]>([]);
const loading = ref(false);

const schedule = ref<Record<string, unknown> | null>(null);
const scheduleForm = reactive({ interval_sec: 3600, enabled: true });
const scheduleSaving = ref(false);

const gpgKeys = ref<Array<Record<string, unknown>>>([]);
const gpgColumns = [
  { colKey: 'name', title: '名称', width: 180 },
  { colKey: 'fingerprint', title: '指纹', width: 320, ellipsis: true },
  { colKey: 'gpg_action', title: '操作', width: 100 },
];
const gpgVisible = ref(false);
const gpgSaving = ref(false);
const gpgName = ref('');
const gpgForm = reactive({ name: '', public_key: '' });

const storageNodes = ref<StorageNode[]>([]);
const nodeColumns = [
  { colKey: 'name', title: '名称', width: 150 },
  { colKey: 'kind', title: '类型', width: 90 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'base_url', title: '地址', ellipsis: true },
  { colKey: 'root_path', title: '根目录', ellipsis: true },
  { colKey: 'node_action', title: '操作', width: 240 },
];
const nodeVisible = ref(false);
const nodeSaving = ref(false);
const nodeForm = reactive({ name: '', kind: 'local', root_path: '', base_url: '' });

const tasks = ref<RepositoryTask[]>([]);
const taskColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'type', title: '类型', width: 170 },
  { colKey: 'status', title: '状态', width: 110 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'created_at_display', title: '时间', width: 170 },
  { colKey: 'task_action', title: '操作', width: 190 },
];
const taskVisible = ref(false);
const taskDetail = ref<{ task: RepositoryTask; logs: RepositoryTaskLog[] } | null>(null);

const packages = ref<RepositoryPackage[]>([]);
const packageTotal = ref(0);
const packagePage = ref(1);
const packagePageSize = ref(20);
const packageKeyword = ref('');
const packageColumns = [
  { colKey: 'name', title: '包名', width: 200 },
  { colKey: 'version', title: '版本', width: 150 },
  { colKey: 'release', title: 'Release', width: 130 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'location', title: '路径', ellipsis: true },
  { colKey: 'pkg_action', title: '操作', width: 180 },
];
const inventoryExportUrl = computed(() => (repositoryId.value ? repositoryExtraApi.inventoryExportUrl(repositoryId.value) : '#'));

const installForm = reactive({ agent_ids: [] as number[], packagesText: '', action: 'install' });
const installing = ref(false);

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  if (!projectId.value && projects.value.length) projectId.value = projects.value[0].id;
}
async function loadRepositories() {
  if (!projectId.value) return;
  repositoryId.value = 0;
  const data = await repositoryApi.list(projectId.value, { page: 1, page_size: 100 });
  repositories.value = data.list || [];
  if (repositories.value.length) repositoryId.value = repositories.value[0].id;
  await loadAll();
}
async function syncAsync() {
  try {
    await repositoryExtraApi.syncAsync(repositoryId.value);
    MessagePlugin.success('同步任务已排队，稍后刷新任务列表');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '排队失败');
  }
}
async function publishAsync() {
  try {
    await repositoryExtraApi.publishAsync(repositoryId.value);
    MessagePlugin.success('发布任务已排队，稍后刷新任务列表');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '排队失败');
  }
}

async function loadNodes() {
  if (!projectId.value) return;
  const data = await storageNodeApi.list(projectId.value);
  storageNodes.value = data.list || [];
}
function openNode() {
  nodeForm.name = '';
  nodeForm.kind = 'local';
  nodeForm.root_path = '';
  nodeForm.base_url = '';
  nodeVisible.value = true;
}
async function submitNode() {
  nodeSaving.value = true;
  try {
    const result = await storageNodeApi.create(projectId.value, { ...nodeForm });
    if (result.token) {
      MessagePlugin.success('节点已创建；worker token：' + result.token);
    } else {
      MessagePlugin.success('节点已创建');
    }
    nodeVisible.value = false;
    await loadNodes();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建失败');
  } finally {
    nodeSaving.value = false;
  }
}
async function probeNode(row: StorageNode) {
  try {
    const result = await storageNodeApi.probe(row.id);
    MessagePlugin.success('探测结果：' + result.node.status + ' ' + result.node.message);
    await loadNodes();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '探测失败');
  }
}
async function distributeNode(row: StorageNode) {
  if (!repositoryId.value) return;
  try {
    await storageNodeApi.distribute(repositoryId.value, { node_id: row.id });
    MessagePlugin.success('已分发最新版本到 ' + row.name);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '分发失败');
  }
}
async function removeNode(row: StorageNode) {
  try {
    await storageNodeApi.remove(row.id);
    MessagePlugin.success('已删除');
    await loadNodes();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}

async function loadAll() {
  if (!repositoryId.value) return;
  loading.value = true;
  try {
    await Promise.all([loadSchedule(), loadGPG(), loadTasks(), loadPackages(), loadNodes()]);
  } finally {
    loading.value = false;
  }
}
async function loadSchedule() {
  try {
    const data = await repositoryExtraApi.getSchedule(repositoryId.value);
    schedule.value = data.schedule;
    scheduleForm.interval_sec = Number(data.schedule.interval_sec || 3600);
    scheduleForm.enabled = Boolean(data.schedule.enabled);
  } catch {
    schedule.value = null;
  }
}
async function saveSchedule() {
  scheduleSaving.value = true;
  try {
    await repositoryExtraApi.upsertSchedule(repositoryId.value, {
      interval_sec: scheduleForm.interval_sec, enabled: scheduleForm.enabled,
    });
    MessagePlugin.success('定时同步已保存');
    await loadSchedule();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存失败');
  } finally {
    scheduleSaving.value = false;
  }
}
async function pauseSchedule() {
  await repositoryExtraApi.pauseSchedule(repositoryId.value);
  await loadSchedule();
}
async function resumeSchedule() {
  await repositoryExtraApi.resumeSchedule(repositoryId.value);
  await loadSchedule();
}

async function loadGPG() {
  const data = await repositoryExtraApi.listGPGKeys(repositoryId.value);
  gpgKeys.value = data.list || [];
}
function openGPG() {
  gpgForm.name = gpgName.value;
  gpgForm.public_key = '';
  gpgVisible.value = true;
}
async function submitGPG() {
  gpgSaving.value = true;
  try {
    await repositoryExtraApi.createGPGKey(repositoryId.value, { ...gpgForm });
    MessagePlugin.success('公钥已登记');
    gpgVisible.value = false;
    await loadGPG();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '登记失败');
  } finally {
    gpgSaving.value = false;
  }
}
async function removeGPG(id: number) {
  await repositoryExtraApi.deleteGPGKey(repositoryId.value, id);
  MessagePlugin.success('已删除');
  await loadGPG();
}

async function loadTasks() {
  const data = await repositoryApi.listTasks(repositoryId.value, { page: 1, page_size: 50 });
  tasks.value = (data.list || []).map((row) => ({ ...row, created_at_display: formatTime(row.created_at) }));
}
async function openTask(row: RepositoryTask) {
  try {
    const data = await repositoryExtraApi.taskDetail(repositoryId.value, row.id);
    taskDetail.value = data;
    taskVisible.value = true;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载日志失败');
  }
}
async function cancelTask(row: RepositoryTask) {
  await repositoryExtraApi.cancelTask(repositoryId.value, row.id);
  MessagePlugin.success('已取消');
  await loadTasks();
}
async function retryTask(row: RepositoryTask) {
  await repositoryExtraApi.retryTask(repositoryId.value, row.id);
  MessagePlugin.success('已触发重试');
  await loadTasks();
}

async function loadPackages() {
  const data = await repositoryApi.listPackages(repositoryId.value, {
    page: packagePage.value, page_size: packagePageSize.value,
    keyword: packageKeyword.value || undefined,
  });
  packages.value = data.list || [];
  packageTotal.value = data.total || 0;
}
async function quarantine(row: RepositoryPackage) {
  await repositoryExtraApi.quarantine(repositoryId.value, row.id, 'manual quarantine');
  MessagePlugin.success('已隔离');
  await loadPackages();
}
async function release(row: RepositoryPackage) {
  await repositoryExtraApi.release(repositoryId.value, row.id);
  MessagePlugin.success('已解除隔离');
  await loadPackages();
}
async function removePackage(row: RepositoryPackage) {
  const dialog = DialogPlugin.confirm({
    header: '删除包',
    body: `确认删除「${row.name}-${row.version}」？会同时删除镜像包体。`,
    onConfirm: async () => {
      try {
        await repositoryExtraApi.removePackage(repositoryId.value, row.id);
        MessagePlugin.success('已删除');
        await loadPackages();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
      dialog.hide();
    },
  });
}

function removeRepository() {
  const repo = repositories.value.find((item) => item.id === repositoryId.value);
  const dialog = DialogPlugin.confirm({
    header: '删除仓库',
    body: `确认删除仓库「${repo?.name || ''}」？有运行中任务时会被拒绝。`,
    onConfirm: async () => {
      try {
        await repositoryExtraApi.remove(repositoryId.value);
        MessagePlugin.success('仓库已删除');
        await loadRepositories();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
      dialog.hide();
    },
  });
}

async function installPackages() {
  installing.value = true;
  try {
    const packagesList = installForm.packagesText.split(/[\s,，]+/).filter(Boolean);
    if (packagesList.length === 0) throw new Error('请输入包名');
    await repositoryExtraApi.install(repositoryId.value, {
      agent_ids: installForm.agent_ids, packages: packagesList, action: installForm.action,
    });
    MessagePlugin.success('安装任务已下发，可在运维任务页查看');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下发失败');
  } finally {
    installing.value = false;
  }
}

onMounted(async () => {
  try {
    await loadProjects();
    const agentData = await manageApi.listAgents({ page: 1, page_size: 200 });
    agents.value = agentData.list || [];
    await loadRepositories();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>