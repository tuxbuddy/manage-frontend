<!-- eslint-disable vue/no-v-model-argument -->
<template>
  <section class="gpg-section">
    <input
      ref="fileInput"
      class="native-file-input"
      type="file"
      accept=".key,.asc,application/pgp-keys"
      @change="selectKey"
    />
    <div class="gpg-toolbar">
      <div class="policy-state">
        <span>RPM 签名策略</span>
        <t-tag :theme="policyTheme" variant="light">
          {{ gpgPolicyLabel(props.repository.gpg_policy) }}
        </t-tag>
      </div>
      <t-space>
        <t-button variant="outline" :disabled="registering" @click="chooseKey">
          <template #icon><key-icon /></template>
          选择公钥
        </t-button>
        <t-button theme="primary" :disabled="!selectedKey || registering" :loading="registering" @click="registerKey">
          <template #icon><file-add-icon /></template>
          注册公钥
        </t-button>
      </t-space>
    </div>
    <t-alert v-if="props.repository.gpg_policy === RepositoryGPGPolicy.Audit" theme="info">
      审计模式会记录未签名、未知签名和坏签名状态，但不会阻止软件包进入新 Revision。
    </t-alert>
    <t-alert v-else-if="verificationEnabled" theme="warning">
      强制模式仅允许通过已注册公钥验证的软件包进入可发布 Revision。
    </t-alert>

    <div v-if="selectedKey" class="selected-key">
      <strong>{{ selectedKey.name }}</strong>
      <span>{{ formatBytes(selectedKey.size) }}</span>
    </div>

    <t-table row-key="id" hover stripe :loading="loading" :data="keys" :columns="columns">
      <template #fingerprint="{ row }"
        ><code class="fingerprint">{{ row.fingerprint }}</code></template
      >
      <template #public_key_url="{ row }">
        <a :href="row.public_key_url" target="_blank" rel="noopener noreferrer">{{ row.public_key_url }}</a>
      </template>
      <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
      <template #op="{ row }">
        <t-space size="small">
          <t-tooltip content="复制公钥地址">
            <t-button shape="square" variant="text" aria-label="复制公钥地址" @click="copyURL(row.public_key_url)">
              <file-copy-icon />
            </t-button>
          </t-tooltip>
          <t-tooltip content="删除公钥">
            <t-button shape="square" variant="text" theme="danger" aria-label="删除公钥" @click="openDelete(row)">
              <delete-icon />
            </t-button>
          </t-tooltip>
        </t-space>
      </template>
      <template #empty><t-empty description="尚未注册公钥" /></template>
    </t-table>

    <t-dialog
      v-model:visible="deleteVisible"
      header="删除 GPG 公钥"
      theme="warning"
      :confirm-btn="{ content: '确认删除', theme: 'danger', loading: deleting }"
      @confirm="deleteKey"
    >
      <p>
        Key ID：<code>{{ deletingKey?.key_id }}</code>
      </p>
      <p class="fingerprint">
        Fingerprint：<code>{{ deletingKey?.fingerprint }}</code>
      </p>
      <t-alert theme="warning">当前发布版本仍有软件包时，系统会拒绝删除正在使用的公钥。</t-alert>
    </t-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { DeleteIcon, FileAddIcon, FileCopyIcon, KeyIcon } from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import { arrayBufferToBase64 } from '../upload';
import { RepositoryGPGKey, RepositoryGPGPolicy, SoftwareRepository } from '../types';
import { formatBytes, formatTimestamp, gpgPolicyLabel, repositoryErrorMessage } from '../utils';

