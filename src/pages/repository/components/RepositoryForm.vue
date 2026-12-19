<!-- eslint-disable vue/no-v-model-argument -->
<template>
  <t-dialog
    v-model:visible="dialogVisible"
    :header="repository ? '编辑软件仓库' : '创建软件仓库'"
    dialog-class-name="repository-form-dialog"
    top="4vh"
    width="840px"
    :close-on-overlay-click="false"
    :confirm-btn="{ content: repository ? '保存' : '创建', loading: submitting }"
    @confirm="submit"
  >
    <t-form ref="formRef" :data="form" :rules="rules" label-align="top">
      <div class="form-grid">
        <t-form-item label="系统/产品" name="system_product">
          <t-input v-model="form.system_product" placeholder="例如 OpenCloudOS" clearable />
        </t-form-item>
        <t-form-item label="产品版本" name="product_version">
          <t-input v-model="form.product_version" placeholder="例如 9.6" clearable />
        </t-form-item>
        <t-form-item label="仓库名称" name="name">
          <t-input v-model="form.name" placeholder="例如 oc9-private" clearable />
        </t-form-item>
        <t-form-item label="仓库类型" name="type">
          <t-select v-model="form.type" :options="repositoryTypeOptions" />
        </t-form-item>
        <t-form-item label="架构" name="architecture">
          <t-select v-model="form.architecture" :options="architectureOptions" />
        </t-form-item>
        <t-form-item label="GPG 策略" name="gpg_policy">
          <t-select v-model="form.gpg_policy" :options="gpgPolicyOptions" />
        </t-form-item>
      </div>
      <t-form-item label="主仓库节点" name="primary_storage_node_id">
        <t-select
          v-model="form.primary_storage_node_id"
          :options="storageNodeOptions"
          :loading="nodesLoading"
          :disabled="Boolean(repository?.active_revision_id)"
          placeholder="选择保存 RPM 与 repodata 的节点"
          filterable
        />
      </t-form-item>
      <t-form-item label="Repository Metadata 签名密钥" name="metadata_signing_key_ref">
        <t-select
          v-model="form.metadata_signing_key_ref"
          :options="metadataSigningKeyOptions"
          :loading="metadataKeysLoading"
          :disabled="!form.primary_storage_node_id"
          placeholder="可选；选择节点本地可用的 key_ref"
          clearable
        />
        <template #help>
          私钥仅保存在仓库节点。启用后，新 Revision 将生成 repomd.xml.asc；历史 Revision 不会被重签。
        </template>
      </t-form-item>
      <t-form-item label="描述" name="description">
        <t-textarea v-model="form.description" :maxlength="1024" :autosize="{ minRows: 2, maxRows: 4 }" />
      </t-form-item>
      <div class="form-grid">
        <t-form-item label="上游来源">
          <t-radio-group
            v-model="upstreamMode"
            variant="default-filled"
            :options="upstreamModeOptions"
            @change="handleUpstreamModeChange"
          />
        </t-form-item>
        <t-form-item v-if="upstreamMode === 'profile'" label="上游源配置">
          <div class="source-profile-picker">
            <t-select
              v-model="selectedProfileID"
              :options="profileOptions"
              :loading="profilesLoading"
              placeholder="选择内置（多发行版）或项目上游源"
              filterable
              @change="applySelectedProfile"
            />
            <t-button variant="text" @click="manageUpstreamProfiles">管理</t-button>
          </div>
        </t-form-item>
      </div>
      <t-form-item label="上游地址" name="upstream_url">
        <t-input
          v-model="form.upstream_url"
          placeholder="http(s)://repo.example/oc9/x86_64/"
          :readonly="upstreamMode === 'profile'"
          clearable
        />
        <template #help>
          <span v-if="upstreamMode === 'profile' && resolvedUpstreamURL">
            地址由所选来源、产品版本和架构自动生成；切换为“自定义地址”后可手动修改。
            <template v-if="form.architecture === RepositoryArchitecture.Noarch && selectedProfile?.builtin">
              noarch 使用固定元数据入口，Worker 只接收平台无关 RPM。
            </template>
          </span>
          <span v-else-if="upstreamMode === 'profile'">
            当前版本或架构不在该来源的支持范围内，请调整选择或使用自定义地址。
          </span>
          <span v-else>支持 HTTP(S) 上游和内网镜像地址，保留原有自定义输入方式。</span>
        </template>
      </t-form-item>

      <div v-if="form.upstream_url" class="form-grid">
        <t-form-item label="同步模式" name="sync_mode">
          <t-select v-model="form.sync_mode" :options="syncModeOptions" />
          <template #help> 镜像模式会反映上游删包；追加模式保留当前 Revision 中上游已删除的包。 </template>
        </t-form-item>
        <t-form-item label="最大并发下载" name="max_parallel_downloads">
          <t-input-number v-model="form.max_parallel_downloads" :min="1" :max="20" />
        </t-form-item>
        <t-form-item label="下载限速（MiB/s）">
          <t-input-number v-model="bandwidthLimitMiB" :min="0" :max="10240" :decimal-places="0" />
          <template #help>0 表示不限速；实际值会写入 DNF throttle。</template>
        </t-form-item>
      </div>

      <t-form-item label="同步范围">
        <t-radio-group v-model="syncScope" variant="default-filled" :options="syncScopeOptions" />
        <template #help>
          <span v-if="syncScope === 'all'">
            不设置 Include 规则将同步整个上游；只应在节点容量预检和任务上限足够时使用。
          </span>
          <span v-else>可以使用快捷包组，也可以继续输入包名或 glob；排除规则优先。</span>
        </template>
      </t-form-item>
      <t-form-item v-if="syncScope === 'filtered'" label="包含软件包（Include）" name="include_packages">
        <div class="package-filter-editor">
          <div class="filter-toolbar">
            <span>快捷添加</span>
            <t-select
              v-model="includePresetSelection"
              :options="includePresetOptions"
              :disabled="includePresetOptions.length === 0"
              :placeholder="includePresetOptions.length ? '选择当前来源可用包组' : '当前来源无已验证快捷包组'"
              clearable
              @change="applyIncludePreset"
            />
          </div>
          <t-tag-input v-model="form.include_packages" placeholder="输入包名或 glob 后回车" clearable />
          <span class="filter-help">
            快捷包组仅在已核验的来源、版本和架构组合中显示；其他来源仍可输入实际包名或 glob。
          </span>
        </div>
      </t-form-item>
      <t-form-item label="排除软件包（Exclude）" name="exclude_packages">
        <div class="package-filter-editor">
          <div class="filter-toolbar">
            <span>快捷添加</span>
            <t-select
              v-model="excludePresetSelection"
              :options="excludePresetOptions"
              placeholder="选择常用排除规则"
              clearable
              @change="applyExcludePreset"
            />
          </div>
          <t-tag-input v-model="form.exclude_packages" placeholder="输入包名或 glob 后回车，可留空" clearable />
        </div>
      </t-form-item>
      <div class="switch-row">
        <t-form-item label="启用仓库" name="enabled">
          <t-switch v-model="form.enabled" />
        </t-form-item>
        <t-form-item label="允许上传" name="allow_upload">
          <t-switch v-model="form.allow_upload" :disabled="form.type !== RepositoryType.Private" />
        </t-form-item>
      </div>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { repositoryApi } from '@/service';
