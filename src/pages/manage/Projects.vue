<template>
  <div class="page-container">
  <div class="projects-header">
    <span class="projects-header__title">全部部门</span>
    <el-button type="primary" @click="openCreate">
      <template #icon><MIcon name="add"/></template>
      创建部门
    </el-button>
  </div>

    <div class="manage-toolbar">
      <el-input v-model="keyword" placeholder="按名称搜索" clearable style="width: 240px" @enter="reload"/>
      <el-button plain @click="reload">查询</el-button>
    </div>

    <div v-loading="loading">
      <el-empty v-if="!loading && rows.length === 0" description="暂无部门"/>
      <MTable v-else row-key="id" hover stripe :data="rows" :columns="columns">
        <template #name="{ row }">
          <el-link underline="never" type="primary" @click="openDetail(row)">{{ row.name }}</el-link>
        </template>
        <template #my_role="{ row }">
          <el-tag :type="row.my_role === 'member' ? 'info' : 'primary'">{{ roleLabel(row.my_role) }}</el-tag>
        </template>
        <template #action="{ row }">
          <el-space size="small">
            <el-button text size="small" @click="openMembers(row)">成员</el-button>
            <el-button v-if="canManage(row)" text size="small" @click="openEdit(row)">编辑</el-button>
            <el-button v-if="canManage(row)" text size="small" type="danger" @click="removeProject(row)">删除</el-button>
          </el-space>
        </template>
      </MTable>
    </div>

    <div v-if="total > 0" class="manage-pager">
      <el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="total" @change="load"/>
    </div>
  </div>

  <!-- 创建部门 -->
  <el-dialog v-model="createVisible" title="创建部门"  width="460px">
    <el-form ref="createFormRef" :model="createForm" :rules="projectRules" label-position="top" @submit.prevent="submitCreate">
      <el-form-item label="名称" name="name">
        <el-input v-model="createForm.name" placeholder="例如：生产环境"/>
      </el-form-item>
      <el-form-item label="标识" name="en_name">
        <el-input v-model="createForm.en_name" placeholder="例如：prod（可选）"/>
      </el-form-item>
      <el-form-item label="描述" name="description">
        <el-input v-model="createForm.description" :autosize="{ minRows: 2, maxRows: 4 }" type="textarea" />
      </el-form-item>
      <div class="manage-dialog-actions">
        <el-button plain @click="createVisible = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="creating">创建</el-button>
      </div>
    </el-form>
  </el-dialog>

  <!-- 修改部门 -->
  <el-dialog v-model="editVisible" title="修改部门"  width="460px">
    <el-form ref="editFormRef" :model="editForm" :rules="projectRules" label-position="top" @submit.prevent="submitEdit">
      <el-form-item label="名称" name="name">
        <el-input v-model="editForm.name"/>
      </el-form-item>
      <el-form-item label="描述" name="description">
        <el-input v-model="editForm.description" :autosize="{ minRows: 2, maxRows: 4 }" type="textarea" />
      </el-form-item>
      <div class="manage-dialog-actions">
        <el-button plain @click="editVisible = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="editing">保存</el-button>
      </div>
    </el-form>
  </el-dialog>

  <!-- 项目成员 -->
  <el-dialog v-model="membersVisible" :title="`成员 · ${current?.name || ''}`"  width="860px">
    <div v-loading="membersLoading">
      <MTable row-key="user_id" :data="memberRows" :columns="memberColumns" size="small">
        <template #role="{ row }">
          <el-tag :type="row.role === 'admin' ? 'primary' : 'info'">{{ row.role }}</el-tag>
        </template>
        <template #action="{ row }">
          <!-- 项目所有者与当前登录人不能移除，避免把自己或所有者锁在部门外。 -->
          <el-button
            text
            size="small"
            type="danger"
            :disabled="row.user_id === current?.owner_id || row.user_id === currentUser?.id"
            @click="removeMember(row)">
            移除
          </el-button>
        </template>
      </MTable>
    </div>
    <div v-if="current && canManage(current)" class="manage-member-add">
      <el-divider>添加成员</el-divider>
      <el-form :model="memberForm" label-position="top" @submit.prevent="submitMember">
        <el-form-item label="用户">
          <!-- 超管可列出用户时用下拉选择；列不到用户（非超管）时退回手填用户 ID。 -->
          <el-select
            v-if="userOptions.length"
            v-model="memberForm.user_id"
            placeholder="选择要加入的用户"
            filterable
            style="width: 260px">
            <el-option v-for="item in userOptions" :key="item.value" :value="item.value" :label="item.label"/>
          </el-select>
          <span v-else-if="usersLoaded" class="manage-tip">没有可加入的用户：所有用户都已在该部门内</span>
          <el-input-number v-else v-model="memberForm.user_id" :min="1"/>
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="memberForm.role">
            <el-option value="member" label="member（只读）"/>
            <el-option value="admin" label="admin（可管理）"/>
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" native-type="submit" :loading="memberAdding">添加</el-button>
        </el-form-item>
      </el-form>
      <p class="manage-tip">
        {{ usersLoaded ? '列表只显示还没加入该部门的用户。' : '用户 ID 可在「用户」页面查看（仅超级管理员可见该页面）。' }}
      </p>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRouter } from 'vue-router';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import { manageApi, manageSession, type Project, type ProjectMember } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { fetchAllPages } from '@/manage/fetchAll';

