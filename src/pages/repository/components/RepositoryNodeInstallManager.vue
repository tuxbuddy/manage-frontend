<!-- eslint-disable vue/no-v-model-argument -->
<template>
  <t-dialog
    v-model:visible="dialogVisible"
    header="安装 / 升级仓库节点"
    width="1080px"
    :footer="false"
    :close-on-overlay-click="false"
  >
    <t-alert theme="info">
      Node RPM 来自当前项目的标准 YUM/DNF 安装源。TMS 只下发安装命令，目标 Agent 从不可变 Revision
      下载并安装；注册白名单默认拒绝未授权 Agent。已绑定的在线 Agent 会复用原 Node ID 并轮换证书，
      不会创建第二套节点身份。
    </t-alert>

    <t-loading :loading="loading" size="small">
      <t-tabs v-model="activeTab" class="manager-tabs">
        <t-tab-panel value="install" label="安装节点">
          <t-form ref="installFormRef" :data="installForm" :rules="installRules" label-align="top">
            <div class="form-grid">
              <t-form-item label="目标 Agent" name="tms_agent_id">
                <t-select
                  v-model="installForm.tms_agent_id"
                  :options="agentOptions"
                  placeholder="选择已连接的 TMS Agent"
                  filterable
                  @change="fillTargetAddresses"
                />
              </t-form-item>
              <t-form-item label="目标架构" name="expected_architecture">
                <t-select v-model="installForm.expected_architecture" :options="architectureOptions" />
              </t-form-item>
              <t-form-item label="Node RPM 版本" name="artifact_id">
                <t-select
                  v-model="installForm.artifact_id"
                  :options="artifactOptions"
                  placeholder="默认由服务端按 RPM EVR 选择最新版本"
                  clearable
                />
              </t-form-item>
              <t-form-item label="节点名称" name="name">
                <t-input v-model="installForm.name" placeholder="例如 repository-node-03" clearable />
              </t-form-item>
            </div>
            <t-form-item label="说明">
              <t-textarea v-model="installForm.description" :autosize="{ minRows: 2, maxRows: 3 }" />
            </t-form-item>
            <div class="form-grid">
              <t-form-item label="控制地址" name="control_base_url">
                <t-input v-model="installForm.control_base_url" placeholder="https://node-host:19443" clearable />
              </t-form-item>
              <t-form-item label="发布地址" name="publish_base_url">
                <t-input
                  v-model="installForm.publish_base_url"
                  placeholder="http://node-host:18090/repositories"
                  clearable
                />
              </t-form-item>
            </div>
            <t-form-item label="TLS Server Name" name="tls_server_name">
              <t-input v-model="installForm.tls_server_name" placeholder="节点证书中的 DNS 名称或 IP" clearable />
            </t-form-item>
            <div class="action-row">
              <span>安装前会再次检查 Agent 在线、白名单、架构、Artifact 和不可变 Revision。</span>
              <t-button theme="primary" :loading="installing" @click="installNode">通过 TMS 安装 / 升级</t-button>
            </div>
          </t-form>
        </t-tab-panel>

        <t-tab-panel value="source" label="Node RPM 安装源">
          <div class="section-head">
            <div>
              <strong>安装源配置</strong>
              <span>每个架构只能启用一个系统管理的 NODE_RPM 仓库。</span>
            </div>
          </div>
          <t-form :data="sourceForm" layout="inline" label-align="top">
            <t-form-item label="架构">
              <t-select v-model="sourceForm.architecture" :options="architectureOptions" @change="sourceChanged" />
            </t-form-item>
            <t-form-item label="私有仓库">
              <t-select
                v-model="sourceForm.repository_id"
                :options="repositoryOptions"
                placeholder="选择上传型私有仓库"
                filterable
                @change="loadNodePackages"
              />
            </t-form-item>
            <t-form-item label="状态">
              <t-select v-model="sourceForm.status" :options="sourceStatusOptions" />
            </t-form-item>
            <t-form-item label=" ">
              <t-button :loading="savingSource" @click="saveInstallSource">保存安装源</t-button>
            </t-form-item>
          </t-form>

          <t-table row-key="id" :data="installSources" :columns="sourceColumns" :pagination="null">
            <template #architecture="{ row }">{{ architectureText(row.architecture) }}</template>
            <template #repository_id="{ row }">{{ repositoryName(row.repository_id) }}</template>
            <template #status="{ row }">
              <t-tag :theme="row.status === 'ENABLED' ? 'success' : 'default'">{{ row.status }}</t-tag>
            </template>
          </t-table>

          <div class="section-head artifact-head">
            <div>
              <strong>发布 Artifact</strong>
              <span>从安装源当前不可变 Revision 中登记已发布的 旧系统-repository-node RPM。</span>
            </div>
          </div>
          <t-form :data="artifactForm" layout="inline" label-align="top">
            <t-form-item label="已发布软件包">
              <t-select
                v-model="artifactForm.package_id"
                :options="packageOptions"
                placeholder="选择 Node RPM"
                filterable
              />
            </t-form-item>
            <t-form-item label="Build Commit">
              <t-input v-model="artifactForm.build_commit" placeholder="构建 Commit（至少 7 位）" clearable />
            </t-form-item>
            <t-form-item label=" ">
              <t-button :loading="registeringArtifact" @click="registerArtifact">登记 Artifact</t-button>
            </t-form-item>
          </t-form>
          <t-table row-key="id" :data="repositoryArtifacts" :columns="artifactColumns" :pagination="null">
            <template #version="{ row }">{{ artifactVersion(row) }}</template>
            <template #architecture="{ row }">{{ architectureText(row.architecture) }}</template>
            <template #sha256="{ row }"
              ><code>{{ shortValue(row.sha256) }}</code></template
            >
            <template #revision_id="{ row }"
              ><code>{{ shortValue(row.revision_id) }}</code></template
            >
            <template #installation="{ row }">
              <t-tag :theme="isCurrentInstallSourceArtifact(row) ? 'success' : 'default'">
                {{ isCurrentInstallSourceArtifact(row) ? '当前安装源' : '历史记录（不可选安装）' }}
              </t-tag>
            </template>
            <template #op="{ row }">
              <t-space size="small">
                <t-button variant="text" size="small" @click="copyArtifactURL(row)">复制地址</t-button>
                <t-button variant="text" size="small" @click="downloadArtifact(row)">下载</t-button>
              </t-space>
            </template>
          </t-table>
        </t-tab-panel>

        <t-tab-panel value="allowlist" label="注册白名单">
          <div class="section-head">
            <div>
              <strong>Agent 注册授权</strong>
              <span>白名单以项目和 TMS Agent ID 为强身份，IP 与架构是附加约束。</span>
            </div>
          </div>
          <t-form :data="allowlistForm" layout="inline" label-align="top">
            <t-form-item label="TMS Agent">
              <t-select
                v-model="allowlistForm.tms_agent_id"
                :options="allAgentOptions"
                placeholder="选择 Agent"
                filterable
                @change="fillAllowlistIP"
              />
            </t-form-item>
            <t-form-item label="架构约束">
              <t-select v-model="allowlistForm.expected_architecture" :options="architectureOptions" />
            </t-form-item>
            <t-form-item label="IP 约束">
              <t-input v-model="allowlistForm.expected_ip" placeholder="可选" clearable />
            </t-form-item>
            <t-form-item label="状态">
              <t-select v-model="allowlistForm.status" :options="allowlistStatusOptions" />
            </t-form-item>
            <t-form-item label=" ">
              <t-button :loading="savingAllowlist" @click="saveAllowlist">保存授权</t-button>
            </t-form-item>
          </t-form>
          <t-table row-key="id" :data="allowlists" :columns="allowlistColumns" :pagination="null">
            <template #tms_agent_id="{ row }">{{ agentLabel(row.tms_agent_id) }}</template>
            <template #expected_architecture="{ row }">{{ architectureText(row.expected_architecture) }}</template>
            <template #status="{ row }">
              <t-tag :theme="row.status === 'ENABLED' ? 'success' : 'default'">{{ row.status }}</t-tag>
            </template>
            <template #expires_at="{ row }">{{
              row.expires_at ? formatTimestamp(row.expires_at) : '长期有效'
            }}</template>
          </t-table>
        </t-tab-panel>
      </t-tabs>
    </t-loading>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { repositoryApi } from '@/service';