import {
  RepositoryArchitecture,
  RepositoryGPGPolicy,
  RepositoryMetadataSigningKey,
  RepositorySpec,
  RepositoryStorageNode,
  RepositoryStorageNodeStatus,
  RepositorySyncMode,
  RepositoryType,
  RepositoryUpstreamProfile,
  SoftwareRepository,
} from '../types';
import {
  architectureOptions,
  formatBytes,
  gpgPolicyOptions,
  repositoryErrorMessage,
  repositoryTypeOptions,
} from '../utils';
import {
  detectUpstreamProfile,
  excludePackagePresets,
  includePackagePresets,
  mergePackagePatterns,
  mergeUpstreamProfiles,
  packagePresetsForUpstream,
  packagePresetOptions,
  RepositorySyncScope,
  RepositoryUpstreamMode,
  syncScopeOptions,
  upstreamModeOptions,
  upstreamProfileOptions,
  resolveUpstreamProfileURL,
} from '../repository-form-options';

const props = defineProps<{
  visible: boolean;
  projectId: string;
  repository?: SoftwareRepository | null;
}>();

const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void;
  (event: 'saved'): void;
}>();

const router = useRouter();
const formRef = ref();
const submitting = ref(false);
const nodesLoading = ref(false);
const profilesLoading = ref(false);
const metadataKeysLoading = ref(false);
const upstreamMode = ref<RepositoryUpstreamMode>('custom');
const selectedProfileID = ref('');
const syncScope = ref<RepositorySyncScope>('all');
const includePresetSelection = ref('');
const excludePresetSelection = ref('');
const bandwidthLimitMiB = ref(0);
const storageNodes = ref<RepositoryStorageNode[]>([]);
const metadataSigningKeys = ref<RepositoryMetadataSigningKey[]>([]);
const customUpstreamProfiles = ref<RepositoryUpstreamProfile[]>([]);
// 服务端已种子化内置模板：API 行优先（含服务端新增发行版），前端数组只兜底缺失项。
const upstreamProfiles = computed(() => mergeUpstreamProfiles(customUpstreamProfiles.value));
const selectedProfile = computed(() =>
  upstreamProfiles.value.find((profile) => profile.id === selectedProfileID.value),
);
const profileOptions = computed(() => upstreamProfileOptions(upstreamProfiles.value));
const excludePresetOptions = packagePresetOptions(excludePackagePresets);
const storageNodeOptions = computed(() =>
  storageNodes.value
    .filter(
      (node) =>
        node.status === RepositoryStorageNodeStatus.Online || node.id === props.repository?.primary_storage_node_id,
    )
    .map((node) => ({ value: node.id, label: `${node.name} · ${formatBytes(node.free_bytes)} 可用` })),
);
const metadataSigningKeyOptions = computed(() =>
  metadataSigningKeys.value
    .filter((key) => key.status === 'AVAILABLE')
    .map((key) => ({ value: key.key_ref, label: `${key.key_ref} · ${key.fingerprint.slice(-16)}` })),
);
const syncModeOptions = [
  { label: '镜像（与上游一致）', value: RepositorySyncMode.Mirror },
  { label: '追加（保留历史包）', value: RepositorySyncMode.Append },
];
/** defaultForm：封装本页面复用的数据转换或交互步骤。 */
const defaultForm = (): RepositorySpec => ({
  project_id: props.projectId,
  system_product: 'OpenCloudOS',
  product_version: '9.6',
  name: '',
  description: '',
  type: RepositoryType.Private,
  architecture: RepositoryArchitecture.X86_64,
  upstream_url: '',
  allow_upload: true,
  enabled: true,
  gpg_policy: RepositoryGPGPolicy.Disabled,
  include_packages: [],
  exclude_packages: [],
  primary_storage_node_id: '',
  sync_mode: RepositorySyncMode.Mirror,
  bandwidth_limit_bytes: 0,
  max_parallel_downloads: 3,
  metadata_signing_key_ref: '',
});
const form = reactive<RepositorySpec>(defaultForm());
const availableIncludePresets = computed(() =>
  upstreamMode.value === 'profile'
    ? packagePresetsForUpstream(includePackagePresets, selectedProfile.value, form.product_version, form.architecture)
    : [],
);
const includePresetOptions = computed(() => packagePresetOptions(availableIncludePresets.value));
const resolvedUpstreamURL = computed(() =>
  selectedProfile.value
    ? resolveUpstreamProfileURL(selectedProfile.value, form.product_version, form.architecture)
    : '',
);
const rules = {
  system_product: [{ required: true, message: '请输入系统或产品名称' }],
  product_version: [{ required: true, message: '请输入产品版本' }],
  name: [
    { required: true, message: '请输入仓库名称' },
    { pattern: /^[A-Za-z0-9._+-]+$/, message: '仅支持字母、数字及 . _ + -' },
  ],
  type: [{ required: true, message: '请选择仓库类型' }],
  architecture: [{ required: true, message: '请选择架构' }],
  primary_storage_node_id: [{ required: true, message: '请选择主仓库节点' }],
};

