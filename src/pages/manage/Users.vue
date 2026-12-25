<template>
  <div class="page-container">
    <div class="users-header">
      <span class="users-header__title">用户管理</span>
      <el-button v-if="isSuperAdmin" type="primary" @click="openCreate">
        <template #icon><MIcon name="add"/></template>
        新建用户
      </el-button>
    </div>

    <el-alert v-if="!isSuperAdmin" type="warning" title="仅超级管理员可以查看和创建用户"/>

    <template v-else>
      <search-box :show-query="false">
        <el-form-item label="关键字">
          <el-input v-model="keyword" placeholder="用户名 / 显示名" clearable style="width: 240px" @enter="reload" @clear="reload"/>
        </el-form-item>
      </search-box>

      <div v-loading="loading">
        <el-empty v-if="!loading && rows.length === 0" description="暂无用户"/>
        <MTable v-else row-key="id" hover stripe :data="rows" :columns="columns">
          <template #is_super_admin="{ row }">
            <el-tag :type="row.is_super_admin ? 'primary' : 'info'" effect="light">
              {{ row.is_super_admin ? '超管' : '普通用户' }}
            </el-tag>
          </template>
          <template #status="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">{{ row.status === 1 ? '启用' : '禁用' }}</el-tag>
          </template>
          <template #oidc="{ row }">
            <template v-if="row.oidc_bound">
              <el-tag type="success" effect="light">已绑定 #{{ row.oidc_sub }}</el-tag>
              <el-link underline="never" type="primary" style="margin-left: 8px" @click="unbindOIDC(row)">解绑</el-link>
            </template>
            <el-link v-else underline="never" type="primary" @click="openBindOIDC(row)">绑定统一身份</el-link>
          </template>
          <template #action="{ row }">
            <el-space :size="8" separator="|">
              <el-link underline="never" type="primary" @click="openEdit(row)">编辑</el-link>
              <el-link underline="never" type="primary" @click="openReset(row)">重置密码</el-link>
              <el-link underline="never" type="primary" @click="openPermissions(row)">权限</el-link>
              <el-link underline="never" type="danger" @click="removeUser(row)">删除</el-link>
            </el-space>
          </template>
        </MTable>
      </div>

      <el-pagination
        v-if="total > 0"
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :total="total"
        style="margin-top: 12px; justify-content: flex-end"
        @change="load"/>
    </template>
  </div>

  <el-dialog v-model="createVisible" title="新建用户"  width="460px">
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent="submit">
      <el-form-item label="用户名" name="username">
        <el-input v-model="form.username" placeholder="登录用户名"/>
      </el-form-item>
      <el-form-item label="密码" name="password">
        <el-input v-model="form.password" type="password" placeholder="至少 6 位"/>
      </el-form-item>
      <el-form-item label="显示名" name="display_name">
        <el-input v-model="form.display_name" placeholder="可选"/>
      </el-form-item>
      <el-form-item label="超级管理员" name="is_super_admin">
        <el-switch v-model="form.is_super_admin"/>
      </el-form-item>
      <div class="manage-dialog-actions">
        <el-button plain @click="createVisible = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="creating">创建</el-button>
      </div>
    </el-form>
  </el-dialog>

  <el-dialog v-model="editVisible" title="编辑用户"  width="460px">
    <el-form :model="editForm" label-position="top" @submit.prevent="submitEdit">
      <el-form-item label="用户名"><el-input v-model="editForm.username"/></el-form-item>
      <el-form-item label="显示名"><el-input v-model="editForm.display_name"/></el-form-item>
      <el-form-item label="超级管理员"><el-switch v-model="editForm.is_super_admin"/></el-form-item>
      <el-form-item label="启用"><el-switch v-model="editForm.enabled"/></el-form-item>
      <div class="manage-dialog-actions">
        <el-button plain @click="editVisible = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="saving">保存</el-button>
      </div>
    </el-form>
  </el-dialog>

  <el-dialog v-model="resetVisible" title="重置密码"  width="420px">
    <el-form :model="resetForm" label-position="top" @submit.prevent="submitReset">
      <el-form-item label="新密码"><el-input v-model="resetForm.password" type="password" placeholder="至少 6 位"/></el-form-item>
      <div class="manage-dialog-actions">
        <el-button plain @click="resetVisible = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="resetting">重置</el-button>
      </div>
    </el-form>
  </el-dialog>

  <el-dialog v-model="permissionVisible" title="用户权限覆盖"  width="620px">
    <p class="manage-tip">
      为「{{ permissionUser?.username }}」配置路径级放行；留空表示沿用角色默认权限。通配符示例：/manage/*。
    </p>
    <div class="manage-toolbar">
      <el-input v-model="permissionForm.path" placeholder="/manage/audit 或 /manage/*" style="width: 260px"/>
      <el-input v-model="permissionForm.actions" placeholder="动作，可选：GET,POST" style="width: 220px"/>
      <el-button type="primary" @click="addPermission">添加/更新</el-button>
    </div>
    <MTable row-key="path" size="small" :data="permissionList" :columns="permissionColumns">
      <template #action="{ row }">
        <el-button text size="small" type="danger" @click="removePermission(row)">删除</el-button>
      </template>
    </MTable>
  </el-dialog>

  <el-dialog v-model="bindOIDCVisible" title="绑定统一身份" width="480px">
    <p class="manage-tip">
      将本地账号「{{ bindOIDCTarget?.username }}」绑定到当前 Zeus 的指定用户编号（sub）。
      绑定后该账号可从「统一身份登录」进入，并保留原有的超级管理员、部门与权限配置。
      用户编号可在 Zeus 管理后台的用户信息中查看。
    </p>
    <el-form :model="bindOIDCForm" label-position="top" @submit.prevent="submitBindOIDC">
      <el-form-item label="Zeus 用户编号（sub）">
        <el-input v-model="bindOIDCForm.sub" placeholder="例如 1" autocomplete="off"/>
      </el-form-item>
      <div class="manage-dialog-actions">
        <el-button plain @click="bindOIDCVisible = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="bindingOIDC">绑定</el-button>
      </div>
    </el-form>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import { manageApi, manageSession, userPermissionApi, type ManageUser, type UserPermission } from '@/manage/api';
import { formatTime } from '@/manage/format';
import SearchBox from '@/manage/components/SearchBox.vue';

defineOptions({ name: 'ManageUsers' });

const isSuperAdmin = computed(() => manageSession.user()?.is_super_admin === true);
const loading = ref(false);
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<ManageUser[]>([]);
const permissionUser = ref<ManageUser | null>(null);
const editing = ref<ManageUser | null>(null);

// 页面上下文：正打开的用户（权限/编辑）优先，否则给列表筛选。
usePublishSelection(() => {
  const u = editing.value || permissionUser.value;
  if (u) return { kind: '用户', id: u.id, name: u.username, display: u.display_name };
  const filter: Record<string, unknown> = { kind: '用户列表', total: total.value };
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});
const permissionVisible = ref(false);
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
  { colKey: 'oidc', title: '统一身份', width: 160 },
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
    // 用户列表走 IDL 生成的 UserInfo（不含 OIDC 字段），绑定状态由专用只读接口补齐。
    const bindings = await manageApi.listUserOIDCBindings()
      .then((res) => res.bindings || {})
      .catch(() => ({} as Record<string, string>));
    list.value = (data.list || []).map((item) => {
      const sub = bindings[String(item.id)];
      return { ...item, oidc_bound: Boolean(sub), oidc_sub: sub || undefined };
    });
    total.value = data.total || 0;
  } catch (error: any) {
    notifyError(error, '加载用户失败');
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
    notifyError(error, '保存失败');
  } finally {
    saving.value = false;
  }
}

const resetVisible = ref(false);
const resetting = ref(false);
const resetTarget = ref<ManageUser | null>(null);
const resetForm = reactive({ password: '' });

const bindOIDCVisible = ref(false);
const bindingOIDC = ref(false);
const bindOIDCTarget = ref<ManageUser | null>(null);
const bindOIDCForm = reactive({ sub: '' });
function openBindOIDC(row: ManageUser) {
  bindOIDCTarget.value = row;
  bindOIDCForm.sub = '';
  bindOIDCVisible.value = true;
}
async function submitBindOIDC() {
  if (!bindOIDCTarget.value) return;
  const sub = bindOIDCForm.sub.trim();
  if (!sub) {
    MessagePlugin.warning('请输入 Zeus 用户编号（sub）');
    return;
  }
  bindingOIDC.value = true;
  try {
    await manageApi.bindUserOIDC(bindOIDCTarget.value.id, sub);
    MessagePlugin.success('已绑定统一身份');
    bindOIDCVisible.value = false;
    await load();
  } catch (error: any) {
    notifyError(error, '绑定失败');
  } finally {
    bindingOIDC.value = false;
  }
}
function unbindOIDC(row: ManageUser) {
  const dialog = DialogPlugin.confirm({
    header: '解除统一身份绑定',
    body: `确认解除账号「${row.username}」的统一身份绑定？解除后该账号将不能通过统一身份登录，本地口令与部门权限保持不变。`,
    onConfirm: async () => {
      try {
        await manageApi.unbindUserOIDC(row.id);
        MessagePlugin.success('已解除绑定');
        await load();
      } catch (error: any) {
        notifyError(error, '解除绑定失败');
      }
      dialog.hide();
    },
  });
}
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
    notifyError(error, '重置失败');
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
        notifyError(error, '删除失败');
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
    notifyError(error, '创建失败');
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
    notifyError(error, '加载权限失败');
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
    notifyError(error, '保存权限失败');
  }
}
async function removePermission(row: UserPermission) {
  if (!permissionUser.value) return;
  try {
    await userPermissionApi.remove(permissionUser.value.id, row.path);
    permissionList.value = permissionList.value.filter((item) => item.path !== row.path);
  } catch (error: any) {
    notifyError(error, '删除权限失败');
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
