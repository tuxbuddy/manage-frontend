<template>
  <!-- 部门信息：复刻原版 /setting/project（页内「部门信息」页签 + 键值详情 + 修改部门） -->
  <div class="page-container project-info-page">
    <div class="info-tabs">
      <span class="info-tabs__item">部门信息</span>
    </div>

    <t-loading :loading="loading">
      <div v-if="!loading && !project" class="info-empty">
        <t-empty :title="noProjects ? '暂未创建部门' : '部门不存在或无权限'" />
        <t-button v-if="noProjects" theme="primary" @click="goAllProjects">前往创建部门</t-button>
      </div>
      <div v-else class="info-panel">
        <div class="info-grid">
          <span class="info-grid__label">部门 ID</span>
          <span class="info-grid__value">{{ project?.id }}</span>
          <span class="info-grid__label">部门名称</span>
          <span class="info-grid__value">{{ project?.name }}</span>
          <span class="info-grid__label">英文简称</span>
          <span class="info-grid__value">{{ project?.en_name || '-' }}</span>
          <span class="info-grid__label">所属组织</span>
          <span class="info-grid__value">{{ project?.organization || '-' }}</span>
          <span class="info-grid__label">创建人</span>
          <span class="info-grid__value">{{ ownerName }}</span>
          <span class="info-grid__label">创建时间</span>
          <span class="info-grid__value">{{ formatTime(project?.created_at) }}</span>
        </div>

        <div class="info-actions">
          <t-button theme="primary" @click="openEdit">修改部门</t-button>
          <t-button variant="text" @click="goList">全部部门</t-button>
          <t-button variant="text" @click="goMembers">成员管理</t-button>
        </div>
      </div>
    </t-loading>

    <t-dialog
      v-model:visible="editVisible"
      header="修改部门"
      :footer="false"
      width="480px"
      :close-on-overlay-click="false"
    >
      <t-form :data="form" label-align="top" @submit="submitEdit">
        <t-form-item label="部门名称">
          <t-input v-model="form.name" placeholder="请输入部门名称" />
        </t-form-item>
        <t-form-item label="英文简称">
          <t-input v-model="form.en_name" placeholder="例如：prod" />
        </t-form-item>
        <t-form-item label="所属组织">
          <t-input v-model="form.organization" placeholder="例如：部门组织" />
        </t-form-item>
        <t-form-item label="描述">
          <t-textarea v-model="form.description" :autosize="{ minRows: 2, maxRows: 4 }" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="editVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="saving">保存</t-button>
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
import { manageApi, type Project, type ProjectMember } from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import { formatTime } from '@/manage/format';

const router = useRouter();
// 部门信息页依赖项目作用域：先解析（query > 记忆 > 最早部门）再加载详情。
const { projectId, bindScope, projects } = useProjectScope();

const project = ref<Project | null>(null);
const members = ref<ProjectMember[]>([]);
const loading = ref(false);
// 空库（尚未创建任何部门）与「所选部门不存在/无权限」要区分：前者应引导创建，
// 而不是甩一句「部门不存在或无权限」（#19）。
const noProjects = computed(() => !loading.value && projects.value.length === 0);

function goAllProjects() {
  router.push('/manage/projects/list');
}
const saving = ref(false);
const editVisible = ref(false);
const form = reactive({ name: '', en_name: '', organization: '', description: '' });

// 原版展示创建人用户名；按 owner_id 在成员表里反查，缺失时回退 id。
const ownerName = computed(() => {
  const ownerId = Number(project.value?.owner_id || 0);
  if (!ownerId) return '-';
  const member = members.value.find((item) => Number(item.user_id) === ownerId);
  return member?.display_name || member?.username || String(ownerId);
});

async function load() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const [detail, memberData] = await Promise.all([
      manageApi.getProject(projectId.value),
      manageApi.listMembers(projectId.value).catch(() => ({ list: [] as ProjectMember[] })),
    ]);
    project.value = detail.project;
    members.value = memberData.list || [];
  } catch (error: any) {
    notifyError(error, '加载部门信息失败');
    project.value = null;
  } finally {
    loading.value = false;
  }
}

function openEdit() {
  form.name = project.value?.name || '';
  form.en_name = project.value?.en_name || '';
  form.organization = project.value?.organization || '';
  form.description = project.value?.description || '';
  editVisible.value = true;
}

async function submitEdit() {
  if (!projectId.value) return;
  saving.value = true;
  try {
    await manageApi.updateProject(projectId.value, {
      name: form.name,
      description: form.description,
    });
    await manageApi.updateProjectProfile(projectId.value, {
      en_name: form.en_name,
      organization: form.organization,
    });
    MessagePlugin.success('部门信息已保存');
    editVisible.value = false;
    await load();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    saving.value = false;
  }
}

function goList() {
  router.push('/manage/projects/list');
}

function goMembers() {
  router.push(`/manage/projects/${projectId.value}`);
}

onMounted(async () => {
  await bindScope();
  await load();
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.info-tabs {
  display: flex;
  border-bottom: 1px solid var(--td-component-border);

  &__item {
    padding: 12px 2px;
    margin-right: 32px;
    color: var(--td-brand-color);
    font-size: 14px;
    border-bottom: 2px solid var(--td-brand-color);
  }
}

.info-panel {
  position: relative;
  padding-top: 20px;
}

.info-grid {
  display: grid;
  grid-template-columns: 96px 1fr;
  row-gap: 18px;
  max-width: 720px;
  font-size: 14px;
  line-height: 22px;

  &__label {
    color: var(--td-text-color-secondary);
  }

  &__value {
    color: var(--td-text-color-primary);
    word-break: break-all;
  }
}

.info-actions {
  position: absolute;
  top: 16px;
  right: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.console-dialog-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.info-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 24px 0;
}
</style>
