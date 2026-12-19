<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <div class="repository-source-page">
    <header class="page-toolbar">
      <div class="title-row">
        <t-tooltip content="返回仓库管理">
          <t-button shape="square" variant="text" aria-label="返回仓库管理" @click="backToRepositories">
            <chevron-left-icon />
          </t-button>
        </t-tooltip>
        <div>
          <h2>上游源</h2>
          <span>{{ profiles.length }} 个来源，其中 {{ profiles.filter((p) => p.builtin).length }} 个内置来源（多发行版）</span>
        </div>
      </div>
      <t-space>
        <t-tooltip content="刷新">
          <t-button shape="square" variant="outline" aria-label="刷新" @click="loadProfiles">
            <refresh-icon />
          </t-button>
        </t-tooltip>
        <t-button theme="primary" @click="openCreate">
          <template #icon><add-icon /></template>
          添加上游源
        </t-button>
      </t-space>
    </header>

    <repository-filter-bar :loading="loading" @submit="loadProfiles" @reset="resetFilters">
      <t-form layout="inline" :label-width="0" :prevent-submit-default="true" @submit="loadProfiles">
        <t-form-item name="keyword">
          <t-input-adornment prepend="关键字：">
            <t-input v-model="keyword" placeholder="名称、通道或描述" clearable />
          </t-input-adornment>
        </t-form-item>
        <button type="submit" hidden aria-hidden="true" tabindex="-1" />
      </t-form>
    </repository-filter-bar>

    <t-loading :loading="loading" size="small">
      <t-table row-key="id" hover stripe :data="profiles" :columns="columns" :pagination="null">
        <template #name="{ row }">
          <div class="source-name">
            <strong>{{ row.name }}</strong>
            <t-tag v-if="row.builtin" size="small" theme="primary" variant="light">内置</t-tag>
          </div>
        </template>
        <template #url_template="{ row }">
          <t-tooltip :content="row.url_template">
            <span class="mono template-value">{{ row.url_template }}</span>
          </t-tooltip>
        </template>
        <template #supported_versions="{ row }">
          {{ row.supported_versions?.length ? row.supported_versions.join('、') : '跟随仓库版本' }}
        </template>
        <template #supported_architectures="{ row }">
          {{ (row.supported_architectures ?? []).map(architectureLabel).join('、') }}
        </template>
        <template #enabled="{ row }">
          <t-tag :theme="row.enabled ? 'success' : 'default'" variant="light">
            {{ row.enabled ? '启用' : '停用' }}
          </t-tag>
        </template>
        <template #op="{ row }">
          <span v-if="row.builtin" class="builtin-note">随产品提供</span>
          <t-space v-else size="small">
            <t-tooltip content="编辑">
              <t-button shape="square" variant="text" aria-label="编辑" @click="openEdit(row)">
                <edit-icon />
              </t-button>
            </t-tooltip>
            <t-tooltip content="删除">
              <t-button shape="square" variant="text" theme="danger" aria-label="删除" @click="openDelete(row)">
                <delete-icon />
              </t-button>
            </t-tooltip>
          </t-space>
        </template>
      </t-table>
    </t-loading>

    <repository-upstream-profile-form
      v-model:visible="formVisible"
      :project-id="projectId"
      :profile="editingProfile"
      @saved="loadProfiles"
    />

    <t-dialog
      v-model:visible="deleteVisible"
      header="删除上游源"
      theme="warning"
      :confirm-btn="{ content: '删除', theme: 'danger', loading: deleting }"
      @confirm="deleteProfile"
    >
      删除“{{ deletingProfile?.name }}”后，新建仓库将不能再选择它；已经创建的仓库仍使用原来保存的上游地址。
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { AddIcon, ChevronLeftIcon, DeleteIcon, EditIcon, RefreshIcon } from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import RepositoryUpstreamProfileForm from './components/RepositoryUpstreamProfileForm.vue';
import RepositoryFilterBar from './components/RepositoryFilterBar.vue';
import { mergeUpstreamProfiles } from './repository-form-options';
import { RepositoryUpstreamProfile } from './types';
import { architectureLabel, repositoryErrorMessage } from './utils';

