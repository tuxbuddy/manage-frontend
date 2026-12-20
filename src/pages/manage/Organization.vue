<template>
  <!-- 组织架构：业务层级(卡片式新增)+部门，左右双卡布局（复刻原版 card-info 风格）。 -->
  <div class="page-container">
    <div class="org-header">
      <span class="org-header__title">组织架构</span>
    </div>

    <el-row :gutter="16">
      <el-col :span="12">
        <CardInfo card-title="业务层级">
          <div class="org-toolbar">
            <el-input
              v-model="businessForm.name"
              placeholder="名称"
              style="width: 130px"
              @enter="addBusiness"/>
            <el-input
              v-model="businessForm.responser"
              placeholder="负责人"
              style="width: 110px"
              @enter="addBusiness"/>
            <!-- 上级：不选即一级；层级由后端按父节点推导，避免层深与父子关系对不上。 -->
            <el-select
              v-model="businessParentId"
              placeholder="上级"
              clearable
              style="width: 120px">
              <el-option :value="0" label="无（一级）"/>
              <el-option
                v-for="item in businessParentOptions"
                :key="item.id"
                :value="item.id"
                :label="item.label"/>
            </el-select>
            <el-button plain :disabled="!projectId" @click="addBusiness">
              <template #icon><MIcon name="add"/></template>
              新增
            </el-button>
          </div>
          <MTable
            row-key="id"
            size="small"
            :data="business"
            :columns="businessColumns"
            :empty="'还没有业务层级：用上方输入框新增（名称 / 负责人 / 上级），层级会按上级自动推导'">
            <template #level="{ row }">
              <el-tag type="primary" light effect="plain">业务{{ row.level }}</el-tag>
            </template>
            <template #name="{ row }">
              <span class="org-name" :style="indentStyle(row)">{{ row.name }}</span>
            </template>
            <template #business_action="{ row }">
              <el-button size="small" type="danger" plain @click="confirmRemoveBusiness(row)">删除</el-button>
            </template>
          </MTable>
        </CardInfo>
      </el-col>
      <el-col :span="12">
        <CardInfo card-title="部门">
          <div class="org-toolbar">
            <el-input
              v-model="departmentName"
              placeholder="部门名称"
              style="width: 150px"
              @enter="addDepartment"/>
            <el-select
              v-model="departmentParentId"
              placeholder="上级"
              clearable
              style="width: 120px">
              <el-option :value="0" label="无（一级）"/>
              <el-option
                v-for="item in departmentParentOptions"
                :key="item.id"
                :value="item.id"
                :label="item.label"/>
            </el-select>
            <el-button plain @click="addDepartment">
              <template #icon><MIcon name="add"/></template>
              新增
            </el-button>
          </div>
          <MTable
            row-key="id"
            size="small"
            :data="departments"
            :columns="departmentColumns"
            :empty="'还没有部门：用上方输入框新增部门名称，之后可在主机资产信息里选择归属'">
            <template #level="{ row }">
              <el-tag type="info" effect="plain">{{ row.level }}</el-tag>
            </template>
            <template #name="{ row }">
              <span class="org-name" :style="indentStyle(row)">{{ row.name }}</span>
            </template>
            <template #department_action="{ row }">
              <el-button size="small" type="danger" plain @click="confirmRemoveDepartment(row)">删除</el-button>
            </template>
          </MTable>
        </CardInfo>
      </el-col>
    </el-row>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { ElMessage as MessagePlugin } from 'element-plus';
import { DialogPlugin } from '@/manage/confirm';
import { orgApi, type BusinessNode, type DepartmentNode } from '@/manage/api';
import { useProjectScope } from '@/manage/projectScope';
import CardInfo from '@/manage/components/CardInfo.vue';

const { projectId, bindScope } = useProjectScope();
const business = ref<BusinessNode[]>([]);
const departments = ref<DepartmentNode[]>([]);
const businessForm = reactive({ name: '', responser: '' });
const departmentName = ref('');
const businessParentId = ref(0);
const departmentParentId = ref(0);
const businessColumns = [
  { colKey: 'level', title: '层级', width: 90 },
  { colKey: 'name', title: '名称', ellipsis: true },
  { colKey: 'responser', title: '负责人', width: 120 },
  { colKey: 'business_action', title: '操作', width: 80 },
];
const departmentColumns = [
  { colKey: 'level', title: '层级', width: 80 },
  { colKey: 'name', title: '名称', ellipsis: true },
  { colKey: 'department_action', title: '操作', width: 80 },
];

