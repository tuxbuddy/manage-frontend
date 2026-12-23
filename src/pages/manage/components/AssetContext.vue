<template>
  <section v-if="item?.state !== 'disabled'" class="asset-context" aria-label="业务归属" aria-live="polite">
    <header>
      <div class="asset-heading">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path d="M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5" stroke-linejoin="round" />
        </svg>
        <strong>{{ alertId ? '当前业务归属' : '业务归属' }}</strong>
        <span class="ark-source">Ark CMDB</span>
      </div>
      <el-button text type="primary" :loading="loading" @click="load">刷新</el-button>
    </header>
    <template v-if="item?.state === 'linked'">
      <div class="asset-path">
        <span>{{ item.project_name || '部门待确认' }}</span><span class="sep">/</span>
        <span>{{ item.environment || '尚未分配环境' }}</span>
        <span class="sep">/</span><b>{{ host || '主机 #' + agent }}</b>
        <el-tag size="small" :type="item.status === 'retired' ? 'info' : 'success'">{{ item.status === 'retired' ? '已退役' : '已关联' }}</el-tag>
      </div>
      <div class="asset-grid">
        <div><small>主机负责人</small>{{ item.host_owners?.join('、') || '待确认' }}</div>
        <div><small>环境负责人</small>{{ item.environment_owners?.join('、') || '待确认' }}</div>
        <div>
          <small>关联应用 / 负责人</small>
          <div v-for="app in item.applications" :key="app.name">{{ app.name }} · {{ app.owners?.join('、') || '待确认' }}</div>
          <span v-if="!item.applications?.length">待确认</span>
        </div>
      </div>
      <div class="asset-history">
        <small>近期配置变更</small>
        <div v-for="(event, i) in item.recent_changes" :key="i" class="asset-event">
          <span>{{ event.summary }}</span><time>{{ stamp(event.at) }}</time>
        </div>
        <span v-if="!item.recent_changes?.length">暂无可见变更</span>
      </div>
      <footer>
        <small>上次同步 {{ stamp(item.last_successful_sync_at) }}</small>
        <div>
          <el-button v-if="alertId" link type="primary" @click="openHost">主机详情</el-button>
          <el-button link type="primary" @click="diagnose">带入 AI 诊断 →</el-button>
        </div>
      </footer>
    </template>
    <p v-else-if="loading">正在读取业务归属…</p>
    <p v-else>{{ item ? stateText[item.state] : '台账暂不可用' }}<span v-if="item?.last_successful_sync_at"> · 上次同步 {{ stamp(item.last_successful_sync_at) }}</span></p>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { readAsset, stateText, type AssetContext } from '@/manage/api/assetContext';

const props = defineProps<{ project: number; agent: number; host?: string; resource?: string; alertId?: number }>();
const router = useRouter();
const loading = ref(false);
const item = ref<AssetContext | null>(null);
let request = 0;

function stamp(date?: string) {
  return date ? new Date(date).toLocaleString('zh-CN', { hour12: false }) : '—';
}

async function load() {
  request += 1;
  const generation = request;
  item.value = null;
  loading.value = true;
  try {
    const data = await readAsset(props.project, props.agent);
    if (generation !== request) return;
    if (String(props.agent) !== data.agent_id || (props.resource && props.resource !== data.resource_id)) {
      item.value = { agent_id: '', resource_id: '', cluster_id: '', state: 'restricted' };
    } else item.value = data;
  } catch {
    // Keep monitoring and alert controls usable on network failure.
  } finally {
    if (generation === request) loading.value = false;
  }
}
watch(() => [props.project, props.agent, props.resource], load, { immediate: true });
function openHost() {
  router.push({ path: `/manage/instances/${props.agent}`, query: { project_id: props.project } });
}
function diagnose() {
  if (item.value?.state !== 'linked') return;
  router.push({ path: '/manage/ai', query: { project_id: props.project, asset_agent: props.agent, asset_resource: item.value.resource_id, alert_id: props.alertId } });
}
</script>

<style scoped>
.asset-context { margin: 14px 0; background: var(--el-bg-color); border: 1px solid var(--el-border-color-light); border-radius: 8px; padding: 14px 20px; color: var(--el-text-color-primary); font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
header, footer, .asset-heading, .asset-path, .asset-event { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
header, footer, .asset-event { justify-content: space-between; }
.asset-heading svg { color: var(--el-color-primary); }
.ark-source, .asset-path { background: var(--el-fill-color-light); border-radius: 5px; }
.ark-source { font-size: 12px; padding: 1px 7px; }
.asset-path { padding: 10px 14px; margin-top: 10px; }
.asset-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 14px; margin: 16px 0; }
small, time, .ark-source, p, .sep { color: var(--el-text-color-secondary); font-size: 13px; }
small { display: block; margin-bottom: 4px; }
.asset-history { border-top: 1px solid var(--el-border-color-lighter); padding: 12px 0; }
.asset-event { font-size: 13px; padding: 2px 0; }
footer { border-top: 1px solid var(--el-border-color-lighter); padding-top: 12px; }
footer small { margin: 0; }
</style>
