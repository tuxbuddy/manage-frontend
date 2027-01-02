<template>
  <div class="wf-bar">
    <b>执行步骤</b><span class="wf-spacer" /><el-button :disabled="steps.length >= 32" @click="steps.push(newStep())"
      >添加步骤</el-button
    >
  </div>
  <div v-for="(s, index) in steps" :key="s.key" class="wf-panel">
    <div class="wf-bar">
      <b>步骤 {{ index + 1 }}</b>
      <span class="wf-spacer" />
      <el-button link :disabled="!index" @click="move(index, -1)">上移</el-button>
      <el-button link :disabled="index === steps.length - 1" @click="move(index, 1)">下移</el-button>
      <el-button type="danger" link :disabled="steps.length === 1" @click="steps.splice(index, 1)">移除</el-button>
    </div>
    <div class="wf-grid">
      <el-form-item label="步骤名称"><el-input v-model="s.name" maxlength="128" /></el-form-item>
      <el-form-item label="步骤类型"
        ><el-select v-model="s.step_type">
          <el-option value="script" label="执行脚本" /><el-option value="check" label="检查脚本" /><el-option
            value="file"
            label="分发文件" /> </el-select
      ></el-form-item>
      <el-form-item label="超时（0 继承默认值）"
        ><el-input-number v-model="s.timeout_sec" :min="0" :max="7200" :precision="0"
      /></el-form-item>
    </div>
    <template v-if="s.step_type === 'file'">
      <div class="wf-grid">
        <el-form-item label="项目物料编号" required
          ><el-input-number v-model="s.artifact_id" :min="1" :precision="0"
        /></el-form-item>
        <el-form-item label="目标文件绝对路径" required><el-input v-model="s.target_path" /></el-form-item>
      </div>
      <p class="wf-muted">仅可使用本项目具有 SHA-256 校验值的受管物料。目标路径必须在节点允许的目录内。</p>
    </template>
    <template v-else>
      <div class="wf-grid">
        <el-form-item label="脚本" required>
          <el-select
            v-model="s.script_id"
            filterable
            placeholder="选择脚本"
            @change="s.script_version = versionOf(s.script_id)">
            <el-option v-for="v in scripts" :key="v.id" :value="v.id" :label="v.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="固定版本" required
          ><el-input-number v-model="s.script_version" :min="1" :max="versionOf(s.script_id)" :precision="0"
        /></el-form-item>
      </div>
      <el-form-item label="步骤参数（JSON 对象）"
        ><el-input v-model="s.params" type="textarea" :rows="2" class="wf-code-input"
      /></el-form-item>
    </template>
    <el-checkbox v-model="s.continue_on_error">步骤失败后继续</el-checkbox>
  </div>
</template>
<script setup lang="ts">
import { type JobScript } from '@/manage/api/jobs';
import { newStep, type StepDraft } from './jobSteps';

const props = defineProps<{ scripts: JobScript[] }>();
const steps = defineModel<StepDraft[]>({ required: true });
function versionOf(id: number) {
  return props.scripts.find((x) => x.id === id)?.current_version || 1;
}
function move(i: number, delta: number) {
  const next = [...steps.value];
  const [step] = next.splice(i, 1);
  next.splice(i + delta, 0, step);
  steps.value = next;
}
</script>
