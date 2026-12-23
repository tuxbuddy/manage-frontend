<template>
  <div class="page-container">
    <div class="project-detail-header">
      <span class="project-detail-header__title">部门详情 · {{ project?.name || '' }}</span>
      <el-button plain @click="back">
        <template #icon><MIcon name="chevron-left"/></template>
        返回部门列表
      </el-button>
    </div>

    <div v-loading="loading">
      <el-empty v-if="!loading && !project" description="项目不存在或无权限"/>
      <template v-else>
        <el-tabs v-model="tab">
          <el-tab-pane name="info"  label="部门信息">
            <el-form label-position="top" @submit.prevent="saveProject">
              <div class="manage-form-grid">
                <el-form-item label="项目 ID"><el-input :model-value="String(project?.id || '')" disabled/></el-form-item>
                <el-form-item label="项目名称"><el-input v-model="form.name"/></el-form-item>
                <el-form-item label="英文简称"><el-input v-model="form.en_name"/></el-form-item>
                <el-form-item label="所属组织"><el-input v-model="form.organization"/></el-form-item>
                <el-form-item label="创建人"><el-input :model-value="String(project?.owner_id || '')" disabled/></el-form-item>
                <el-form-item label="创建时间">
                  <el-input :model-value="formatTime(project?.created_at)" disabled/>
                </el-form-item>
              </div>
              <el-form-item label="描述">
                <el-input v-model="form.description" :autosize="{ minRows: 3, maxRows: 6 }" type="textarea" />
              </el-form-item>
              <el-button type="primary" native-type="submit" :loading="saving">保存项目信息</el-button>
            </el-form>

            <el-divider>项目统计</el-divider>
            <div class="manage-stat-row">
              <div class="manage-stat"><span>实例</span><b>{{ overview?.machine_count || 0 }}</b></div>
              <div class="manage-stat"><span>在线</span><b>{{ overview?.online_count || 0 }}</b></div>
              <div class="manage-stat"><span>物理机</span><b>{{ overview?.physical_machine_count || 0 }}</b></div>
              <div class="manage-stat"><span>虚拟机</span><b>{{ overview?.virtual_machine_count || 0 }}</b></div>
              <div class="manage-stat"><span>集群</span><b>{{ overview?.cluster_count || 0 }}</b></div>
              <div class="manage-stat"><span>仓库</span><b>{{ overview?.repository_count || 0 }}</b></div>
            </div>
          </el-tab-pane>

          <el-tab-pane name="members"  :label="`成员（${members.length}）`">
            <div class="manage-toolbar">
              <el-select v-if="users.length" v-model="memberForm.user_id" filterable placeholder="选择用户" style="width: 240px">
                <el-option v-for="user in users" :key="user.id" :value="user.id"
                  :label="`${user.display_name || user.username}（${user.username}）`"/>
              </el-select>
              <el-input-number v-else v-model="memberForm.user_id" placeholder="用户 ID" style="width: 180px"/>
              <el-select v-model="memberForm.role" style="width: 140px">
                <el-option value="admin" label="管理员"/>
                <el-option value="member" label="成员"/>
              </el-select>
              <el-button type="primary" :disabled="!memberForm.user_id" :loading="memberSaving"
                @click="addMember">添加成员</el-button>
            </div>
            <MTable row-key="user_id" size="small" :data="members" :columns="memberColumns">
              <template #role_label="{ row }">{{ row.role === 'admin' ? '管理员' : '成员' }}</template>
              <template #member_action="{ row }">
                <!-- 项目所有者与当前登录人不能移除。 -->
                <el-button
                  text
                  size="small"
                  type="danger"
                  :disabled="row.user_id === project?.owner_id || row.user_id === currentUser?.id"
                  @click="removeMember(row)">
                  移除
                </el-button>
              </template>
            </MTable>
          </el-tab-pane>

          <el-tab-pane name="clusters"  label="集群">
            <MTable row-key="id" size="small" :data="clusters" :columns="clusterColumns">
              <template #cluster_action="{ row }">
                <el-button text size="small" @click="openInstances(row)">查看实例</el-button>
              </template>
            </MTable>
          </el-tab-pane>

          <el-tab-pane name="repositories"  label="仓库">
            <MTable row-key="id" size="small" :data="repositories" :columns="repositoryColumns"/>
          </el-tab-pane>
        </el-tabs>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  instanceApi, manageApi, manageSession, repositoryApi,
  type Cluster, type ManageUser, type Project, type ProjectMember, type ProjectOverview, type Repository,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { fetchAllPages } from '@/manage/fetchAll';