import type {
  RepositoryDistributionNode,
  RepositoryNodeArtifact,
  RepositoryNodeInstallSource,
  RepositoryNodeRegistrationAllowlist,
  RepositoryPackage,
  SoftwareRepository,
} from '../types';
import { RepositoryArchitecture, RepositoryType } from '../types';
import { formatTimestamp, repositoryErrorMessage } from '../utils';

const props = defineProps<{ visible: boolean; projectId: string }>();
const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void;
  (event: 'installed'): void;
}>();

const activeTab = ref('install');
const installFormRef = ref();
const loading = ref(false);
const installing = ref(false);
const savingSource = ref(false);
const registeringArtifact = ref(false);
const savingAllowlist = ref(false);
const agents = ref<RepositoryDistributionNode[]>([]);
const repositories = ref<SoftwareRepository[]>([]);
const installSources = ref<RepositoryNodeInstallSource[]>([]);
const artifacts = ref<RepositoryNodeArtifact[]>([]);
const allowlists = ref<RepositoryNodeRegistrationAllowlist[]>([]);
const sourcePackages = ref<RepositoryPackage[]>([]);

const installForm = reactive({
  tms_agent_id: '',
  expected_architecture: RepositoryArchitecture.X86_64,
  artifact_id: '',
  name: '',
  description: '',
  control_base_url: '',
  publish_base_url: '',
  tls_server_name: '',
});
const sourceForm = reactive({
  architecture: RepositoryArchitecture.X86_64,
  repository_id: '',
  status: 'ENABLED',
});
const artifactForm = reactive({ package_id: '', build_commit: '' });
const allowlistForm = reactive({
  tms_agent_id: '',
  expected_architecture: RepositoryArchitecture.X86_64,
  expected_ip: '',
  status: 'ENABLED',
});