const dialogVisible = computed({
  /** get：读取由父组件传入的当前值。 */
  get: () => props.visible,
  /** set：将用户修改同步回父组件。 */
  set: (value) => emit('update:visible', value),
});

/** inferUpstreamProfile：封装本页面复用的数据转换或交互步骤。 */
function inferUpstreamProfile() {
  const detected = detectUpstreamProfile(
    upstreamProfiles.value,
    form.upstream_url,
    form.product_version,
    form.architecture,
  );
  upstreamMode.value = detected ? 'profile' : 'custom';
  selectedProfileID.value = detected?.id || '';
}

/** applySelectedProfile：应用用户选择的配置并刷新相关视图。 */
function applySelectedProfile() {
  const profile = selectedProfile.value;
  if (!profile) return;
  form.system_product = profile.system_product;
  if (profile.supported_versions?.length && !profile.supported_versions.includes(form.product_version)) {
    [form.product_version] = profile.supported_versions;
  }
  if (profile.supported_architectures?.length && !profile.supported_architectures.includes(form.architecture)) {
    [form.architecture] = profile.supported_architectures;
  }
  form.include_packages = mergePackagePatterns(form.include_packages, profile.default_include_packages ?? []);
  form.exclude_packages = mergePackagePatterns(form.exclude_packages, profile.default_exclude_packages ?? []);
  if (profile.default_include_packages?.length || (profile.builtin && !props.repository)) syncScope.value = 'filtered';
  form.upstream_url = resolveUpstreamProfileURL(profile, form.product_version, form.architecture);
}