const route = useRoute();
const router = useRouter();
const loading = ref(false);
const deleting = ref(false);
const keyword = ref('');
const customProfiles = ref<RepositoryUpstreamProfile[]>([]);
const formVisible = ref(false);
const deleteVisible = ref(false);
const editingProfile = ref<RepositoryUpstreamProfile | null>(null);
const deletingProfile = ref<RepositoryUpstreamProfile | null>(null);
const projectId = computed(() => String(route.query.project_id || ''));
const profiles = computed(() => {
  const value = keyword.value.trim().toLowerCase();
  const items = mergeUpstreamProfiles(customProfiles.value);
  if (!value) return items;
  return items.filter((profile) =>
    [profile.name, profile.system_product, profile.channel, profile.description].some((field) =>
      (field || '').toLowerCase().includes(value),
    ),
  );
});
const columns = [
  { colKey: 'name', title: '名称', width: 220 },
  { colKey: 'system_product', title: '系统/产品', width: 140 },
  { colKey: 'channel', title: '通道', width: 120 },
  { colKey: 'url_template', title: '地址模板', minWidth: 310 },
  { colKey: 'supported_versions', title: '版本', width: 150 },
  { colKey: 'supported_architectures', title: '架构', width: 170 },
  { colKey: 'enabled', title: '状态', width: 90 },
  { colKey: 'op', title: '操作', width: 110, fixed: 'right' },
];

/** loadProfiles：读取服务端数据并维护当前页面的加载状态。 */
async function loadProfiles() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryUpstreamProfiles({
      project_id: projectId.value,
      keyword: keyword.value.trim(),
      page_request: { page_number: 1, page_size: 200 },
    });
    customProfiles.value = response?.profiles || [];
  } catch (error: any) {
    customProfiles.value = [];
    MessagePlugin.error(repositoryErrorMessage(error, '加载上游源失败'));
  } finally {
    loading.value = false;
  }
}

onMounted(loadProfiles);

/** resetFilters：重置本页面的临时状态。 */
function resetFilters() {
  keyword.value = '';
  loadProfiles();
}

/** backToRepositories：封装本页面复用的数据转换或交互步骤。 */
function backToRepositories() {
  router.push({ path: '/repository/list', query: { project_id: projectId.value } });
}

/** openCreate：打开操作入口并准备其所需上下文。 */
function openCreate() {
  editingProfile.value = null;
  formVisible.value = true;
}

/** openEdit：打开操作入口并准备其所需上下文。 */
function openEdit(profile: RepositoryUpstreamProfile) {
  editingProfile.value = profile;
  formVisible.value = true;
}

/** openDelete：打开操作入口并准备其所需上下文。 */
function openDelete(profile: RepositoryUpstreamProfile) {
  deletingProfile.value = profile;
  deleteVisible.value = true;
}

/** deleteProfile：封装本页面复用的数据转换或交互步骤。 */
async function deleteProfile() {
  if (!deletingProfile.value) return;
  deleting.value = true;
  try {
    await repositoryApi.deleteRepositoryUpstreamProfile({ upstream_profile_id: deletingProfile.value.id });
    MessagePlugin.success('上游源已删除');
    deleteVisible.value = false;
    deletingProfile.value = null;
    await loadProfiles();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '删除上游源失败'));
  } finally {
    deleting.value = false;
  }
}
</script>

<style scoped lang="less">
.repository-source-page {
  min-width: 0;
}

.page-toolbar,
.title-row,
.source-name {
  display: flex;
  align-items: center;
}

.page-toolbar {
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 18px;
}

.title-row {
  gap: 10px;
}

.title-row h2 {
  margin: 0 0 4px;
  font-size: 20px;
}

.title-row span,
.builtin-note {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.source-name {
  gap: 8px;
}

.mono {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
}

.template-value {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 720px) {
  .page-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