/** architectureText：封装本页面复用的数据转换或交互步骤。 */
function architectureText(value: RepositoryArchitecture) {
  if (value === RepositoryArchitecture.AArch64) return 'aarch64';
  if (value === RepositoryArchitecture.X86_64) return 'x86_64';
  return '-';
}

/** shortValue：封装本页面复用的数据转换或交互步骤。 */
function shortValue(value: string) {
  if (!value) return '-';
  return value.length > 14 ? `${value.slice(0, 12)}…` : value;
}

/** artifactVersion：封装本页面复用的数据转换或交互步骤。 */
function artifactVersion(value: RepositoryNodeArtifact) {
  return `${Number(value.epoch || 0)}:${value.version}-${value.release}`;
}

const architectureOptions = [
  { label: 'x86_64', value: RepositoryArchitecture.X86_64 },
  { label: 'aarch64', value: RepositoryArchitecture.AArch64 },
];
const sourceStatusOptions = [
  { label: '启用', value: 'ENABLED' },
  { label: '停用', value: 'DISABLED' },
];
const allowlistStatusOptions = sourceStatusOptions;
const agentOptions = computed(() =>
  agents.value
    .filter((item) => item.connected)
    .map((item) => ({ label: `${item.ip} · ${item.agent_id}`, value: String(item.agent_id) })),
);
const allAgentOptions = computed(() =>
  agents.value.map((item) => ({
    label: `${item.ip} · ${item.agent_id}${item.connected ? '' : '（离线）'}`,
    value: String(item.agent_id),
  })),
);
const repositoryOptions = computed(() =>
  repositories.value
    .filter(
      (item) =>
        item.type === RepositoryType.Private &&
        item.allow_upload &&
        !item.upstream_url &&
        item.enabled &&
        item.architecture === sourceForm.architecture,
    )
    .map((item) => ({ label: `${item.name} · ${item.system_product} ${item.product_version}`, value: item.id })),
);
const repositoryArtifacts = computed(() =>
  artifacts.value.filter(
    (item) =>
      item.source_kind === 'REPOSITORY' && item.status === 'PUBLISHED' && item.architecture === sourceForm.architecture,
  ),
);