/** handleUpstreamModeChange：处理界面事件并复用现有业务入口。 */
function handleUpstreamModeChange() {
  if (upstreamMode.value !== 'profile') return;
  if (!selectedProfile.value && upstreamProfiles.value.length) {
    selectedProfileID.value = upstreamProfiles.value[0].id;
  }
  applySelectedProfile();
}

/** resetForm：重置本页面的临时状态。 */
function resetForm() {
  let source = defaultForm();
  if (props.repository) {
    source = {
      project_id: String(props.repository.project_id),
      system_product: props.repository.system_product,
      product_version: props.repository.product_version,
      name: props.repository.name,
      description: props.repository.description || '',
      type: props.repository.type,
      architecture: props.repository.architecture,
      upstream_url: props.repository.upstream_url || '',
      allow_upload: props.repository.allow_upload,
      enabled: props.repository.enabled,
      gpg_policy: props.repository.gpg_policy,
      include_packages: [...(props.repository.include_packages || [])],
      exclude_packages: [...(props.repository.exclude_packages || [])],
      primary_storage_node_id: props.repository.primary_storage_node_id,
      sync_mode: props.repository.sync_mode || RepositorySyncMode.Mirror,
      bandwidth_limit_bytes: props.repository.bandwidth_limit_bytes || 0,
      max_parallel_downloads: props.repository.max_parallel_downloads || 3,
      metadata_signing_key_ref: props.repository.metadata_signing_key_ref || '',
    };
  }
  Object.assign(form, source);
  bandwidthLimitMiB.value = Math.floor(Number(source.bandwidth_limit_bytes || 0) / 1024 / 1024);
  inferUpstreamProfile();
  syncScope.value = form.include_packages.length ? 'filtered' : 'all';
  includePresetSelection.value = '';
  excludePresetSelection.value = '';
  formRef.value?.clearValidate?.();
}

/** manageUpstreamProfiles：封装本页面复用的数据转换或交互步骤。 */
function manageUpstreamProfiles() {
  emit('update:visible', false);
  router.push({ path: '/repository/sources', query: { project_id: props.projectId } });
}

/** applyPackagePreset：应用用户选择的配置并刷新相关视图。 */
function applyPackagePreset(
  value: string | number,
  presets: typeof includePackagePresets,
  target: 'include_packages' | 'exclude_packages',
) {
  const preset = presets.find((item) => item.value === String(value));
  if (preset) form[target] = mergePackagePatterns(form[target], preset.patterns);
}

/** applyIncludePreset：应用用户选择的配置并刷新相关视图。 */
function applyIncludePreset(value: string | number) {
  applyPackagePreset(value, availableIncludePresets.value, 'include_packages');
  includePresetSelection.value = '';
}

/** applyExcludePreset：应用用户选择的配置并刷新相关视图。 */
function applyExcludePreset(value: string | number) {
  applyPackagePreset(value, excludePackagePresets, 'exclude_packages');
  excludePresetSelection.value = '';
}

/** loadStorageNodes：读取服务端数据并维护当前页面的加载状态。 */
async function loadStorageNodes() {
  if (!props.projectId) return;
  nodesLoading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryStorageNodes({
      project_id: String(props.projectId),
      page_request: { page_number: 1, page_size: 100 },
    });
    storageNodes.value = response?.storage_nodes || [];
  } catch (error: any) {
    storageNodes.value = [];
    MessagePlugin.error(repositoryErrorMessage(error, '加载仓库节点失败'));
  } finally {
    nodesLoading.value = false;
  }
}

