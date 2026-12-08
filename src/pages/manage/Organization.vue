<template>
  <!-- 组织架构：业务层级(卡片式新增)+部门，左右双卡布局（复刻原版 card-info 风格）。 -->
  <div class="page-container">
    <div class="org-header">
      <span class="org-header__title">组织架构</span>
    </div>

    <t-row :gutter="16">
      <t-col :span="7">
        <CardInfo card-title="业务层级">
          <div class="org-toolbar">
            <t-input v-model="businessForm.name" placeholder="名称" style="width: 160px" />
            <t-input v-model="businessForm.responser" placeholder="负责人" style="width: 140px" />
            <t-button variant="outline" :disabled="!projectId" @click="addBusiness">
              <template #icon><t-icon name="add" /></template>
              新增
            </t-button>
          </div>
          <t-table row-key="id" size="small" :data="business" :columns="businessColumns">
            <template #level="{ row }">
              <t-tag theme="primary" light variant="light-outline">业务{{ row.level }}</t-tag>
            </template>
            <template #business_action="{ row }">
              <t-link theme="danger" @click="removeBusiness(row)">删除</t-link>
            </template>
          </t-table>
        </CardInfo>
      </t-col>
      <t-col :span="5">
        <CardInfo card-title="部门">
          <div class="org-toolbar">
            <t-input v-model="departmentName" placeholder="部门名称" style="width: 160px" @enter="addDepartment" />
            <t-button variant="outline" @click="addDepartment">
              <template #icon><t-icon name="add" /></template>
              新增
            </t-button>
          </div>
          <t-table row-key="id" size="small" :data="departments" :columns="departmentColumns">
            <template #department_action="{ row }">
              <t-link theme="danger" @click="removeDepartment(row)">删除</t-link>
            </template>
          </t-table>
        </CardInfo>
      </t-col>
    </t-row>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { orgApi, type BusinessNode, type DepartmentNode } from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import CardInfo from '@/manage/components/CardInfo.vue';

const { projectId, bindScope } = useProjectScope();
const business = ref<BusinessNode[]>([]);
const departments = ref<DepartmentNode[]>([]);
const businessForm = reactive({ name: '', responser: '' });
const departmentName = ref('');
const businessColumns = [
  { colKey: 'level', title: '层级', width: 90 },
  { colKey: 'name', title: '名称', width: 180 },
  { colKey: 'responser', title: '负责人', width: 140 },
  { colKey: 'business_action', title: '操作', width: 80 },
];
const departmentColumns = [
  { colKey: 'level', title: '层级', width: 80 },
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
    await bindScope();
    await loadBusiness();
    await loadDepartments();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.org-header {
  padding: 4px 0 14px;

  &__title {
    font-size: 18px;
    font-weight: 600;
  }
}

.org-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 10px;
}
</style>
