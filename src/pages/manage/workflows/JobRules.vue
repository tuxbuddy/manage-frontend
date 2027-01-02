<template>
  <div class="wf-bar">
    <el-button
      v-if="canEdit"
      type="primary"
      @click="
        form = empty();
        open = true;
      "
      >添加规则</el-button
    >
    <span class="wf-muted">内置规则对所有项目生效，项目规则只能提高风险等级或阻止执行。</span>
    <span class="wf-spacer" />
    <el-button :loading="busy" @click="load">刷新</el-button>
  </div>
  <el-table :data="rows">
    <el-table-column prop="name" label="规则名称" min-width="145" />
    <el-table-column label="来源" width="85"
      ><template #default="{ row }">{{ row.builtin ? '内置' : '项目' }}</template></el-table-column
    >
    <el-table-column prop="kind" label="类型" width="108" />
    <el-table-column prop="pattern" label="匹配内容" min-width="210" show-overflow-tooltip />
    <el-table-column label="风险" width="78"
      ><template #default="{ row }"
        ><el-tag :type="tone(row.level)">{{ row.level }}</el-tag></template
      ></el-table-column
    >
    <el-table-column label="处理方式" width="116"
      ><template #default="{ row }">{{ row.action === 'deny' ? '禁止执行' : '要求审批' }}</template></el-table-column
    >
    <el-table-column v-if="canEdit" label="操作" fixed="right" width="81">
      <template #default="{ row }"
        ><el-button v-if="!row.builtin" link type="danger" :disabled="busy" @click="remove(row)"
          >删除</el-button
        ></template
      >
    </el-table-column>
  </el-table>
  <el-dialog v-model="open" title="添加项目规则" width="min(510px,94vw)">
    <el-form label-position="top">
      <el-form-item label="名称" required><el-input v-model="form.name" maxlength="128" /></el-form-item>
      <el-form-item label="匹配方式"
        ><el-select v-model="form.kind">
          <el-option value="regex" label="正则表达式" /><el-option value="command" label="命令正则" /><el-option
            value="path"
            label="路径片段" /> </el-select
      ></el-form-item>
      <el-form-item label="匹配内容" required><el-input v-model="form.pattern" /></el-form-item>
      <el-form-item label="风险等级"
        ><el-radio-group v-model="form.level"
          ><el-radio value="L2">L2</el-radio><el-radio value="L3">L3</el-radio></el-radio-group
        ></el-form-item
      >
      <el-form-item label="处理方式"
        ><el-radio-group v-model="form.action"
          ><el-radio value="require_approval">要求审批</el-radio
          ><el-radio value="deny">禁止执行</el-radio></el-radio-group
        ></el-form-item
      >
    </el-form>
    <template #footer
      ><el-button @click="open = false">取消</el-button
      ><el-button type="primary" :loading="busy" :disabled="!form.name.trim() || !form.pattern.trim()" @click="save"
        >保存规则</el-button
      ></template
    >
  </el-dialog>
</template>
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { jobApi, type JobDangerRule } from '@/manage/api/jobs';
import { useAction, tone } from './shared';

const props = defineProps<{ project: number; canEdit: boolean }>();
const { busy, run, confirm } = useAction();
const rows = ref<JobDangerRule[]>([]);
const open = ref(false);
const empty = () => ({ name: '', kind: 'regex', pattern: '', level: 'L2', action: 'require_approval' });
const form = ref(empty());
async function reload() {
  rows.value = (await jobApi.dangerRules(props.project)).list || [];
}
function load() {
  return run(reload);
}
function save() {
  return run(async () => {
    await jobApi.createDangerRule(props.project, { ...form.value });
    open.value = false;
    await reload();
  });
}
function remove(r: JobDangerRule) {
  return run(async () => {
    if (!r.id || r.builtin) return;
    await confirm(r.name, '删除风险规则', '删除');
    await jobApi.deleteDangerRule(props.project, r.id);
    await reload();
  });
}
onMounted(load);
</script>