defineOptions({ name: 'ManageProjects' });

const router = useRouter();
function openDetail(row: { id: number }) {
  router.push(`/manage/projects/${row.id}`);
}
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<Project[]>([]);
const loading = ref(false);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'name', title: '名称', width: 160 },
  { colKey: 'en_name', title: '标识', width: 120 },
  { colKey: 'description', title: '描述', ellipsis: true },
  { colKey: 'my_role', title: '我的角色', width: 110 },
  { colKey: 'member_count', title: '成员', width: 80 },
  { colKey: 'created_display', title: '创建时间', width: 170 },
  { colKey: 'action', title: '操作', width: 140 },
];
const rows = computed(() => list.value.map((item) => ({ ...item, created_display: formatTime(item.created_at) })));

function roleLabel(role: string): string {
  if (role === 'global') return '超管';
  if (role === 'admin') return '管理员';
  if (role === 'member') return '成员';
  return role || '-';
}
function canManage(row: Project): boolean {
  return row.my_role === 'admin' || row.my_role === 'global';
}

async function load() {
  loading.value = true;
  try {
    const data = await manageApi.listProjects({ page: page.value, page_size: pageSize.value, keyword: keyword.value || undefined });
    list.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    notifyError(error, '加载项目失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

// 新建
const createVisible = ref(false);
const creating = ref(false);
const createFormRef = ref();
const createForm = reactive({ name: '', en_name: '', description: '' });
const projectRules = {
  name: [{ required: true, message: '请输入项目名称', type: 'error' as const }],
};
function removeProject(row: Project) {
  const dialog = DialogPlugin.confirm({
    header: '删除项目',
    body: `确认删除项目「${row.name}」？仍有节点/仓库/自定义命令时会被拒绝。`,
    onConfirm: async () => {
      try {
        await manageApi.deleteProject(row.id);
        MessagePlugin.success('项目已删除');
        await load();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
      dialog.hide();
    },
  });
}

function openCreate() {
  createForm.name = '';
  createForm.en_name = '';
  createForm.description = '';
  createVisible.value = true;
}
async function submitCreate() {
  const valid = await createFormRef.value?.validate();
  if (valid !== true) return;
  creating.value = true;
  try {
    await manageApi.createProject({ ...createForm });
    MessagePlugin.success('项目已创建');
    createVisible.value = false;
    reload();
  } catch (error: any) {
    notifyError(error, '创建失败');
  } finally {
    creating.value = false;
  }
}

// 编辑
const editVisible = ref(false);
const editing = ref(false);
const editFormRef = ref();
const editForm = reactive({ name: '', description: '' });
const editingId = ref(0);
function openEdit(row: Project) {
  editingId.value = row.id;
  editForm.name = row.name;
  editForm.description = row.description;
  editVisible.value = true;
}
async function submitEdit() {
  const valid = await editFormRef.value?.validate();
  if (valid !== true) return;
  editing.value = true;
  try {
    await manageApi.updateProject(editingId.value, { ...editForm });
    MessagePlugin.success('已保存');
    editVisible.value = false;
    load();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    editing.value = false;
  }
}

// 成员
const membersVisible = ref(false);
const membersLoading = ref(false);
const members = ref<ProjectMember[]>([]);
const current = ref<Project | null>(null);
const memberAdding = ref(false);
const memberForm = reactive({ user_id: 1, role: 'member' });
// userOptions：可加入该部门的候选用户（仅超管能列出用户，非超管保持手填 ID）。
const userOptions = ref<{ label: string; value: number }[]>([]);
// usersLoaded：用户列表是否已成功取到（取到但被过滤空时提示，而不是退回手填 ID）。
const usersLoaded = ref(false);
const memberColumns = [
  { colKey: 'user_id', title: '用户 ID', width: 80 },
  { colKey: 'username', title: '用户名', width: 130 },
  { colKey: 'display_name', title: '显示名', width: 130 },
  { colKey: 'role', title: '角色', width: 90 },
  { colKey: 'joined_display', title: '加入时间', width: 165 },
  { colKey: 'action', title: '操作', width: 80, fixed: 'right' },
];
// currentUser：用于判断“不能移除自己”。
const currentUser = computed(() => manageSession.user());
const memberRows = computed(() => members.value.map((item) => ({ ...item, joined_display: formatTime(item.joined_at) })));

async function loadUserOptions() {
  usersLoaded.value = false;
  if (!manageSession.user()?.is_super_admin) return;
  try {
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const result = await fetchAllPages((page, pageSize) =>
      manageApi.listUsers({ page, page_size: pageSize }),
    );
    userOptions.value = result.items.map((user) => ({
      value: user.id,
      label: `${user.display_name || user.username}（${user.username}）`,
    }));
    usersLoaded.value = true;
  } catch {
    // 列不出用户就保留手填 ID 的兜底输入，不影响添加成员。
    userOptions.value = [];
  }
}

// 已经在部门里的用户不再出现在候选里，避免重复添加后报错。
function pruneJoinedUsers() {
  if (!userOptions.value.length) return;
  const joined = new Set(members.value.map((item) => item.user_id));
  userOptions.value = userOptions.value.filter((item) => !joined.has(item.value));
}

async function loadMembers() {
  if (!current.value) return;
  membersLoading.value = true;
  try {
    const data = await manageApi.listMembers(current.value.id);
    members.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载成员失败');
  } finally {
    membersLoading.value = false;
  }
}

async function openMembers(row: Project) {
  current.value = row;
  memberForm.user_id = 1;
  memberForm.role = 'member';
  userOptions.value = [];
  usersLoaded.value = false;
  membersVisible.value = true;
  await Promise.all([loadMembers(), loadUserOptions()]);
  pruneJoinedUsers();
}

function removeMember(row: ProjectMember) {
  if (!current.value) return;
  const target = row.display_name || row.username || `用户 #${row.user_id}`;
  const dialog = DialogPlugin.confirm({
    header: '移除成员',
    body: `确认把「${target}」移出「${current.value.name}」？只解除部门成员关系，不删除用户账号。`,
    confirmBtn: { content: '移除', theme: 'danger' },
    onConfirm: async () => {
      try {
        if (!current.value) return;
        await manageApi.removeMember(current.value.id, row.user_id);
        MessagePlugin.success('成员已移除');
        await loadMembers();
        await loadUserOptions();
        pruneJoinedUsers();
        await load();
      } catch (error: any) {
        notifyError(error, '移除成员失败');
      }
      dialog.hide();
    },
  });
}

async function submitMember() {
  if (!current.value) return;
  memberAdding.value = true;
  try {
    if (!memberForm.user_id) {
      MessagePlugin.warning('请选择要加入的用户');
      return;
    }
    await manageApi.addMember(current.value.id, { user_id: memberForm.user_id, role: memberForm.role });
    MessagePlugin.success('成员已添加');
    memberForm.user_id = 0;
    await loadMembers();
    pruneJoinedUsers();
  } catch (error: any) {
    notifyError(error, '添加成员失败');
  } finally {
    memberAdding.value = false;
  }
}

onMounted(load);
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.projects-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0 14px;

  &__title {
    font-size: 18px;
    font-weight: 600;
  }
}

.manage-toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}
.manage-pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
.manage-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}
.manage-member-add {
  margin-top: 8px;
}
.manage-tip {
  margin: 0;
  color: #999;
  font-size: 12px;
}
</style>