/** isCurrentInstallSourceArtifact：封装本页面复用的数据转换或交互步骤。 */
function isCurrentInstallSourceArtifact(item: RepositoryNodeArtifact) {
  const source = installSources.value.find(
    (value) =>
      String(value.project_id) === String(props.projectId) &&
      value.architecture === item.architecture &&
      value.status === 'ENABLED',
  );
  const repository = repositories.value.find((value) => value.id === source?.repository_id);
  // 公开 Repository 响应不包含 system_managed/purpose 字段；已配置的
  // InstallSource 和 Enrollment API 仍是 NODE_RPM 保护的权威来源。
  return Boolean(
    source &&
    repository &&
    String(repository.project_id) === String(props.projectId) &&
    repository.enabled &&
    repository.type === RepositoryType.Private &&
    repository.allow_upload &&
    !repository.upstream_url &&
    repository.architecture === item.architecture &&
    String(item.project_id) === String(props.projectId) &&
    item.source_repository_id === source.repository_id &&
    item.source_kind === 'REPOSITORY' &&
    item.status === 'PUBLISHED' &&
    item.name === '旧系统-repository-node',
  );
}

const artifactOptions = computed(() => [
  { label: '最新可用版本（服务端按 RPM EVR 选择）', value: '' },
  ...artifacts.value
    .filter((item) => item.architecture === installForm.expected_architecture && isCurrentInstallSourceArtifact(item))
    .map((item) => ({ label: `${artifactVersion(item)} · ${shortValue(item.sha256)}`, value: item.id })),
]);
const packageOptions = computed(() =>
  sourcePackages.value.map((item) => ({ label: `${item.nevra} · ${shortValue(item.sha256)}`, value: item.id })),
);

