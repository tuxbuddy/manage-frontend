<template>
  <div class="page-container">
    <div class="users-header">
      <span class="users-header__title">用户管理</span>
      <t-button v-if="isSuperAdmin" theme="primary" @click="openCreate">
        <template #icon><t-icon name="add" /></template>
        新建用户
      </t-button>
    </div>

    <t-alert v-if="!isSuperAdmin" theme="warning" title="仅超级管理员可以查看和创建用户" />

    <template v-else>
      <SearchBox :show-query="false">
        <t-form-item label="关键字">
          <t-input v-model="keyword" placeholder="用户名 / 显示名" clearable style="width: 240px" @enter="reload" @clear="reload" />
        </t-form-item>
      </SearchBox>

      <t-loading :loading="loading">
        <t-empty v-if="!loading && rows.length === 0" title="暂无用户" />
        <t-table v-else row-key="id" hover stripe :data="rows" :columns="columns">
          <template #is_super_admin="{ row }">
            <t-tag :theme="row.is_super_admin ? 'primary' : 'default'" variant="light">
              {{ row.is_super_admin ? '超管' : '普通用户' }}
            </t-tag>
          </template>
          <template #status="{ row }">
            <t-tag :theme="row.status === 1 ? 'success' : 'danger'">{{ row.status === 1 ? '启用' : '禁用' }}</t-tag>
          </template>
          <template #action="{ row }">
            <t-space size="8px" separator="|">
              <t-link theme="primary" @click="openEdit(row)">编辑</t-link>
              <t-link theme="primary" @click="openReset(row)">重置密码</t-link>
              <t-link theme="primary" @click="openPermissions(row)">权限</t-link>
              <t-link theme="danger" @click="removeUser(row)">删除</t-link>
            </t-space>
          </template>
        </t-table>
      </t-loading>

      <t-pagination
        v-if="total > 0"
        v-model="page"
        v-model:page-size="pageSize"
        :total="total"
        style="margin-top: 12px; justify-content: flex-end"
        @change="load"
      />
    </template>
  </div>

  <t-dialog v-model:visible="createVisible" header="新建用户" :footer="false" width="460px">
    <t-form ref="formRef" :data="form" :rules="rules" label-align="top" @submit="submit">
      <t-form-item label="用户名" name="username">
        <t-input v-model="form.username" placeholder="登录用户名" />
      </t-form-item>
      <t-form-item label="密码" name="password">
        <t-input v-model="form.password" type="password" placeholder="至少 6 位" />
      </t-form-item>
      <t-form-item label="显示名" name="display_name">
        <t-input v-model="form.display_name" placeholder="可选" />
      </t-form-item>
      <t-form-item label="超级管理员" name="is_super_admin">
        <t-switch v-model="form.is_super_admin" />
      </t-form-item>
      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="createVisible = false">取消</t-button>
        <t-button theme="primary" type="submit" :loading="creating">创建</t-button>
      </div>
    </t-form>
  </t-dialog>

  <t-dialog v-model:visible="editVisible" header="编辑用户" :footer="false" width="460px">
    <t-form :data="editForm" label-align="top" @submit="submitEdit">
      <t-form-item label="用户名"><t-input v-model="editForm.username" /></t-form-item>
      <t-form-item label="显示名"><t-input v-model="editForm.display_name" /></t-form-item>
      <t-form-item label="超级管理员"><t-switch v-model="editForm.is_super_admin" /></t-form-item>
      <t-form-item label="启用"><t-switch v-model="editForm.enabled" /></t-form-item>
      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="editVisible = false">取消</t-button>
        <t-button theme="primary" type="submit" :loading="saving">保存</t-button>
      </div>
    </t-form>
  </t-dialog>

  <t-dialog v-model:visible="resetVisible" header="重置密码" :footer="false" width="420px">
    <t-form :data="resetForm" label-align="top" @submit="submitReset">
      <t-form-item label="新密码"><t-input v-model="resetForm.password" type="password" placeholder="至少 6 位" /></t-form-item>
      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="resetVisible = false">取消</t-button>
        <t-button theme="primary" type="submit" :loading="resetting">重置</t-button>
      </div>
    </t-form>
  </t-dialog>

  <t-dialog v-model:visible="permissionVisible" header="用户权限覆盖" :footer="false" width="620px">
    <p class="manage-tip">
      为「{{ permissionUser?.username }}」配置路径级放行；留空表示沿用角色默认权限。通配符示例：/manage/*。
    </p>
    <div class="manage-toolbar">
      <t-input v-model="permissionForm.path" placeholder="/manage/audit 或 /manage/*" style="width: 260px" />
      <t-input v-model="permissionForm.actions" placeholder="动作，可选：GET,POST" style="width: 220px" />
      <t-button theme="primary" @click="addPermission">添加/更新</t-button>
    </div>
    <t-table row-key="path" size="small" :data="permissionList" :columns="permissionColumns">
      <template #action="{ row }">
        <t-button variant="text" size="small" theme="danger" @click="removePermission(row)">删除</t-button>
      </template>
    </t-table>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, manageSession, userPermissionApi, type ManageUser, type UserPermission } from '@/manage/api';
import { formatTime } from '@/manage/format';
import SearchBox from '@/manage/components/SearchBox.vue';

const isSuperAdmin = computed(() => manageSession.user()?.is_super_admin === true);
const loading = ref(false);
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<ManageUser[]>([]);

// 页面上下文：正打开的用户（权限/编辑）优先，否则给列表筛选。
usePublishSelection(() => {
  const u = editing.value || permissionUser.value;
  if (u) return { kind: '用户', id: u.id, name: u.username, display: u.display_name };
  const filter: Record<string, unknown> = { kind: '用户列表', total: total.value };
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});
const permissionVisible = ref(false);
const permissionUser = ref<ManageUser | null>(null);
const permissionList = ref<UserPermission[]>([]);
const permissionForm = reactive({ path: '', actions: '' });
const permissionColumns = [
  { colKey: 'path', title: '路径', width: 300 },
  { colKey: 'actions', title: '动作', width: 160 },
  { colKey: 'action', title: '操作', width: 100 },
];

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'username', title: '用户名', width: 160 },
  { colKey: 'display_name', title: '显示名', width: 160 },
  { colKey: 'is_super_admin', title: '类型', width: 110 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'created_display', title: '创建时间', width: 170 },
  // 固定在最右侧：1280 宽下表格会横向溢出，「删除」原本被裁切到可视区外。
  { colKey: 'action', title: '操作', width: 220, fixed: 'right' as const },
];
const rows = computed(() => list.value.map((item) => ({ ...item, created_display: formatTime(item.created_at) })));

async function load() {
  if (!isSuperAdmin.value) return;
  loading.value = true;
  try {
    const data = await manageApi.listUsers({ page: page.value, page_size: pageSize.value, keyword: keyword.value || undefined });
    list.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载用户失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

const editVisible = ref(false);
const saving = ref(false);
const editing = ref<ManageUser | null>(null);
const editForm = reactive({ username: '', display_name: '', is_super_admin: false, enabled: true });

function openEdit(row: ManageUser) {
  editing.value = row;
  editForm.username = row.username;
  editForm.display_name = row.display_name;
  editForm.is_super_admin = row.is_super_admin;
  editForm.enabled = row.status === 1;
  editVisible.value = true;
}
async function submitEdit() {
  if (!editing.value) return;
  saving.value = true;
  try {
    await manageApi.updateUser(editing.value.id, {
      username: editForm.username, display_name: editForm.display_name,
      is_super_admin: editForm.is_super_admin, status: editForm.enabled ? 1 : 0,
    });
    MessagePlugin.success('已保存');
    editVisible.value = false;
    await load();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

const resetVisible = ref(false);
const resetting = ref(false);
const resetTarget = ref<ManageUser | null>(null);
const resetForm = reactive({ password: '' });
function openReset(row: ManageUser) {
  resetTarget.value = row;
  resetForm.password = '';
  resetVisible.value = true;
}
async function submitReset() {
  if (!resetTarget.value || resetForm.password.length < 6) {
    MessagePlugin.warning('新密码至少 6 位');
    return;
  }
  resetting.value = true;
  try {
    await manageApi.resetUserPassword(resetTarget.value.id, resetForm.password);
    MessagePlugin.success('密码已重置');
    resetVisible.value = false;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '重置失败');
  } finally {
    resetting.value = false;
  }
}
function removeUser(row: ManageUser) {
  const dialog = DialogPlugin.confirm({
    header: '删除用户',
    body: `确认删除用户「${row.username}」？`,
    onConfirm: async () => {
      try {
        await manageApi.deleteUser(row.id);
        MessagePlugin.success('已删除');
        await load();
      } catch (error: any) {
        MessagePlugin.error(error?.message || '删除失败');
      }
      dialog.hide();
    },
  });
}

const createVisible = ref(false);
const creating = ref(false);
const formRef = ref();
const form = reactive({ username: '', password: '', display_name: '', is_super_admin: false });
const rules = {
  username: [{ required: true, message: '请输入用户名', type: 'error' as const }],
  password: [
    { required: true, message: '请输入密码', type: 'error' as const },
    { min: 6, message: '密码至少 6 位', type: 'error' as const },
  ],
};
function openCreate() {
  form.username = '';
  form.password = '';
  form.display_name = '';
  form.is_super_admin = false;
  createVisible.value = true;
}
async function submit() {
  const valid = await formRef.value?.validate();
  if (valid !== true) return;
  creating.value = true;
  try {
    await manageApi.createUser({ ...form });
    MessagePlugin.success('用户已创建');
    createVisible.value = false;
    reload();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建失败');
  } finally {
    creating.value = false;
  }
}

async function openPermissions(row: ManageUser) {
  permissionUser.value = row;
  permissionForm.path = '';
  permissionForm.actions = '';
  try {
    const data = await userPermissionApi.list(row.id);
    permissionList.value = data.list || [];
    permissionVisible.value = true;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载权限失败');
  }
}
async function addPermission() {
  if (!permissionUser.value || !permissionForm.path.trim()) return;
  try {
    // 输入框用逗号分隔多个动作，接口要求数组。
    const actions = permissionForm.actions
      .split(/[,，\s]+/)
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean);
    await userPermissionApi.upsert(permissionUser.value.id, {
      path: permissionForm.path.trim(),
      actions: actions.length ? actions : undefined,
    });
    permissionForm.path = '';
    permissionForm.actions = '';
    const data = await userPermissionApi.list(permissionUser.value.id);
    permissionList.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存权限失败');
  }
}
async function removePermission(row: UserPermission) {
  if (!permissionUser.value) return;
  try {
    await userPermissionApi.remove(permissionUser.value.id, row.path);
    permissionList.value = permissionList.value.filter((item) => item.path !== row.path);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除权限失败');
  }
}

onMounted(load);
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.users-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0 14px;

  &__title {
    font-size: 18px;
    font-weight: 600;
  }
}

.manage-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}
</style>