const route = useRoute();
const router = useRouter();
const projectId = Number(route.params.id || 0);
const tab = ref('info');
const loading = ref(false);
const saving = ref(false);
const project = ref<Project | null>(null);
const overview = ref<ProjectOverview | null>(null);
const repositories = ref<Repository[]>([]);
usePublishSelection(() => {
  const p = project.value;
  if (!p) return null;
  const o = overview.value;
  return {
    kind: '部门详情',
    id: p.id,
    name: p.name,
    members: p.member_count,
    machines: o?.machine_count,
    online: o?.online_count,
    repositories: repositories.value.length,
  };
});
const members = ref<ProjectMember[]>([]);
const clusters = ref<Cluster[]>([]);
const users = ref<ManageUser[]>([]);
const memberSaving = ref(false);
const memberForm = reactive({ user_id: undefined as number | undefined, role: 'member' });
const form = reactive({ name: '', en_name: '', organization: '', description: '' });

const memberColumns = [
  { colKey: 'username', title: '用户名', width: 160 },
  { colKey: 'display_name', title: '显示名', width: 160 },
  { colKey: 'role_label', title: '角色', width: 120 },
  { colKey: 'member_action', title: '操作', width: 90 },
];
const currentUser = computed(() => manageSession.user());
const clusterColumns = [
  { colKey: 'name', title: '集群', width: 200 },
  { colKey: 'agent_count', title: '实例数', width: 100 },
  { colKey: 'description', title: '描述', ellipsis: true },
  { colKey: 'cluster_action', title: '操作', width: 120 },
];
const repositoryColumns = [
  { colKey: 'name', title: '仓库', width: 200 },
  { colKey: 'package_format', title: '格式', width: 100 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'mirror_path', title: '路径', ellipsis: true },
];

function back() {
  router.push('/manage/projects/list');
}
function openInstances(row: Cluster) {
  router.push({ path: '/manage/instances', query: { cluster_id: String(row.id), project_id: String(projectId) } });
}
async function load() {
  loading.value = true;
  try {
    const [detail, overviewData, memberData, clusterData, repoData] = await Promise.all([
      manageApi.getProject(projectId),
      instanceApi.overview(projectId),
      manageApi.listMembers(projectId),
      instanceApi.listClusters(projectId),
      repositoryApi.list(projectId, { page: 1, page_size: 100 }),
    ]);
    project.value = detail.project;
    overview.value = overviewData;
    members.value = memberData.list || [];
    clusters.value = clusterData.list || [];
    repositories.value = repoData.list || [];
    Object.assign(form, {
      name: detail.project.name,
      en_name: detail.project.en_name,
      organization: detail.project.organization || '',
      description: detail.project.description,
    });
    if (manageSession.user()?.is_super_admin) {
      // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
      const userResult = await fetchAllPages((page, pageSize) =>
        manageApi.listUsers({ page, page_size: pageSize }),
      );
      users.value = userResult.items;
    }
  } catch (error: any) {
    notifyError(error, '加载项目失败');
  } finally {
    loading.value = false;
  }
}
async function saveProject() {
  saving.value = true;
  try {
    await manageApi.updateProject(projectId, {
      name: form.name, description: form.description,
    });
    await manageApi.updateProjectProfile(projectId, {
      en_name: form.en_name, organization: form.organization,
    });
    MessagePlugin.success('项目信息已保存');
    await load();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    saving.value = false;
  }
}
function removeMember(row: ProjectMember) {
  const dialog = DialogPlugin.confirm({
    header: '移除成员',
    body: `确认把「${row.display_name || row.username}」移出「${project.value?.name || ''}」？只解除部门成员关系，不删除用户账号。`,
    confirmBtn: { content: '移除', theme: 'danger' },
    onConfirm: async () => {
      try {
        await manageApi.removeMember(projectId, row.user_id);
        MessagePlugin.success('成员已移除');
        await load();
      } catch (error: any) {
        notifyError(error, '移除成员失败');
      }
      dialog.hide();
    },
  });
}

async function addMember() {
  memberSaving.value = true;
  try {
    await manageApi.addMember(projectId, { user_id: memberForm.user_id, role: memberForm.role });
    MessagePlugin.success('成员已添加');
    memberForm.user_id = 0;
    await load();
  } catch (error: any) {
    notifyError(error, '添加成员失败');
  } finally {
    memberSaving.value = false;
  }
}

onMounted(load);
</script>
<style lang="less" scoped>
@import '@/manage/style/page';

.project-detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0 14px;

  &__title {
    font-size: 18px;
    font-weight: 600;
  }
}
</style>