const installRules = {
  tms_agent_id: [{ required: true, message: '请选择在线 TMS Agent' }],
  expected_architecture: [{ required: true, message: '请选择目标架构' }],
  name: [{ required: true, message: '请输入节点名称' }],
  control_base_url: [
    { required: true, message: '请输入控制地址' },
    { pattern: /^https:\/\//i, message: '控制地址必须使用 HTTPS' },
  ],
  publish_base_url: [
    { required: true, message: '请输入发布地址' },
    { pattern: /^https?:\/\//i, message: '发布地址必须使用 HTTP 或 HTTPS' },
  ],
};
const sourceColumns = [
  { colKey: 'architecture', title: '架构', width: 110 },
  { colKey: 'repository_id', title: 'Repository', minWidth: 260 },
  { colKey: 'status', title: '状态', width: 110 },
  { colKey: 'updated_by', title: '更新人', width: 130 },
];
const artifactColumns = [
  { colKey: 'version', title: 'RPM EVR', minWidth: 180 },
  { colKey: 'architecture', title: '架构', width: 110 },
  { colKey: 'revision_id', title: 'Revision', width: 150 },
  { colKey: 'sha256', title: 'SHA-256', width: 150 },
  { colKey: 'build_commit', title: 'Build Commit', minWidth: 160 },
  { colKey: 'installation', title: '安装用途', minWidth: 190 },
  { colKey: 'op', title: '操作', width: 140, fixed: 'right' },
];
const allowlistColumns = [
  { colKey: 'tms_agent_id', title: 'TMS Agent', minWidth: 260 },
  { colKey: 'expected_architecture', title: '架构', width: 110 },
  { colKey: 'expected_ip', title: 'IP 约束', width: 150 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'expires_at', title: '有效期', width: 180 },
];

const dialogVisible = computed({
  /** get：读取由父组件传入的当前值。 */
  get: () => props.visible,
  /** set：将用户修改同步回父组件。 */
  set: (value) => emit('update:visible', value),
});

/** repositoryName：封装本页面复用的数据转换或交互步骤。 */
function repositoryName(id: string) {
  return repositories.value.find((item) => item.id === id)?.name || id;
}

/** agentLabel：封装本页面复用的数据转换或交互步骤。 */
function agentLabel(id: string) {
  const agent = agents.value.find((item) => String(item.agent_id) === String(id));
  return agent ? `${agent.ip} · ${agent.agent_id}` : id;
}

/** fillTargetAddresses：封装本页面复用的数据转换或交互步骤。 */
function fillTargetAddresses(value: string) {
  const agent = agents.value.find((item) => String(item.agent_id) === String(value));
  if (!agent) return;
  installForm.name ||= `repository-node-${agent.ip.replace(/[^0-9A-Za-z]+/g, '-')}`;
  installForm.control_base_url ||= `https://${agent.ip}:19443`;
  installForm.publish_base_url ||= `http://${agent.ip}:18090/repositories`;
  installForm.tls_server_name ||= agent.ip;
}

/** fillAllowlistIP：封装本页面复用的数据转换或交互步骤。 */
function fillAllowlistIP(value: string) {
  const agent = agents.value.find((item) => String(item.agent_id) === String(value));
  allowlistForm.expected_ip = agent?.ip || '';
}

/** copyArtifactURL：封装本页面复用的数据转换或交互步骤。 */
async function copyArtifactURL(value: RepositoryNodeArtifact) {
  await navigator.clipboard.writeText(value.immutable_url);
  MessagePlugin.success('不可变 RPM 地址已复制');
}

/** downloadArtifact：封装本页面复用的数据转换或交互步骤。 */
function downloadArtifact(value: RepositoryNodeArtifact) {
  const link = document.createElement('a');
  link.href = value.immutable_url;
  link.download = value.file_name;
  link.rel = 'noopener';
  link.click();
}

/** loadNodePackages：读取服务端数据并维护当前页面的加载状态。 */
async function loadNodePackages() {
  sourcePackages.value = [];
  artifactForm.package_id = '';
  const repository = repositories.value.find((item) => item.id === sourceForm.repository_id);
  if (!repository?.active_revision_id) return;
  try {
    const response: any = await repositoryApi.listRepositoryPackages({
      repository_id: repository.id,
      revision_id: repository.active_revision_id,
      name: '旧系统-repository-node',
      page_request: { page_number: 1, page_size: 100 },
    });
    sourcePackages.value = (response?.packages || []).filter((item) => item.name === '旧系统-repository-node');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载 Node RPM 软件包失败'));
  }
}

/** loadData：读取服务端数据并维护当前页面的加载状态。 */
async function loadData() {
  if (!props.projectId) return;
  loading.value = true;
  try {
    const [agentResponse, repositoryResponse, sourceResponse, artifactResponse, allowlistResponse]: any[] =
      await Promise.all([
        repositoryApi.listRepositoryDistributionNodes({}),
        repositoryApi.listRepositories({
          project_id: props.projectId,
          page_request: { page_number: 1, page_size: 200 },
        }),
        repositoryApi.listRepositoryNodeInstallSources({ project_id: props.projectId }),
        repositoryApi.listRepositoryNodeArtifacts({ project_id: props.projectId, status: 'PUBLISHED' }),
        repositoryApi.listRepositoryNodeRegistrationAllowlists({ project_id: props.projectId }),
      ]);
    agents.value = agentResponse?.nodes || [];
    repositories.value = repositoryResponse?.repositories || [];
    installSources.value = sourceResponse?.install_sources || [];
    artifacts.value = artifactResponse?.artifacts || [];
    allowlists.value = allowlistResponse?.allowlists || [];
    const current = installSources.value.find((item) => item.architecture === sourceForm.architecture);
    sourceForm.repository_id = current?.repository_id || repositoryOptions.value[0]?.value || '';
    sourceForm.status = current?.status || 'ENABLED';
    await loadNodePackages();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载 Node RPM 安装配置失败'));
  } finally {
    loading.value = false;
  }
}

/** sourceChanged：封装本页面复用的数据转换或交互步骤。 */
async function sourceChanged() {
  const current = installSources.value.find((item) => item.architecture === sourceForm.architecture);
  sourceForm.repository_id = current?.repository_id || repositoryOptions.value[0]?.value || '';
  sourceForm.status = current?.status || 'ENABLED';
  artifactForm.package_id = '';
  await loadNodePackages();
}

/** saveInstallSource：封装本页面复用的数据转换或交互步骤。 */
async function saveInstallSource() {
  if (!sourceForm.repository_id) {
    MessagePlugin.warning('请选择上传型私有仓库');
    return;
  }
  savingSource.value = true;
  try {
    await repositoryApi.configureRepositoryNodeInstallSource({
      spec: { project_id: props.projectId, ...sourceForm },
    });
    MessagePlugin.success('Node RPM 安装源已保存并启用系统用途保护');
    await loadData();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '保存 Node RPM 安装源失败'));
  } finally {
    savingSource.value = false;
  }
}