const MAX_PUBLIC_KEY_BYTES = 1024 * 1024;
const props = defineProps<{ repository: SoftwareRepository }>();
const emit = defineEmits<{ (event: 'changed'): void }>();
const fileInput = ref<HTMLInputElement>();
const selectedKey = ref<File | null>(null);
const keys = ref<RepositoryGPGKey[]>([]);
const loading = ref(false);
const registering = ref(false);
const deleteVisible = ref(false);
const deleting = ref(false);
const deletingKey = ref<RepositoryGPGKey | null>(null);
const verificationEnabled = computed(() =>
  [RepositoryGPGPolicy.VerifyPackage, RepositoryGPGPolicy.Enforce].includes(props.repository.gpg_policy),
);
const policyTheme = computed(() => {
  if (verificationEnabled.value) return 'success';
  if (props.repository.gpg_policy === RepositoryGPGPolicy.Audit) return 'primary';
  return 'default';
});
const columns = [
  { colKey: 'key_id', title: 'Key ID', width: 180 },
  { colKey: 'fingerprint', title: 'Fingerprint', minWidth: 330 },
  { colKey: 'public_key_url', title: '公开地址', minWidth: 320, ellipsis: true },
  { colKey: 'created_at', title: '注册时间', width: 180 },
  { colKey: 'op', title: '操作', width: 72, fixed: 'right' },
];

/** chooseKey：封装本页面复用的数据转换或交互步骤。 */
function chooseKey() {
  fileInput.value?.click();
}

/** selectKey：更新当前选择并保持原有选项约束。 */
function selectKey(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size <= 0 || file.size > MAX_PUBLIC_KEY_BYTES) {
    MessagePlugin.error('公钥文件大小必须在 1 B 至 1 MiB 之间');
    input.value = '';
    return;
  }
  selectedKey.value = file;
}

/** loadKeys：读取服务端数据并维护当前页面的加载状态。 */
async function loadKeys() {
  loading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryGPGKeys({ repository_id: props.repository.id });
    keys.value = response?.keys || [];
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载 GPG 公钥失败'));
  } finally {
    loading.value = false;
  }
}

/** registerKey：封装本页面复用的数据转换或交互步骤。 */
async function registerKey() {
  if (!selectedKey.value) return;
  registering.value = true;
  try {
    await repositoryApi.registerRepositoryGPGKey({
      repository_id: props.repository.id,
      public_key: arrayBufferToBase64(await selectedKey.value.arrayBuffer()),
    });
    MessagePlugin.success('GPG 公钥已注册');
    selectedKey.value = null;
    if (fileInput.value) fileInput.value.value = '';
    await loadKeys();
    emit('changed');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '注册 GPG 公钥失败'));
  } finally {
    registering.value = false;
  }
}

/** copyURL：封装本页面复用的数据转换或交互步骤。 */
async function copyURL(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    MessagePlugin.success('公钥地址已复制');
  } catch {
    MessagePlugin.error('复制失败');
  }
}

/** openDelete：打开操作入口并准备其所需上下文。 */
function openDelete(value: RepositoryGPGKey) {
  deletingKey.value = value;
  deleteVisible.value = true;
}

/** deleteKey：封装本页面复用的数据转换或交互步骤。 */
async function deleteKey() {
  if (!deletingKey.value) return;
  deleting.value = true;
  try {
    await repositoryApi.deleteRepositoryGPGKey({
      repository_id: props.repository.id,
      key_id: deletingKey.value.id,
      confirm_delete: true,
    });
    MessagePlugin.success('GPG 公钥已删除');
    deleteVisible.value = false;
    deletingKey.value = null;
    await loadKeys();
    emit('changed');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '删除 GPG 公钥失败'));
  } finally {
    deleting.value = false;
  }
}

onMounted(loadKeys);
</script>

<style scoped lang="less">
.gpg-section {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.native-file-input {
  display: none;
}

.gpg-toolbar,
.policy-state,
.selected-key {
  display: flex;
  align-items: center;
}

.gpg-toolbar {
  justify-content: space-between;
  gap: 16px;
}

.policy-state,
.selected-key {
  gap: 10px;
}

.selected-key {
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid var(--td-component-border);
  border-radius: 4px;
}

.fingerprint {
  overflow-wrap: anywhere;
}

a {
  color: var(--td-brand-color);
}

@media (max-width: 760px) {
  .gpg-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
