<template>
  <section data-testid="delivery-log" class="delivery">
    <header><strong>投递记录</strong>
      <el-button link type="primary" :loading="busy" :disabled="!project" @click="load()">刷新投递</el-button>
    </header>
    <p v-if="failed" role="status">投递记录加载失败</p>
    <p v-else-if="!busy && !rows.length">暂无投递记录</p>
    <article v-for="item in rows" :key="item.id" :data-delivery-id="item.id" :data-status="item.status">
      <div class="head">
        <span>{{ formatTime(item.updated_at) }}</span>
        <b :class="{ failure: ['failed', 'retry'].includes(item.status) }">{{ states[item.status] || item.status }}</b>
        <span>{{ item.channel_name || '未选中渠道' }} · {{ item.status_only ? '外部状态同步' : item.group_name }}</span>
      </div>
      <div class="body">
        <el-button v-if="!alert" type="primary" link @click="$emit('view', item.alert_id)">告警 #{{ item.alert_id }}</el-button>
        <span>{{ dutyVerbs[item.event] || item.event }} · 投递 #{{ item.id }} ·
          {{ item.attempts ? `尝试 ${item.attempts} 次` : '尚未发送' }}</span>
        <span v-if="item.reason">{{ reasons[item.reason] || item.reason }}</span>
        <span v-if="item.silence_id">维护 #{{ item.silence_id }}</span>
        <span v-if="item.status === 'retry' && item.next_at">预计重试 {{ formatTime(item.next_at) }}</span>
        <span v-else-if="item.status === 'pending' && item.reason === 'route_unavailable' && item.next_at">
          下次核对 {{ formatTime(item.next_at) }}
        </span>
      </div>
    </article>
    <el-button v-if="more" link type="primary" :disabled="busy" @click="load(true)">加载更早投递</el-button>
  </section>
</template>
<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue';
import { dutyApi, type Delivery } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { dutyVerbs } from '../utils/incident';

const props = defineProps<{ project: number; alert?: number; revision?: number }>();
defineEmits<{ (event: 'view', id: number): void }>();
const states: Record<string, string> = {
  pending: '待发送', retry: '待重试', sending: '发送中', failed: '发送失败',
  silenced: '静默', skipped: '已跳过', sent: '已送达渠道',
};
const reasons: Record<string, string> = {
  superseded: '已有更新状态，停止发送旧消息', route_unavailable: '暂时无法核对路由',
  channel_error: '渠道请求失败', rate_limited: '超出发送频率', external_only: '外部值班未匹配同步渠道',
  receipt_only: '仅记录状态，无需再次通知', maintenance: '维护期内', no_matching_channel: '没有匹配的渠道', route_changed: '状态或路由已变更',
};
const rows = ref<Delivery[]>([]);
const more = ref(false);
const busy = ref(false);
const failed = ref(false);
let generation = 0;
async function load(append = false) {
  generation += 1;
  if (!props.project) {
    busy.value = false;
    failed.value = false;
    return;
  }
  const current = generation;
  busy.value = true;
  failed.value = false;
  try {
    const data = await dutyApi.deliveries(props.project, {
      alert_id: props.alert, before: append ? rows.value[rows.value.length - 1]?.id : undefined,
    });
    if (generation !== current) return;
    rows.value = append ? [...rows.value, ...data.items] : data.items;
    more.value = data.items.length === 50;
  } catch {
    if (generation !== current) return;
    rows.value = [];
    more.value = false;
    failed.value = true;
  } finally {
    if (generation === current) busy.value = false;
  }
}
watch(() => [props.project, props.alert, props.revision], () => {
  rows.value = [];
  more.value = false;
  load();
}, { immediate: true });
onUnmounted(() => { generation += 1; });
</script>
<style scoped lang="less">
.delivery { font-size: 13px; padding-top: 10px; overflow-wrap: anywhere; }
article { border-top: 1px solid var(--el-border-color-lighter); padding: 10px 0; }
header, .head, .body { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
header { justify-content: space-between; margin-bottom: 8px; }
.head span:first-child, .body { color: var(--el-text-color-secondary); }
.body { margin-top: 4px; font-size: 12px; }
.failure { color: var(--el-color-danger); }
</style>
