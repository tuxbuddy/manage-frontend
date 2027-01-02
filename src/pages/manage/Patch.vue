<!-- eslint-disable vue/multi-word-component-names -->
<template>
  <workflow-scope v-slot="{ project, canEdit }" title="补丁修复">
    <patch-workbench
      :key="
        [
          project,
          route.query.alert_id,
          route.query.diagnosis_task_id,
          route.query.plan_id,
          route.query.evidence_id,
        ].join('-')
      "
      :project="project"
      :can-edit="canEdit" />
  </workflow-scope>
</template>
<script setup lang="ts">
import { useRoute } from 'vue-router';
import WorkflowScope from './workflows/WorkflowScope.vue';
import PatchWorkbench from './workflows/PatchWorkbench.vue';

const route = useRoute();
</script>