// 后端错误信息统一是英文，界面按码表翻译；未收录的原样透出，便于排查。
const ERROR_TEXT: Record<string, string> = {
  'name is required': '名称不能为空',
  'parent business hierarchy not found': '上级业务层级不存在',
  'parent department not found': '上级部门不存在',
  'business hierarchy name already exists': '同一上级下已存在同名业务层级',
  'department name already exists': '同一上级下已存在同名部门',
  'business hierarchy still has child nodes; delete them first': '该业务层级下还有子层级，请先删除子层级',
  'department still has child departments; delete them first': '该部门下还有子部门，请先删除子部门',
  'business hierarchy not found': '业务层级不存在',
  'department not found': '部门不存在',
  'business hierarchy cannot be its own parent': '不能把自身设为上级',
  'authorization required': '登录已失效，请重新登录',
  'project admin required': '需要项目管理员权限',
  'super admin required': '需要超级管理员权限',
};
function errorText(error: any, fallback: string): string {
  const raw = String(error?.message || '').trim();
  return ERROR_TEXT[raw] || raw || fallback;
}

// 层级缩进：让平铺列表也能看出父子关系。
function indentStyle(row: { level?: number }) {
  const level = Number(row.level || 1);
  return { paddingLeft: `${Math.max(0, level - 1) * 14}px` };
}

function parentOptions<T extends { id: number; name: string; level?: number }>(rows: T[]) {
  return rows.map((item) => ({
    id: item.id,
    label: `${'　'.repeat(Math.max(0, Number(item.level || 1) - 1))}${item.name}`,
  }));
}
const businessParentOptions = computed(() => parentOptions(business.value));
const departmentParentOptions = computed(() => parentOptions(departments.value));

async function loadBusiness() {
  if (!projectId.value) return;
  try {
    const data = await orgApi.listBusiness(projectId.value);
    business.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载业务层级失败', ERROR_TEXT);
  }
}
async function addBusiness() {
  const name = businessForm.name.trim();
  if (!projectId.value) {
    MessagePlugin.warning('请先选择项目');
    return;
  }
  if (!name) {
    MessagePlugin.warning('请输入业务层级名称');
    return;
  }
  try {
    await orgApi.createBusiness(projectId.value, {
      name,
      responser: businessForm.responser.trim(),
      parent_id: businessParentId.value || undefined,
    });
    businessForm.name = '';
    businessForm.responser = '';
    businessParentId.value = 0;
    await loadBusiness();
    MessagePlugin.success('新增成功');
  } catch (error: any) {
    notifyError(error, '新增失败', ERROR_TEXT);
  }
}
function confirmRemoveBusiness(row: BusinessNode) {
  DialogPlugin.confirm({
    header: '删除业务层级',
    body: '删除后不可恢复，确认删除该业务层级？',
    confirmBtn: { content: '删除', theme: 'danger' },
    onConfirm: async () => {
      await removeBusiness(row);
    },
  });
}
async function removeBusiness(row: BusinessNode) {
  try {
    await orgApi.removeBusiness(row.id);
    await loadBusiness();
    MessagePlugin.success('删除成功');
  } catch (error: any) {
    notifyError(error, '删除失败', ERROR_TEXT);
  }
}
async function loadDepartments() {
  try {
    const data = await orgApi.listDepartments();
    departments.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载部门失败', ERROR_TEXT);
  }
}
async function addDepartment() {
  const name = departmentName.value.trim();
  if (!name) {
    MessagePlugin.warning('请输入部门名称');
    return;
  }
  try {
    await orgApi.createDepartment({
      name,
      parent_id: departmentParentId.value || undefined,
    });
    departmentName.value = '';
    departmentParentId.value = 0;
    await loadDepartments();
    MessagePlugin.success('新增成功');
  } catch (error: any) {
    notifyError(error, '新增失败', ERROR_TEXT);
  }
}
function confirmRemoveDepartment(row: DepartmentNode) {
  DialogPlugin.confirm({
    header: '删除部门',
    body: '删除后不可恢复，确认删除该部门？',
    confirmBtn: { content: '删除', theme: 'danger' },
    onConfirm: async () => {
      await removeDepartment(row);
    },
  });
}
async function removeDepartment(row: DepartmentNode) {
  try {
    await orgApi.removeDepartment(row.id);
    await loadDepartments();
    MessagePlugin.success('删除成功');
  } catch (error: any) {
    notifyError(error, '删除失败', ERROR_TEXT);
  }
}

onMounted(async () => {
  try {
    await bindScope();
    await loadBusiness();
    await loadDepartments();
  } catch (error: any) {
    notifyError(error, '初始化失败', ERROR_TEXT);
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
  flex-wrap: wrap;  // 窄卡片下换行而不是把输入框压成小方块
  gap: 8px;
  align-items: center;
  margin-bottom: 10px;

  .el-input,
  .el-select {
    // EP 控件无 TDesign 的最小宽保护，压缩下会退化成只剩箭头的小方块
    flex-shrink: 0;
  }
}

.org-name {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
</style>
