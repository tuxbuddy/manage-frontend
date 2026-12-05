<!-- eslint-disable vue/no-v-model-argument -->
<template>
  <t-dialog
    v-model:visible="dialogVisible"
    :header="profile ? '编辑上游源' : '添加上游源'"
    width="760px"
    :close-on-overlay-click="false"
    :confirm-btn="{ content: profile ? '保存' : '添加', loading: submitting }"
    @confirm="submit"
  >
    <t-form ref="formRef" :data="form" :rules="rules" label-align="top">
      <div class="form-grid">
        <t-form-item label="配置名称" name="name">
          <t-input v-model="form.name" placeholder="例如 OpenCloudOS 内网 BaseOS" clearable />
        </t-form-item>
        <t-form-item label="系统/产品" name="system_product">
          <t-input v-model="form.system_product" placeholder="例如 OpenCloudOS" clearable />
        </t-form-item>
        <t-form-item label="仓库通道" name="channel">
          <t-input v-model="form.channel" placeholder="例如 BaseOS、AppStream" clearable />
        </t-form-item>
        <t-form-item label="支持架构" name="supported_architectures">
          <t-select
            v-model="form.supported_architectures"
            :options="architectureOptions"
            placeholder="选择一个或多个架构"
            multiple
          />
        </t-form-item>
      </div>
      <t-form-item label="地址模板" name="url_template">
        <t-input
          v-model="form.url_template"
          placeholder="https://mirror.example/os/{version}/BaseOS/{architecture}/os/"
          clearable
        />
        <template #help>
          可使用 <code>{version}</code> 和 <code>{architecture}</code>；也可以填写不含变量的固定 HTTP(S) 地址。
        </template>
      </t-form-item>
      <t-form-item label="支持版本" name="supported_versions">
        <t-tag-input v-model="form.supported_versions" placeholder="输入版本后回车；留空表示不限制" clearable />
      </t-form-item>
      <div class="form-grid">
        <t-form-item label="默认包含规则">
          <t-tag-input v-model="form.default_include_packages" placeholder="可选，输入包名或 glob 后回车" clearable />
        </t-form-item>
        <t-form-item label="默认排除规则">
          <t-tag-input v-model="form.default_exclude_packages" placeholder="可选，输入包名或 glob 后回车" clearable />
        </t-form-item>
      </div>
      <t-form-item label="描述">
        <t-textarea v-model="form.description" :maxlength="1024" :autosize="{ minRows: 2, maxRows: 4 }" />
      </t-form-item>
      <t-form-item label="启用">
        <t-switch v-model="form.enabled" />
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { repositoryApi } from '@/service';
import { RepositoryArchitecture, RepositoryUpstreamProfile, RepositoryUpstreamProfileSpec } from '../types';
import { architectureOptions, repositoryErrorMessage } from '../utils';

const props = defineProps<{
  visible: boolean;
  projectId: string;
  profile?: RepositoryUpstreamProfile | null;
}>();

const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void;
  (event: 'saved'): void;
}>();

const formRef = ref();
const submitting = ref(false);
/** defaultForm：封装本页面复用的数据转换或交互步骤。 */
const defaultForm = (): RepositoryUpstreamProfileSpec => ({
  project_id: props.projectId,
  name: '',
  description: '',
  system_product: 'OpenCloudOS',
  channel: 'BaseOS',
  url_template: '',
  supported_versions: [],
  supported_architectures: [RepositoryArchitecture.X86_64, RepositoryArchitecture.AArch64],
  default_include_packages: [],
  default_exclude_packages: [],
  enabled: true,
});
const form = reactive<RepositoryUpstreamProfileSpec>(defaultForm());
const rules = {
  name: [{ required: true, message: '请输入配置名称' }],
  system_product: [{ required: true, message: '请输入系统或产品名称' }],
  channel: [{ required: true, message: '请输入仓库通道' }],
  url_template: [{ required: true, message: '请输入地址模板' }],
  supported_architectures: [{ required: true, message: '请选择支持架构' }],
};

const dialogVisible = computed({
  /** get：读取由父组件传入的当前值。 */
  get: () => props.visible,
  /** set：将用户修改同步回父组件。 */
  set: (value) => emit('update:visible', value),
});

/** resetForm：重置本页面的临时状态。 */
function resetForm() {
  const source = props.profile
    ? {
      project_id: String(props.profile.project_id),
      name: props.profile.name,
      description: props.profile.description || '',
      system_product: props.profile.system_product,
      channel: props.profile.channel,
      url_template: props.profile.url_template,
      supported_versions: [...(props.profile.supported_versions || [])],
      supported_architectures: [...(props.profile.supported_architectures || [])],
      default_include_packages: [...(props.profile.default_include_packages || [])],
      default_exclude_packages: [...(props.profile.default_exclude_packages || [])],
      enabled: props.profile.enabled,
    }
    : defaultForm();
  Object.assign(form, source);
  formRef.value?.clearValidate?.();
}

watch(
  () => [props.visible, props.profile, props.projectId],
  () => {
    if (props.visible) resetForm();
  },
);

/** submit：校验表单后提交到现有产品 API。 */
async function submit() {
  const result = await formRef.value?.validate?.();
  if (result !== true) return;
  submitting.value = true;
  try {
    const spec = {
      ...form,
      project_id: String(props.projectId),
      supported_versions: form.supported_versions.filter(Boolean),
      default_include_packages: form.default_include_packages.filter(Boolean),
      default_exclude_packages: form.default_exclude_packages.filter(Boolean),
    };
    if (props.profile) {
      await repositoryApi.updateRepositoryUpstreamProfile({ upstream_profile_id: props.profile.id, spec });
    } else {
      await repositoryApi.createRepositoryUpstreamProfile({ spec });
    }
    MessagePlugin.success(props.profile ? '上游源已更新' : '上游源已添加');
    emit('saved');
    emit('update:visible', false);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '保存上游源失败'));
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

code {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
}

@media (max-width: 720px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
