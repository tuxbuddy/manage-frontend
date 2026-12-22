<template>
  <p v-if="busy" role="status">正在读取归属…</p>
  <ul v-else-if="entries.length" class="ownership-mobile" aria-label="主机业务归属">
    <li v-for="{ row, item, info } in entries" :key="row.id">
      <header>
        <el-link type="primary" underline="never" @click="emit('host', row)">{{ row.ip || row.hostname }}</el-link>
        <el-button v-if="item" link type="primary" @click="emit('asset', row)">
          {{ stateText[item.state] || '台账未启用' }}
        </el-button>
        <span v-else>台账暂不可用</span>
      </header>
      <dl>
        <dt>环境</dt><dd>{{ row.cluster_name }}</dd>
        <template v-if="item?.state === 'linked'">
          <dt>应用</dt><dd>{{ info.applications }}</dd>
          <dt>主机负责人</dt><dd>{{ info.owners }}</dd>
          <dt v-if="item.applications?.length">应用负责人</dt><dd v-if="item.applications?.length">{{ info.appOwners }}</dd>
          <dt>上次同步</dt><dd>{{ info.synced }}</dd>
        </template>
      </dl>
    </li>
  </ul>
  <p v-else role="status">{{ empty }}</p>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Agent } from '@/manage/api';
import { stateText, type AssetContext } from '@/manage/api/assetContext';
import { ownershipInfo } from '../utils/ownership';

const props = defineProps<{
  rows: (Agent & { cluster_name: string })[];
  assets: Record<string, AssetContext>;
  busy: boolean;
  empty?: string;
}>();
const emit = defineEmits<{ host: [row: Agent]; asset: [row: Agent] }>();
const entries = computed(() => props.rows.map(row => {
  const item = props.assets[row.id];
  return { row, item, info: ownershipInfo(item) };
}));
</script>

<style scoped lang="less">
.ownership-mobile {
  list-style: none;
  padding: 0;
  margin: 0;
  li { padding: 12px 0; border-top: 1px solid var(--el-border-color-light); }
  header { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
  header span, dt { color: var(--el-text-color-regular); }
  dl {
    display: grid;
    grid-template-columns: 5em 1fr;
    gap: 5px 10px;
    font-size: 13px;
    line-height: 1.55;
    margin: 8px 0 0;
  }
  dd { margin: 0; color: var(--el-text-color-primary); }
  dd, .el-link { overflow-wrap: anywhere; }
}
</style>