/** registerArtifact：封装本页面复用的数据转换或交互步骤。 */
async function registerArtifact() {
  const repository = repositories.value.find((item) => item.id === sourceForm.repository_id);
  const packageValue = sourcePackages.value.find((item) => item.id === artifactForm.package_id);
  if (!repository?.active_revision_id || !packageValue) {
    MessagePlugin.warning('请选择当前不可变 Revision 中的 Node RPM');
    return;
  }
  const buildCommit = artifactForm.build_commit.trim();
  if (buildCommit.length < 7) {
    MessagePlugin.warning('Build Commit 至少填写 7 个字符');
    return;
  }
  registeringArtifact.value = true;
  try {
    await repositoryApi.registerRepositoryNodeArtifact({
      spec: {
        project_id: props.projectId,
        source_repository_id: repository.id,
        revision_id: repository.active_revision_id,
        package_id: packageValue.id,
        architecture: sourceForm.architecture,
        name: packageValue.name,
        version: packageValue.version,
        release: packageValue.release,
        file_name: packageValue.file_name,
        size_bytes: packageValue.size_bytes,
        sha256: packageValue.sha256,
        build_commit: buildCommit,
        relative_path: packageValue.file_name,
      },
    });
    MessagePlugin.success('Node RPM Artifact 已登记');
    await loadData();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '登记 Node RPM Artifact 失败'));
  } finally {
    registeringArtifact.value = false;
  }
}

/** saveAllowlist：封装本页面复用的数据转换或交互步骤。 */
async function saveAllowlist() {
  if (!allowlistForm.tms_agent_id) {
    MessagePlugin.warning('请选择 TMS Agent');
    return;
  }
  savingAllowlist.value = true;
  try {
    await repositoryApi.upsertRepositoryNodeRegistrationAllowlist({
      spec: { project_id: props.projectId, ...allowlistForm },
    });
    MessagePlugin.success('注册白名单已保存');
    await loadData();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '保存注册白名单失败'));
  } finally {
    savingAllowlist.value = false;
  }
}

/** installNode：封装本页面复用的数据转换或交互步骤。 */
async function installNode() {
  const result = await installFormRef.value?.validate?.();
  if (result !== true) return;
  const allowlist = allowlists.value.find(
    (item) => String(item.tms_agent_id) === installForm.tms_agent_id && item.status === 'ENABLED',
  );
  if (!allowlist) {
    MessagePlugin.warning('该 Agent 尚未加入已启用的注册白名单');
    activeTab.value = 'allowlist';
    allowlistForm.tms_agent_id = installForm.tms_agent_id;
    fillAllowlistIP(installForm.tms_agent_id);
    allowlistForm.expected_architecture = installForm.expected_architecture;
    return;
  }
  installing.value = true;
  try {
    await repositoryApi.createRepositoryNodeEnrollment({
      spec: {
        project_id: props.projectId,
        ...installForm,
        labels: { installation: 'tms-node-rpm' },
      },
    });
    MessagePlugin.success('仓库节点安装任务已创建');
    emit('installed');
    emit('update:visible', false);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '创建仓库节点安装任务失败'));
  } finally {
    installing.value = false;
  }
}

watch(artifactOptions, (options) => {
  if (installForm.artifact_id && !options.some((item) => item.value === installForm.artifact_id)) {
    installForm.artifact_id = '';
  }
});

watch(
  () => [props.visible, props.projectId] as const,
  ([visible]) => {
    if (visible) loadData();
  },
);
</script>

<style scoped lang="less">
.manager-tabs {
  margin-top: 16px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
}

.action-row,
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.action-row {
  margin-top: 8px;

  span {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.section-head {
  margin: 16px 0;

  > div {
    display: grid;
    gap: 4px;
  }

  span {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.artifact-head {
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--td-component-stroke);
}

code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }

  .action-row,
  .section-head {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
