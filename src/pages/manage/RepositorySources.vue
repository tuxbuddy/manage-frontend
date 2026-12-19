<template>
  <!-- 上游源：复刻原版 sources.vue（返回 + 标题计数 + 关键字筛选 + 内置/自定义来源表）。 -->
  <div class="page-container">
    <div class="repo-page-header">
      <div class="repo-page-header__left">
        <t-button variant="text" shape="square" @click="router.back()">
          <template #icon><t-icon name="chevron-left" /></template>
        </t-button>
        <span class="repo-page-header__title">上游源</span>
        <span class="repo-page-header__count">
          {{ rows.length }} 个来源<template v-if="enabledCount">，其中 {{ enabledCount }} 个启用</template>
        </span>
      </div>
      <t-space size="10px">
        <t-button variant="outline" @click="reload">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
        <t-button theme="primary" @click="openCreate">
          <template #icon><t-icon name="add" /></template>
          添加上游源
        </t-button>
      </t-space>
    </div>

    <SearchBox show-reset @query="reload" @reset="clearFilters">
      <t-form-item label="关键字">
        <t-input v-model="keyword" clearable placeholder="名称、通道或描述" @enter="reload" />
      </t-form-item>
    </SearchBox>

    <t-table
      row-key="id"
      :data="rows"
      :columns="columns"
      :loading="loading"
      stripe
      hover
      :ellipsis="true"
    >
      <template #enabled="{ row }">
        <t-tag v-if="row.enabled" theme="success" light>启用</t-tag>
        <t-tag v-else theme="default" light>停用</t-tag>
      </template>
      <template #name="{ row }">
        <span>{{ row.name }}</span>
        <t-tag v-if="row.builtin" size="small" theme="primary" variant="light" style="margin-left: 6px">内置</t-tag>
      </template>
      <template #action="{ row }">
        <span v-if="row.builtin" class="builtin-note">随产品提供</span>
        <t-space v-else size="8px" separator="|">
          <t-link theme="primary" @click="openEdit(row)">编辑</t-link>
          <t-link theme="danger" @click="onDelete(row)">删除</t-link>
        </t-space>
      </template>
    </t-table>

    <t-dialog
      v-model:visible="formVisible"
      :header="editing ? '编辑上游源' : '添加上游源'"
      :footer="false"
      width="640px"
      :close-on-overlay-click="false"
      destroy-on-close
    >
      <t-form :data="form" label-align="top" @submit="submitForm">
        <t-form-item label="名称" help="必填">
          <t-input v-model="form.name" placeholder="例如 Rocky Linux 9 内网源" />
        </t-form-item>
        <div class="form-grid">
          <t-form-item label="系统/产品">
            <t-input v-model="form.system_product" placeholder="OpenCloudOS / Rocky / Ubuntu / Debian…" />
          </t-form-item>
          <t-form-item label="产品版本">
            <t-input v-model="form.product_version" placeholder="9.6 / noble / bookworm…" />
          </t-form-item>
          <t-form-item label="通道" help="rpm 填 BaseOS/AppStream 等；deb（apt）留空，组件由上游 Release 决定">
            <t-input v-model="form.channel" placeholder="BaseOS / AppStream；deb 留空" />
          </t-form-item>
          <t-form-item label="包格式">
            <t-select v-model="form.package_format" :options="[{ label: 'rpm', value: 'rpm' }, { label: 'deb', value: 'deb' }]" />
          </t-form-item>
          <t-form-item label="架构">
            <t-select v-model="form.arch" :options="ARCH_OPTIONS" />
          </t-form-item>
          <t-form-item label="启用">
            <t-switch v-model="form.enabled" />
          </t-form-item>
        </div>
        <t-form-item
          label="地址模板"
          help="必填；{version} / {architecture} 会被替换为实际值。deb 填 apt dists 目录（以 /dists/ 结尾、不带 {architecture}），版本用套件代号"
        >
          <t-input
            v-model="form.url_template"
            placeholder="https://mirrors.example.com/{version}/BaseOS/{architecture}/os/ 或 https://mirrors.tuna.tsinghua.edu.cn/ubuntu/dists/{version}/"
          />
        </t-form-item>
        <t-form-item label="默认包含规则" help="每行一条，支持通配（如 kernel*）；留空表示全部包含">
          <t-textarea v-model="form.include_packages" :autosize="{ minRows: 2 }" placeholder="kernel*&#10;glibc*" />
        </t-form-item>
        <t-form-item label="默认排除规则" help="每行一条，优先级高于包含规则">
          <t-textarea v-model="form.exclude_packages" :autosize="{ minRows: 2 }" placeholder="debuginfo*&#10;*.src" />
        </t-form-item>
        <t-form-item label="描述">
          <t-textarea v-model="form.description" :autosize="{ minRows: 2 }" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="formVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="saving">确认</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { repositoryProfileApi, type UpstreamProfile } from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import { ARCH_OPTIONS } from '@/manage/terms';
