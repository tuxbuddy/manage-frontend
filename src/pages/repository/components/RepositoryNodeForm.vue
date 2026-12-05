<!-- eslint-disable vue/no-v-model-argument -->
<template>
  <t-dialog
    v-model:visible="dialogVisible"
    :header="node ? '编辑仓库节点' : '添加仓库节点'"
    width="760px"
    :close-on-overlay-click="false"
    :confirm-btn="{ content: node ? '保存' : '添加', loading: submitting }"
    @confirm="submit"
  >
    <t-form ref="formRef" :data="form" :rules="rules" label-align="top">
      <div class="form-grid">
        <t-form-item label="节点名称" name="name">
          <t-input v-model="form.name" placeholder="例如 repository-node-01" clearable />
        </t-form-item>
        <t-form-item label="TLS Server Name" name="tls_server_name">
          <t-input v-model="form.tls_server_name" placeholder="repository-node-01.internal" clearable />
        </t-form-item>
      </div>
      <t-form-item label="节点说明" name="description">
        <t-textarea v-model="form.description" :maxlength="1024" :autosize="{ minRows: 2, maxRows: 4 }" />
      </t-form-item>
      <t-form-item label="控制地址" name="control_base_url">
        <t-input v-model="form.control_base_url" placeholder="https://repository-node-01:19443" clearable />
      </t-form-item>
      <t-form-item label="发布地址" name="publish_base_url">
        <t-input v-model="form.publish_base_url" placeholder="http://repository-node-01:18090/repositories" clearable />
      </t-form-item>
      <t-form-item label="客户端证书指纹" name="certificate_fingerprint">
        <t-input v-model="form.certificate_fingerprint" class="mono-input" clearable />
      </t-form-item>
      <t-form-item label="节点标签" name="labels">
        <t-tag-input v-model="labelEntries" placeholder="输入 key=value 后回车" clearable />
      </t-form-item>
      <t-form-item label="启用节点" name="enabled">
        <t-switch v-model="form.enabled" />
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { repositoryApi } from '@/service';
import { repositoryErrorMessage } from '../utils';
import { RepositoryStorageNode, RepositoryStorageNodeSpec } from '../types';

const props = defineProps<{
  visible: boolean;
  projectId: string;
  node?: RepositoryStorageNode | null;
}>();

const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void;
  (event: 'saved'): void;
}>();

const formRef = ref();
const submitting = ref(false);
const labelEntries = ref<string[]>([]);
/** defaultForm：封装本页面复用的数据转换或交互步骤。 */
const defaultForm = (): RepositoryStorageNodeSpec => ({
  project_id: props.projectId,
  name: '',
  description: '',
  control_base_url: '',
  publish_base_url: '',
  tls_server_name: '',
  certificate_fingerprint: '',
  enabled: true,
  labels: {},
});
const form = reactive<RepositoryStorageNodeSpec>(defaultForm());
const rules = {
  name: [
    { required: true, message: '请输入节点名称' },
    { pattern: /^[A-Za-z0-9._-]+$/, message: '仅支持字母、数字及 . _ -' },
  ],
  control_base_url: [
    { required: true, message: '请输入控制地址' },
    { pattern: /^https:\/\//i, message: '控制地址必须使用 HTTPS' },
  ],
  publish_base_url: [
    { required: true, message: '请输入发布地址' },
    { pattern: /^https?:\/\//i, message: '发布地址必须使用 HTTP 或 HTTPS' },
  ],
  certificate_fingerprint: [
    { required: true, message: '请输入证书指纹' },
    { pattern: /^[A-Fa-f0-9:]{64,95}$/, message: '证书指纹格式不正确' },
  ],
};

const dialogVisible = computed({
  /** get：读取由父组件传入的当前值。 */
  get: () => props.visible,
  /** set：将用户修改同步回父组件。 */
  set: (value) => emit('update:visible', value),
});

/** resetForm：重置本页面的临时状态。 */
function resetForm() {
  let source = defaultForm();
  if (props.node) {
    source = {
      project_id: String(props.node.project_id),
      name: props.node.name,
      description: props.node.description || '',
      control_base_url: props.node.control_base_url,
      publish_base_url: props.node.publish_base_url,
      tls_server_name: props.node.tls_server_name || '',
      certificate_fingerprint: props.node.certificate_fingerprint,
      enabled: props.node.enabled,
      labels: { ...(props.node.labels || {}) },
    };
  }
  Object.assign(form, source);
  labelEntries.value = Object.entries(source.labels).map(([key, value]) => `${key}=${value}`);
  formRef.value?.clearValidate?.();
}

/** labelsFromEntries：封装本页面复用的数据转换或交互步骤。 */
function labelsFromEntries() {
  return labelEntries.value.reduce<Record<string, string>>((result, entry) => {
    const separator = entry.indexOf('=');
    if (separator > 0) {
      const key = entry.slice(0, separator).trim();
      const value = entry.slice(separator + 1).trim();
      if (key && value) result[key] = value;
    }
    return result;
  }, {});
}

watch(
  () => [props.visible, props.node, props.projectId],
  () => {
    if (props.visible) resetForm();
  },
);

/** submit：校验表单后提交到现有产品 API。 */
async function submit() {
  const result = await formRef.value?.validate?.();
  if (result !== true) return;
  const labels = labelsFromEntries();
  if (Object.keys(labels).length !== labelEntries.value.length) {
    MessagePlugin.error('节点标签必须使用 key=value 格式，且 key 和 value 均不能为空');
    return;
  }
  submitting.value = true;
  try {
    const spec = { ...form, project_id: String(props.projectId), labels };
    if (props.node) {
      await repositoryApi.updateRepositoryStorageNode({ storage_node_id: props.node.id, spec });
    } else {
      await repositoryApi.createRepositoryStorageNode({ spec });
    }
    MessagePlugin.success(props.node ? '仓库节点已更新' : '仓库节点已添加');
    emit('saved');
    emit('update:visible', false);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '保存仓库节点失败'));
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

.mono-input :deep(input) {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}

@media (max-width: 720px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
