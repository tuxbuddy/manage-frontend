<template>
  <section v-loading="loading" class="page-container workflow">
    <header class="wf-bar">
      <h2>{{ title }}</h2>
      <span class="wf-muted">{{ projectName }}</span>
      <el-tag v-if="projectId && !canEdit" size="small" type="info">只读</el-tag>
    </header>
    <slot v-if="!loading && projectId && !error" :key="projectId" :project="projectId" :can-edit="canEdit" />
    <el-empty v-else-if="!loading" :description="error || '当前没有可访问的项目'">
      <el-button @click="load">重新加载</el-button>
    </el-empty>
  </section>
</template>
<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { useProjectScope } from '@/manage/projectScope';
import { manageSession } from '@/manage/api';

defineProps<{ title: string }>();
const { projectId, projectName, projects, bindScope } = useProjectScope();
const loading = ref(true);
const error = ref('');
const canEdit = computed(() =>
  Boolean(
    manageSession.user()?.is_super_admin ||
    ['admin', 'global'].includes(projects.value.find((p) => p.id === projectId.value)?.my_role || ''),
  ),
);
async function load() {
  loading.value = true;
  error.value = '';
  try {
    await bindScope();
  } catch {
    error.value = '项目加载失败，请重试';
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>
<style lang="less">
@import '@/manage/style/page';
.workflow {
  color: var(--el-text-color-primary);
  h2,
  h3 {
    margin: 0;
    font-weight: 600;
  }
  h2 {
    font-size: 20px;
  }
  h3 {
    font-size: 15px;
  }
  .el-table {
    margin-top: 12px;
  }
  .el-pagination {
    margin-top: 16px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .el-button + .el-button {
    margin-left: 6px;
  }
  .el-tabs__nav-wrap {
    overflow: auto;
  }
}
.wf-muted {
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.wf-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 0 0 16px;
}
.wf-bar > .el-button + .el-button {
  margin-left: 0;
}
.wf-bar > .el-input,
.wf-bar > .el-select {
  width: min(230px, 100%);
}
.wf-spacer {
  flex: 1;
}
.wf-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 0 14px;
}
.wf-grid .el-input-number {
  width: 100%;
}
.wf-panel {
  padding: 16px;
  margin: 0 0 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-fill-color-extra-light);
  overflow-wrap: anywhere;
}
.wf-panel strong {
  display: block;
  margin-top: 5px;
  font-size: 20px;
}
.wf-code {
  max-height: 340px;
  overflow: auto;
  padding: 14px;
  background: var(--el-fill-color-light);
  border-radius: 5px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 13px/1.65 var(--el-font-family);
}
.wf-code-input textarea {
  font-family: ui-monospace, monospace;
}
.wf-status {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.wf-table {
  margin-bottom: 16px;
}
.wf-wrap {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@media (max-width: 700px) {
  .page-container.workflow {
    padding: 14px;
  }
  .workflow .el-table .cell {
    padding: 0 6px;
  }
  .wf-spacer {
    display: none;
  }
}
</style>
