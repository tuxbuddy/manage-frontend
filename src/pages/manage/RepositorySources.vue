<template>
  <!-- 上游源：复刻原版 sources.vue（返回 + 标题计数 + 关键字筛选 + 内置/自定义来源表）。 -->
  <div class="page-container">
    <div class="repo-page-header">
      <div class="repo-page-header__left">
        <el-button text  @click="router.back()">
          <template #icon><MIcon name="chevron-left"/></template>
        </el-button>
        <span class="repo-page-header__title">上游源</span>
        <span class="repo-page-header__count">
          {{ rows.length }} 个来源<template v-if="enabledCount">，其中 {{ enabledCount }} 个启用</template>
        </span>
      </div>
      <el-space :size="10">
        <el-button plain @click="reload">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
        <el-button type="primary" @click="openCreate">
          <template #icon><MIcon name="add"/></template>
          添加上游源
        </el-button>
      </el-space>
    </div>

    <search-box show-reset @query="reload" @reset="clearFilters">
      <el-form-item label="关键字">
        <el-input v-model="keyword" clearable placeholder="名称、通道或描述" @enter="reload"/>
      </el-form-item>
      <el-form-item label="发行版">
        <el-select v-model="productFilter" clearable placeholder="全部发行版" style="width: 180px">
          <el-option v-for="item in productOptions" :key="item" :value="item" :label="item"/>
        </el-select>
      </el-form-item>
    </search-box>

    <MTable
      row-key="id"
      :data="rows"
      :columns="columns"
      :loading="loading"
      stripe
      hover
      :ellipsis="true">
      <template #enabled="{ row }">
        <el-tag v-if="row.enabled" type="success" light>启用</el-tag>
        <el-tag v-else type="info" light>停用</el-tag>
      </template>
      <template #name="{ row }">
        <span>{{ row.name }}</span>
        <el-tag v-if="row.builtin" size="small" type="primary" effect="light" style="margin-left: 6px">内置</el-tag>
      </template>
      <template #action="{ row }">
        <span v-if="row.builtin" class="builtin-note">随产品提供</span>
        <el-space v-else :size="8" separator="|">
          <el-link underline="never" type="primary" @click="openEdit(row)">编辑</el-link>
          <el-link underline="never" type="danger" @click="onDelete(row)">删除</el-link>
        </el-space>
      </template>
    </MTable>

    <el-dialog
      v-model="formVisible"
      :title="editing ? '编辑上游源' : '添加上游源'"
      
      width="640px"
      :close-on-click-modal="false"
      destroy-on-close>
      <el-form :model="form" label-position="top" @submit.prevent="submitForm">
        <template v-if="!editing && cascadeProducts.length">
          <div class="cascade-block">
            <div class="cascade-block__title">从内置模板创建：选发行版 → 版本 → 站点源，自动生成下方表单</div>
            <div class="form-grid">
              <el-form-item label="发行版">
                <el-select v-model="cascadeProduct" placeholder="选择发行版" style="width: 100%" @change="onCascadeChange">
                  <el-option v-for="item in cascadeProducts" :key="item" :value="item" :label="item"/>
                </el-select>
              </el-form-item>
              <el-form-item label="版本">
                <el-select
                  v-model="cascadeVersion"
                  placeholder="选择版本"
                  style="width: 100%"
                  filterable
                  allow-create
                  default-first-option
                  :disabled="!cascadeProduct">
                  <el-option v-for="item in cascadeVersions" :key="item" :value="item" :label="versionLabel(item)"/>
                </el-select>
              </el-form-item>
              <el-form-item label="站点源">
                <el-select
                  v-model="cascadeProfileId"
                  placeholder="先选发行版"
                  style="width: 100%"
                  :disabled="!cascadeProduct">
                  <el-option
                    v-for="item in cascadeProfiles"
                    :key="item.id"
                    :value="item.id"
                    :label="item.name"/>
                </el-select>
              </el-form-item>
            </div>
            <el-button
              type="primary"
              plain
              :disabled="!cascadeProfileId"
              @click="applyCascadeTemplate">填充到下方表单</el-button>
          </div>
          <el-divider/>
        </template>
        <el-form-item label="名称" help="必填">
          <el-input v-model="form.name" placeholder="例如 Rocky Linux 9 内网源"/>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="系统/产品">
            <el-input v-model="form.system_product" placeholder="OpenCloudOS / Rocky / Ubuntu / Debian…"/>
          </el-form-item>
          <el-form-item label="产品版本">
            <el-input v-model="form.product_version" placeholder="9.6 / noble / bookworm…"/>
          </el-form-item>
          <el-form-item label="通道" help="rpm 填 BaseOS/AppStream 等；deb（apt）留空，组件由上游 Release 决定">
            <el-input v-model="form.channel" placeholder="BaseOS / AppStream；deb 留空"/>
          </el-form-item>
          <el-form-item label="包格式">
            <el-select v-model="form.package_format" :options="[{ label: 'rpm', value: 'rpm' }, { label: 'deb', value: 'deb' }]"/>
          </el-form-item>
          <el-form-item label="架构">
            <el-select v-model="form.arch" :options="ARCH_OPTIONS"/>
          </el-form-item>
          <el-form-item label="启用">
            <el-switch v-model="form.enabled"/>
          </el-form-item>
        </div>
        <el-form-item
          label="地址模板"
          help="必填；{version} / {architecture} 会被替换为实际值。deb 填 apt dists 目录（以 /dists/ 结尾、不带 {architecture}），版本用套件代号">
          <el-input
            v-model="form.url_template"
            placeholder="https://mirrors.example.com/{version}/BaseOS/{architecture}/os/ 或 https://mirrors.tuna.tsinghua.edu.cn/ubuntu/dists/{version}/"/>
        </el-form-item>
        <el-form-item label="默认包含规则" help="每行一条，支持通配（如 kernel*）；留空表示全部包含">
          <el-input v-model="form.include_packages" :autosize="{ minRows: 2 }" placeholder="kernel*&#10;glibc*" type="textarea" />
        </el-form-item>
        <el-form-item label="默认排除规则" help="每行一条，优先级高于包含规则">
          <el-input v-model="form.exclude_packages" :autosize="{ minRows: 2 }" placeholder="debuginfo*&#10;*.src" type="textarea" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" :autosize="{ minRows: 2 }" type="textarea" />
        </el-form-item>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="formVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="saving">确认</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { ElMessage as MessagePlugin } from 'element-plus';