import SearchBox from '@/manage/components/SearchBox.vue';

const router = useRouter();
const { projectId, bindScope } = useProjectScope();

const rows = ref<UpstreamProfile[]>([]);
const loading = ref(false);
const keyword = ref('');

const columns = [
  { colKey: 'name', title: '名称', width: 200 },
  { colKey: 'system_product', title: '系统/产品', width: 150 },
  { colKey: 'product_version', title: '版本', width: 110 },
  { colKey: 'channel', title: '通道', width: 140 },
  { colKey: 'url_template', title: '地址模板', ellipsis: true },
  { colKey: 'package_format', title: '格式', width: 90 },
  { colKey: 'arch', title: '架构', width: 110 },
  { colKey: 'enabled', title: '状态', width: 90 },
  { colKey: 'action', title: '操作', width: 130 },
];

const enabledCount = computed(() => rows.value.filter((row) => row.enabled).length);

function clearFilters() {
  keyword.value = '';
  reload();
}

async function reload() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await repositoryProfileApi.list(projectId.value);
    const list = data.list || [];
    const kw = keyword.value.trim().toLowerCase();
    rows.value = kw
      ? list.filter(
          (item) =>
            item.name.toLowerCase().includes(kw) ||
            (item.channel || '').toLowerCase().includes(kw) ||
            (item.description || '').toLowerCase().includes(kw),
        )
      : list;
  } catch (error: any) {
    notifyError(error, '加载上游源失败');
  } finally {
    loading.value = false;
  }
}

const formVisible = ref(false);
const saving = ref(false);
const editing = ref<UpstreamProfile | null>(null);
const form = reactive({
  name: '',
  system_product: 'OpenCloudOS',
  product_version: '',
  channel: '',
  url_template: '',
  package_format: 'rpm',
  arch: 'x86_64',
  include_packages: '',
  exclude_packages: '',
  description: '',
  enabled: true,
});

// 原版「默认包含/排除规则」：每行一条，提交时转数组（后端 ProfileInput 为 []string）。
function parsePatternLines(raw: string): string {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) return parsed.join('\n');
  } catch {
    /* 非 JSON 时按原文展示 */
  }
  return raw || '';
}

function toPatternArray(text: string): string[] {
  return text
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);
}

function openCreate() {
  editing.value = null;
  Object.assign(form, {
    name: '',
    system_product: 'OpenCloudOS',
    product_version: '',
    channel: '',
    url_template: '',
    package_format: 'rpm',
    arch: 'x86_64',
    include_packages: '',
    exclude_packages: '',
    description: '',
    enabled: true,
  });
  formVisible.value = true;
}

function openEdit(row: UpstreamProfile) {
  editing.value = row;
  Object.assign(form, {
    name: row.name,
    system_product: row.system_product || '',
    product_version: row.product_version || '',
    channel: row.channel || '',
    url_template: row.url_template || '',
    package_format: row.package_format || 'rpm',
    arch: row.arch || 'x86_64',
    include_packages: parsePatternLines(row.include_packages),
    exclude_packages: parsePatternLines(row.exclude_packages),
    description: row.description || '',
    enabled: row.enabled,
  });
  formVisible.value = true;
}

async function submitForm() {
  if (!form.name.trim()) {
    MessagePlugin.warning('名称不能为空');
    return;
  }
  // 地址模板后端必填，前端此前只标了「名称」必填，用户填完名称直接提交
  // 只会看到一条英文的 400 报错，这里提前拦下来给出中文提示。
  if (!form.url_template.trim()) {
    MessagePlugin.warning('地址模板不能为空');
    return;
  }
  saving.value = true;
  const payload = {
    ...form,
    include_packages: toPatternArray(form.include_packages),
    exclude_packages: toPatternArray(form.exclude_packages),
  };
  try {
    if (editing.value) {
      await repositoryProfileApi.update(editing.value.id, payload);
      MessagePlugin.success('上游源已更新');
    } else {
      await repositoryProfileApi.create(projectId.value, payload);
      MessagePlugin.success('上游源已添加');
    }
    formVisible.value = false;
    reload();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    saving.value = false;
  }
}

function onDelete(row: UpstreamProfile) {
  const dialog = DialogPlugin.confirm({
    header: '删除上游源',
    body: `删除「${row.name}」后，新建仓库将不能再选择它；已经创建的仓库仍使用原来保存的上游地址。`,
    confirmBtn: '删除',
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await repositoryProfileApi.remove(row.id);
        MessagePlugin.success('上游源已删除');
        dialog.destroy();
        reload();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

onMounted(async () => {
  await bindScope();
  reload();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.builtin-note {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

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

.form-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0 16px;
}
</style>