/** loadMetadataSigningKeys：读取服务端数据并维护当前页面的加载状态。 */
async function loadMetadataSigningKeys(nodeID: string) {
  metadataSigningKeys.value = [];
  if (!nodeID) return;
  metadataKeysLoading.value = true;
  try {
    const response: any = await repositoryApi.describeRepositoryStorageNode({ storage_node_id: nodeID });
    metadataSigningKeys.value = response?.metadata_signing_keys || [];
    if (
      form.metadata_signing_key_ref &&
      !metadataSigningKeys.value.some((key) => key.key_ref === form.metadata_signing_key_ref)
    ) {
      form.metadata_signing_key_ref = '';
    }
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载节点 Metadata 签名密钥失败'));
  } finally {
    metadataKeysLoading.value = false;
  }
}

/** loadUpstreamProfiles：读取服务端数据并维护当前页面的加载状态。 */
async function loadUpstreamProfiles() {
  if (!props.projectId) return;
  profilesLoading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryUpstreamProfiles({
      project_id: String(props.projectId),
      enabled: true,
      page_request: { page_number: 1, page_size: 200 },
    });
    customUpstreamProfiles.value = response?.profiles || [];
    inferUpstreamProfile();
  } catch (error: any) {
    customUpstreamProfiles.value = [];
    MessagePlugin.warning(error?.msg || '自定义上游源加载失败，仍可使用内置来源或手动输入');
  } finally {
    profilesLoading.value = false;
  }
}

watch(
  () => [props.visible, props.repository, props.projectId],
  () => {
    if (props.visible) {
      resetForm();
      loadStorageNodes();
      loadUpstreamProfiles();
    }
  },
);

watch(
  () => form.type,
  (value) => {
    if (value !== RepositoryType.Private) form.allow_upload = false;
  },
);

watch(
  () => form.primary_storage_node_id,
  (nodeID) => loadMetadataSigningKeys(nodeID),
);

watch([upstreamMode, selectedProfileID, () => form.product_version, () => form.architecture], () => {
  if (upstreamMode.value === 'profile') form.upstream_url = resolvedUpstreamURL.value;
  includePresetSelection.value = '';
});

/** submit：校验表单后提交到现有产品 API。 */
async function submit() {
  const result = await formRef.value?.validate?.();
  if (result !== true) return;
  if (syncScope.value === 'filtered' && !form.include_packages.some((pattern) => pattern.trim())) {
    MessagePlugin.error('按规则筛选时，请至少添加一个 Include 包名或 glob');
    return;
  }
  submitting.value = true;
  try {
    const spec = {
      ...form,
      project_id: String(props.projectId),
      include_packages: syncScope.value === 'all' ? [] : form.include_packages.filter(Boolean),
      exclude_packages: form.exclude_packages.filter(Boolean),
      bandwidth_limit_bytes: bandwidthLimitMiB.value * 1024 * 1024,
    };
    if (props.repository) {
      await repositoryApi.updateRepository({ repository_id: props.repository.id, spec });
    } else {
      await repositoryApi.createRepository({ spec });
    }
    MessagePlugin.success(props.repository ? '仓库已更新' : '仓库已创建');
    emit('saved');
    emit('update:visible', false);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '保存仓库失败'));
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped lang="less">
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
}

.switch-row {
  display: flex;
  gap: 56px;
}

.package-filter-editor {
  display: grid;
  gap: 10px;
  width: 100%;
}

.filter-help {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.filter-toolbar {
  display: grid;
  grid-template-columns: auto minmax(220px, 320px);
  gap: 12px;
  align-items: center;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.source-profile-picker {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  width: 100%;
}

:global(.repository-form-dialog) {
  display: flex;
  max-height: 92vh;
  flex-direction: column;
}

:global(.repository-form-dialog .t-dialog__body) {
  min-height: 0;
  overflow-y: auto;
}

@media (max-width: 720px) {
  .form-grid {
    grid-template-columns: 1fr;
  }

  .filter-toolbar {
    grid-template-columns: 1fr;
  }
}
</style>