import { DialogPlugin } from '@/manage/confirm';
import { repositoryProfileApi, type UpstreamProfile } from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import { ARCH_OPTIONS } from '@/manage/terms';
import SearchBox from '@/manage/components/SearchBox.vue';

const router = useRouter();
const { projectId, bindScope } = useProjectScope();

const allRows = ref<UpstreamProfile[]>([]);
const loading = ref(false);
const keyword = ref('');
// 发行版筛选：17+ 条内置源平铺难找，按系统/产品一键收敛
const productFilter = ref('');
const productOptions = computed(() =>
  Array.from(new Set(allRows.value.map((row) => row.system_product).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
);
const rows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return allRows.value
    .filter((item) => {
      if (productFilter.value && item.system_product !== productFilter.value) return false;
      if (!kw) return true;
      return (
        item.name.toLowerCase().includes(kw) ||
        (item.channel || '').toLowerCase().includes(kw) ||
        (item.description || '').toLowerCase().includes(kw)
      );
    })
    .sort((a, b) => (a.system_product || '').localeCompare(b.system_product || ''));
});
// 级联选择数据源（含内置模板）：发行版 → 版本 → 站点源
const cascadeProduct = ref('');
const cascadeVersion = ref('');
const cascadeProfileId = ref<number | undefined>();
const cascadeProducts = computed(() =>
  Array.from(new Set(allRows.value.map((row) => row.system_product).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
);
const cascadeProfiles = computed(() => allRows.value.filter((row) => row.system_product === cascadeProduct.value));

// API 里 supported_versions 可能是数组或 JSON 字符串（DB 列直接透传），统一归一为数组
function parseVersions(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

const cascadeVersions = computed(() => {
  const set = new Set<string>();
  cascadeProfiles.value.forEach((row) => parseVersions(row.supported_versions).forEach((v) => set.add(v)));
  return Array.from(set);
});

// 代号 → 人类可读版本（Ubuntu 套件代号；rpm 系主版本原样展示）
const VERSION_LABELS: Record<string, string> = {
  jammy: '22.04 LTS (jammy)',
  noble: '24.04 LTS (noble)',
  plucky: '25.04 (plucky)',
  questing: '25.10 (questing)',
  resolute: '26.04 LTS (resolute)',
  bookworm: '12 (bookworm)',
  trixie: '13 (trixie)',
  V10SP3: 'V10SP3',
};
function versionLabel(v: string): string {
  return VERSION_LABELS[v] || v;
}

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

async function reload() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await repositoryProfileApi.list(projectId.value);
    const list = data.list || [];
    allRows.value = list;
  } catch (error: any) {
    notifyError(error, '加载上游源失败');
  } finally {
    loading.value = false;
  }
}

function clearFilters() {
  keyword.value = '';
  productFilter.value = '';
  reload();
}

const formVisible = ref(false);
const saving = ref(false);
const editing = ref<UpstreamProfile | null>(null);
const form = reactive({
  name: '',
  system_product: '',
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

function onCascadeChange() {
  // 换发行版后清版本/站点源，避免跨发行版残留
  cascadeVersion.value = '';
  cascadeProfileId.value = undefined;
}

/** 选中站点源+版本后自动填充表单：URL 模板替换 {version}，其余字段原样带出。 */
function applyCascadeTemplate() {
  const profile = allRows.value.find((row) => row.id === cascadeProfileId.value);
  if (!profile) return;
  const version = cascadeVersion.value || parseVersions(profile.supported_versions)[0] || '';
  Object.assign(form, {
    name: `${profile.system_product} ${versionLabel(version) || version}${profile.channel ? ` ${profile.channel}` : ''}`,
    system_product: profile.system_product,
    product_version: version,
    channel: profile.channel || '',
    url_template: (profile.url_template || '').replace('{version}', version),
    package_format: profile.package_format || 'rpm',
    arch: profile.arch || 'x86_64',
    include_packages: parsePatternLines(profile.include_packages),
    exclude_packages: parsePatternLines(profile.exclude_packages),
    description: profile.description || '',
    enabled: true,
  });
}

function openCreate() {
  editing.value = null;
  cascadeProduct.value = '';
  cascadeVersion.value = '';
  cascadeProfileId.value = undefined;
  Object.assign(form, {
    name: '',
    system_product: '',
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

<style lang="less" scoped>
.cascade-block {
  padding: 12px 14px;
  margin-bottom: 4px;
  background: #f6f9ff;
  border: 1px solid var(--el-color-primary-light-8);
  border-radius: 6px;

  &__title {
    margin-bottom: 10px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
  }
}
</style>
