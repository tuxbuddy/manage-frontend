<!-- eslint-disable vue/multi-word-component-names -->
<template>
  <workflow-scope v-slot="{ project, canEdit }" title="处置编排">
    <job-workbench :key="project" :project="project" :can-edit="canEdit" />
  </workflow-scope>
</template>
<script setup lang="ts">
import WorkflowScope from './workflows/WorkflowScope.vue';
import JobWorkbench from './workflows/JobWorkbench.vue';
</script>
