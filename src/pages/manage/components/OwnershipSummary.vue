<template>
  <section class="ownership-summary" aria-label="本页业务归属" :aria-busy="busy">
    <header>
      <div>
        <strong>业务归属</strong>
        <span role="status">{{ status }}</span>
      </div>
      <div>
        <el-button link type="primary" :disabled="busy" @click="emit('refresh')">
          {{ failed ? '重试' : '刷新归属' }}
        </el-button>
        <el-button link @click="emit('back')">返回主机列表</el-button>
      </div>
    </header>
    <div class="ownership-filters" role="group" aria-label="筛选本页主机">
      <button v-for="(label, key) in ownershipFilters" :key="key" type="button"
        :aria-pressed="filter === key" :disabled="busy || failed" @click="filter = key">
        <span>{{ label }}</span>
        <b>{{ busy || failed ? '—' : summary.groups[key].length }}</b>
        <small v-if="busy || failed">—</small>
        <small v-else><span v-for="detail in details[key]" :key="detail">{{ detail }}</span></small>
      </button>
    </div>
    <div v-if="!busy && (failed || summary.unreadable)" class="ownership-warning" role="alert">
      {{ failed ? '主机列表加载失败，请重试。' : '本页有 ' + summary.unreadable + ' 台主机暂时无法读取台账，未计入待确认。' }}
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ownershipFilters, type OwnershipFilter, type ownershipPage } from '../utils/ownership';

const props = defineProps<{
  summary: ReturnType<typeof ownershipPage>;
  busy: boolean;
  failed: boolean;
}>();
const emit = defineEmits<{ refresh: []; back: [] }>();
const filter = defineModel<OwnershipFilter>({ required: true });
const status = computed(() => {
  if (props.busy) return '正在读取归属…';
  if (props.failed) return '暂时无法统计';
  return '仅统计当前页，点击数字筛选主机';
});
const details = computed(() => {
  const s = props.summary;
  return {
    all: [`已关联 ${s.linked} 台`],
    pending: [`应用 ${s.missingApps}`, `主机负责人 ${s.missingHosts}`,
      ...(s.missingAppOwners ? [`应用负责人 ${s.missingAppOwners}`] : [])],
    sync: [`等待同步 ${s.groups.sync.length - s.stale}`, `已过期 ${s.stale}`],
    unavailable: [`归属受限 ${s.restricted}`, `暂不可用 ${s.unreadable}`],
  };
});
</script>

<style lang="less" scoped>
.ownership-summary {
  margin-bottom: 16px;
  header, header > div {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 14px;
  }
  header { justify-content: space-between; margin-bottom: 12px; }
  header strong { font-size: 17px; }
  header span, small { color: var(--el-text-color-regular); font-size: 13px; }
  .el-button + .el-button { margin-left: 0; }
}
.ownership-filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  button {
    padding: 14px 16px;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;
    background: var(--el-bg-color);
    color: var(--el-text-color-primary);
    text-align: left;
    display: block;
    align-content: start;
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  button:enabled:hover, button[aria-pressed=true] { border-color: var(--el-color-primary); }
  button[aria-pressed=true] { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
  button:disabled { cursor: default; }
  b { font-size: 23px; margin-left: 8px; font-variant-numeric: tabular-nums; }
  small { display: flex; gap: 1px 12px; flex-wrap: wrap; margin-top: 6px; line-height: 1.5; }
  small span { white-space: nowrap; }
}
.ownership-warning {
  margin-top: 12px;
  color: var(--el-color-warning-dark-2);
  font-size: 14px;
}
@media (max-width: 1100px) {
  .ownership-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 620px) {
  .ownership-filters {
    gap: 6px;
    button { padding: 10px; }
    b { font-size: 19px; }
    small { font-size: 12px; }
  }
  .ownership-summary header > div:first-child { display: grid; gap: 2px; }
}
@media (max-width: 370px) {
  .ownership-filters {
    button { padding: 8px; font-size: 13px; }
    b { display: block; margin: 3px 0 0; }
  }
}
</style>
