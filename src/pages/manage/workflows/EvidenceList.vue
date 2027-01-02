<template>
  <div class="wf-bar">
    <el-input v-model="resource" clearable placeholder="资源编号" @clear="load" @keyup.enter="load" />
    <el-input v-model="kind" clearable placeholder="证据类型" @clear="load" @keyup.enter="load" />
    <el-input v-model="source" clearable placeholder="来源" @clear="load" @keyup.enter="load" />
    <el-button :loading="busy" @click="load">筛选</el-button>
    <span class="wf-muted">显示 {{ rows.length }} / {{ total }} 条</span>
  </div>
  <div class="wf-bar">
    <el-input v-model="id" clearable placeholder="按证据编号查询历史记录" @keyup.enter="search" />
    <el-button :disabled="!id.trim()" @click="search">查看证据</el-button>
  </div>
  <el-table v-loading="busy" :data="rows" row-key="evidence_id">
    <el-table-column label="证据类型 / 来源" min-width="170"
      ><template #default="{ row }"
        >{{ row.kind }}
        <div class="wf-muted">{{ row.source }}</div></template
      ></el-table-column
    >
    <el-table-column prop="resource_id" label="资源编号" min-width="165" show-overflow-tooltip />
    <el-table-column label="质量" width="106"
      ><template #default="{ row }"
        ><el-tag :type="row.quality === 'valid' ? 'success' : 'warning'">{{
          row.quality === 'valid' ? '有效' : row.quality
        }}</el-tag></template
      ></el-table-column
    >
    <el-table-column prop="verdict" label="结论" min-width="105" />
    <el-table-column label="观测时间" min-width="170"
      ><template #default="{ row }">{{ formatTime(row.observed_at) }}</template></el-table-column
    >
    <el-table-column label="操作" width="84" fixed="right"
      ><template #default="{ row }"
        ><el-button link type="primary" @click="emit('view', row.evidence_id)">详情</el-button></template
      ></el-table-column
    >
  </el-table>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { evidenceApi } from '@/manage/api/patch';
import { useAction, formatTime } from './shared';

const props = defineProps<{ project: number }>();
const emit = defineEmits<{ view: [id: string] }>();
const { run, busy } = useAction();
const rows = ref<Record<string, unknown>[]>([]);
const total = ref(0);
const id = ref('');
const resource = ref('');
const kind = ref('');
const source = ref('');
function search() {
  if (id.value.trim()) emit('view', id.value.trim());
}
function load() {
  return run(async () => {
    const data = await evidenceApi.list(props.project, {
      resource_id: resource.value.trim(),
      source: source.value.trim(),
      kind: kind.value.trim(),
      limit: 100,
    });
    rows.value = data.list || [];
    total.value = data.total;
  });
}
onMounted(load);
</script>
