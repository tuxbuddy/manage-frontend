<template>
  <t-card :bordered="false" title="用户">
    <template #actions>
      <t-button v-if="isSuperAdmin" theme="primary" @click="openCreate">新建用户</t-button>
    </template>

    <t-alert v-if="!isSuperAdmin" theme="warning" title="仅超级管理员可以查看和创建用户" />

    <template v-else>
      <div class="manage-toolbar">
        <t-input v-model="keyword" placeholder="用户名 / 显示名" clearable style="width: 240px" @enter="reload" />
        <t-button variant="outline" @click="reload">查询</t-button>
      </div>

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
        </t-table>
      </t-loading>

      <div v-if="total > 0" class="manage-pager">
        <t-pagination v-model="page" v-model:pageSize="pageSize" :total="total" @change="load" />
      </div>
    </template>
  </t-card>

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
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, manageSession, type ManageUser } from '@/manage/api';
import { formatTime } from '@/manage/format';

const isSuperAdmin = computed(() => manageSession.user()?.is_super_admin === true);
const loading = ref(false);
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<ManageUser[]>([]);

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'username', title: '用户名', width: 160 },
  { colKey: 'display_name', title: '显示名', width: 160 },
  { colKey: 'is_super_admin', title: '类型', width: 110 },
  { colKey: 'status', title: '状态', width: 90 },
  { colKey: 'created_display', title: '创建时间', width: 170 },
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

onMounted(load);
</script>

<style lang="less" scoped>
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
</style>