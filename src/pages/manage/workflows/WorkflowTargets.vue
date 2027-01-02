<template>
  <el-form-item label="目标主机" required>
    <el-select
      v-model="selected"
      multiple
      clearable
      filterable
      collapse-tags
      collapse-tags-tooltip
      :max-collapse-tags="3"
      placeholder="按主机名、IP 或编号选择"
      :loading="busy"
      @visible-change="refreshIfNeeded">
      <el-option
        v-for="host in hosts"
        :key="host.agent_id"
        :label="label(host)"
        :value="host.agent_id"
        :disabled="!host.resource_id || host.status !== 'allowed'" />
    </el-select>
    <div class="wf-status">
      <span class="wf-muted"
        >已选 {{ selected.length }} 台 · 在线 {{ hosts.filter((h) => h.online).length }} / {{ hosts.length }}</span
      >
      <el-button link type="primary" @click="refresh">刷新</el-button>
      <el-button v-if="eligible.length" link @click="selected = eligible">选择全部在线主机</el-button>
    </div>
  </el-form-item>
</template>
<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { jobApi, type JobHost } from '@/manage/api/jobs';
import { useAction } from './shared';

const props = defineProps<{ project: number }>();
const selected = defineModel<number[]>({ required: true });
const hosts = ref<JobHost[]>([]);
const { busy, run } = useAction();
const eligible = computed(() =>
  hosts.value.filter((h) => h.online && h.status === 'allowed' && h.resource_id).map((h) => h.agent_id),
);
function label(h: JobHost) {
  return `#${h.agent_id}  ${h.hostname || h.resource_id}  ${h.ip}  ${h.online ? '' : '离线'}`;
}
function refresh() {
  return run(async () => {
    hosts.value = (await jobApi.previewTargets(props.project, {})).preview.targets || [];
  });
}
function refreshIfNeeded(open: boolean) {
  if (open && !hosts.value.length) refresh();
}
onMounted(refresh);
</script>
