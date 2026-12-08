<template>
  <t-card :bordered="false" title="组织与业务层级">
    <template #actions>
      <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="loadBusiness">
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
    </template>

    <t-row :gutter="16">
      <t-col :span="7">
        <t-card :bordered="false" title="业务层级" size="small">
          <div class="manage-toolbar">
            <t-input v-model="businessForm.name" placeholder="名称" style="width: 160px" />
            <t-input v-model="businessForm.responser" placeholder="负责人" style="width: 140px" />
            <t-button variant="outline" :disabled="!projectId" @click="addBusiness">新增</t-button>
          </div>
          <t-table row-key="id" size="small" :data="business" :columns="businessColumns">
            <template #business_action="{ row }">
              <t-button variant="text" size="small" theme="danger" @click="removeBusiness(row)">删除</t-button>
            </template>
          </t-table>
        </t-card>
      </t-col>
      <t-col :span="5">
        <t-card :bordered="false" title="部门" size="small">
          <div class="manage-toolbar">
            <t-input v-model="departmentName" placeholder="部门名称" style="width: 160px" />
            <t-button variant="outline" @click="addDepartment">新增</t-button>
          </div>
          <t-table row-key="id" size="small" :data="departments" :columns="departmentColumns">
            <template #department_action="{ row }">
              <t-button variant="text" size="small" theme="danger" @click="removeDepartment(row)">删除</t-button>
            </template>
          </t-table>
        </t-card>
      </t-col>
    </t-row>
  </t-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  manageApi,
  orgApi,
  type BusinessNode,
  type DepartmentNode,
  type Project,
} from '@/manage/api';

const projects = ref<Project[]>([]);
const projectId = ref(0);
const business = ref<BusinessNode[]>([]);
const departments = ref<DepartmentNode[]>([]);
const businessForm = reactive({ name: '', responser: '' });
const departmentName = ref('');
const businessColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'level', title: '层级', width: 70 },
  { colKey: 'name', title: '名称', width: 150 },
  { colKey: 'responser', title: '负责人', width: 120 },
  { colKey: 'business_action', title: '操作', width: 80 },
];
const departmentColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'level', title: '层级', width: 70 },
  { colKey: 'name', title: '名称', ellipsis: true },
  { colKey: 'department_action', title: '操作', width: 80 },
];

async function loadBusiness() {
  if (!projectId.value) return;
  try {
    const data = await orgApi.listBusiness(projectId.value);
    business.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载业务层级失败');
  }
}
async function addBusiness() {
  if (!businessForm.name.trim()) return;
  try {
    await orgApi.createBusiness(projectId.value, { name: businessForm.name, responser: businessForm.responser });
    businessForm.name = '';
    businessForm.responser = '';
    await loadBusiness();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '新增失败');
  }
}
async function removeBusiness(row: BusinessNode) {
  try {
    await orgApi.removeBusiness(row.id);
    await loadBusiness();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}
async function loadDepartments() {
  try {
    const data = await orgApi.listDepartments();
    departments.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载部门失败');
  }
}
async function addDepartment() {
  if (!departmentName.value.trim()) return;
  try {
    await orgApi.createDepartment({ name: departmentName.value });
    departmentName.value = '';
    await loadDepartments();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '新增失败');
  }
}
async function removeDepartment(row: DepartmentNode) {
  try {
    await orgApi.removeDepartment(row.id);
    await loadDepartments();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}

onMounted(async () => {
  try {
    const data = await manageApi.listProjects({ page: 1, page_size: 100 });
    projects.value = data.list || [];
    if (projects.value.length) {
      projectId.value = projects.value[0].id;
      await loadBusiness();
    }
    await loadDepartments();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>
