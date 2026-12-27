<template>
  <section v-loading="busy" class="evidence" data-testid="investigation" aria-label="关联证据">
    <div v-if="failed" class="tools">
      <span>关联证据加载失败，结论待核对。</span>
      <el-button link type="primary" @click="refresh()">重试</el-button>
    </div>
    <template v-else-if="data">
      <h3>{{ data.judgment }}</h3>
      <div class="facts"><span>影响范围</span><b>{{ data.impact }}</b><span>下一步</span><b>{{ data.next_step }}</b></div>
      <div class="tools">
        <strong>{{ formatTime(data.from + slot * 60, 'm') }} · 每分钟峰值</strong>
        <div>
          <el-radio-group v-model="period" size="small">
            <el-radio-button value="trigger">触发前后</el-radio-button>
            <el-radio-button value="recent">最近 30 分钟</el-radio-button>
          </el-radio-group>
          <el-button link type="primary" @click="refresh()">刷新</el-button>
        </div>
      </div>
      <div v-for="row in plots" :key="row.metric" class="signal" :data-metric="row.metric">
        <div :title="row.metric" class="name">
          <b>{{ row.name }}</b>
          <small>{{ row.label === 'cpu_id' ? '主机整体' : row.target || '节点范围' }}</small>
        </div>
        <div class="plot" @pointermove="focusAt" @pointerdown="focusAt">
          <svg role="img" :aria-label="row.metric + '，' + row.dots.length + ' 分钟有数据'"
            viewBox="0 0 600 46" preserveAspectRatio="none">
            <line v-for="x in [0, 150, 300, 450, 600]" :key="x" :x1="x" :x2="x" y2="46" class="grid"/>
            <path v-if="row.path" :d="row.path" stroke="currentColor" stroke-width="1.8"
              vector-effect="non-scaling-stroke" fill="none"/>
            <circle v-for="dot in row.dots" :key="dot.slot" :cx="dot.x" :cy="dot.y" fill="currentColor"
              :r="dot.slot === slot ? 3.8 : 1.9"/>
            <line v-if="trigger >= 0 && trigger < 30" :x1="trigger * 20 + 10" :x2="trigger * 20 + 10"
              y2="46" class="mark"/>
            <line :x1="slot * 20 + 10" :x2="slot * 20 + 10" y2="46" class="cursor"/>
          </svg>
          <small v-if="row.status !== 'ok'">{{ gaps[row.status] || '当前不可用' }}</small>
        </div>
        <div class="number">
          <b>{{ valueAt(row) }}</b>
          <small v-if="row.points[slot]">{{ row.points[slot]?.count }} 样本</small>
        </div>
      </div>
      <div class="time-axis">
        <span>{{ clock(data.from) }}</span>
        <input v-model.number="slot" aria-label="同步查看各分钟峰值" type="range" min="0" max="29" step="1">
        <span>{{ clock(data.to) }}</span>
      </div>
      <div v-if="comparisons.length" class="companions" data-testid="comparison-signals">
        <div class="readings">
          <b>同对象 · {{ clock(data.from + slot * 60) }}</b>
          <span v-for="row in comparisons" :key="row.metric" :data-comparison="row.metric">
            {{ row.name }}
            <strong :class="{ missing: !row.points[slot] }">{{ valueAt(row) }}</strong>
          </span>
        </div>
        <small v-if="hasOomCounter">累计值须对照事件前后的变化和旧容器日志，单点无法判定退出原因。</small>
        <small v-else-if="hasGap">所选分钟有缺测，不能据此确认业务恢复。</small>
        <small v-else>按同一分钟的峰值对照。先核实负载可比，再分别复测。</small>
      </div>
      <p v-if="data.edge_unavailable" role="status">离线补传记录暂时无法读取</p>
      <details v-else-if="data.edge_plans?.length" data-testid="edge-receipts" class="receipts">
        <summary>节点离线补传 · 窗口内最近 {{ data.edge_plans.length }} 条</summary>
        <div v-for="(item, i) in data.edge_plans" :key="i">
          <b>{{ item.plan }}</b>
          <span>{{ item.kind === 'diag_snapshot' ? '诊断快照' : '指标采集' }} · {{ item.ok ? '执行成功' : '执行失败' }}</span>
          <span v-if="item.truncated">输出已截断</span>
          <div>采集 {{ formatTime(item.observed_at) }} · 收到 {{ formatTime(item.received_at) }}</div>
        </div>
        <small>离线记录来自节点，不能填补容器曲线的缺测。</small>
      </details>
      <details>
        <summary>峰值与采样时间 · 空白表示缺测，虚线表示触发时间</summary>
        <div v-for="row in [...plots, ...comparisons]" :key="row.metric" class="samples">
          <code>{{ row.metric }} {{ row.label ? row.label + '=' + row.target : '节点' }}</code>
          <span>{{ formatTime(row.points[slot]?.unix) }} {{ valueAt(row) }}</span>
        </div>
      </details>
    </template>
  </section>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import type { AlertInstance } from '@/manage/api/alerts';
import { dutyApi, type Investigation, type Plot, type TimeWindow } from '@/manage/api/incident';
import { formatTime } from '@/manage/format';
import { drawPlot } from '../utils/incident';

const props = defineProps<{ alert: AlertInstance; revision: number }>();
const period = ref<TimeWindow>(['resolved', 'closed'].includes(props.alert.state) ? 'trigger' : 'recent');
const data = ref<Investigation>();
const failed = ref(false);
const busy = ref(false);
const slot = ref(29);
const reload = ref(0);
const plots = computed(() => data.value?.series.map(drawPlot) || []);
const comparisons = computed(() => {
  const a = props.alert;
  if (!a.target_label || !a.target_value) return [];
  return (data.value?.comparisons || []).filter(p => p.status === 'ok' && p.points.length === 30
    && p.label === a.target_label && p.target === a.target_value);
});
const hasOomCounter = computed(() => comparisons.value.some(p => p.metric === 'container_mem_oom_kill_total'));
const hasGap = computed(() => comparisons.value.some(p => !p.points[slot.value]));
const trigger = computed(() => data.value ? Math.floor((data.value.fired - data.value.from) / 60) : -1);
const gaps: Record<string, string> = {
  unbound: '原资源不可用', ambiguous: '目标身份不完整', error: '查询失败',
  no_data: '此时间段无样本', limit: '样本量超过查询上限',
};
function clock(t: number) { return formatTime(t, 'm').slice(-5); }
function valueAt(p: Plot) {
  const point = p.points[slot.value];
  return point ? `${Number(point.value.toPrecision(5))}${p.unit}` : '缺测';
}
function refresh() { reload.value += 1; }
function focusAt(event: PointerEvent) {
  const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (width) slot.value = Math.max(0, Math.min(29, Math.floor(30 * (event.clientX - left) / width)));
}
watch(() => [props.alert.project_id, props.alert.id, props.alert.state, props.alert.evaluation_status,
  props.alert.last_sample_unix, props.revision, reload.value, period.value], async (_, __, cleanup) => {
  let live = true;
  cleanup(() => { live = false; });
  busy.value = !data.value || data.value.window !== period.value;
  try {
    const result = await dutyApi.investigate(props.alert.id, period.value);
    if (!live) return;
    failed.value = false;
    const changed = result.window !== data.value?.window;
    data.value = result;
    if (changed) {
      const points = plots.value[0]?.dots || [];
      slot.value = period.value === 'trigger' && trigger.value >= 0 && trigger.value < 30
        ? trigger.value : points[points.length - 1]?.slot ?? 29;
    }
  } catch {
    if (live) { failed.value = true; data.value = undefined; }
  } finally {
    if (live) busy.value = false;
  }
}, { immediate: true });
</script>

<style lang="less" scoped>
.evidence {
  min-height: 52px;
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  margin-bottom: 14px;
  font-size: 13px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
h3 { margin: 0 0 12px; font-size: 17px; line-height: 1.45; }
.facts { display: grid; grid-template-columns: 60px 1fr; gap: 6px; line-height: 1.5; }
.facts span, small, details { color: var(--el-text-color-secondary); }
.facts b { font-weight: 400; }
.tools, .tools > div, .samples, .time-axis { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.tools { border-top: 1px solid var(--el-border-color-lighter); margin: 12px 0 8px; padding-top: 10px; }
.signal { display: grid; align-items: center; grid-template-columns: minmax(95px, 19%) minmax(0, 1fr) 90px; gap: 10px; }
.signal + .signal { margin-top: 5px; }
.signal small { display: block; font-size: 11px; }
.name small { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.number { text-align: right; }
.plot { position: relative; height: 46px; cursor: crosshair; color: var(--el-color-primary); background: var(--el-fill-color-light); }
.plot svg { width: 100%; height: 100%; }
.signal:nth-child(5) .plot { color: var(--el-color-success); }
.signal:nth-child(6) .plot { color: #9271ce; }
.grid { stroke: var(--el-border-color-lighter); }
.cursor { stroke: var(--el-text-color-regular); }
.mark { stroke: var(--el-color-warning); stroke-width: 2; stroke-dasharray: 4 4; }
.plot small { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.time-axis { margin: 3px 0 6px; font-size: 11px; color: var(--el-text-color-secondary); }
.time-axis input { flex: 1; min-width: 70px; height: 14px; accent-color: var(--el-color-primary); }
summary { cursor: pointer; font-size: 12px; }
.samples { margin-top: 8px; }
.companions {
  margin: 10px 0;
  padding: 8px 12px;
  background: var(--el-fill-color-light);
  font-size: 12px;
  border-radius: 6px;
}
.companions small { color: var(--el-text-color-regular); font-size: 12px; }
.readings { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; margin-bottom: 3px; }
.readings strong { margin-left: 4px; color: var(--el-color-primary); }
.readings .missing { color: var(--el-text-color-regular); }
.receipts { margin: 8px 0; font-size: 12px; overflow-wrap: anywhere; }
.receipts > div { padding: 6px 0; }
.receipts b, .receipts span { margin-right: 6px; }
@media (max-width: 560px) {
  .evidence { padding: 10px; }
  .signal { grid-template-columns: 1fr auto; gap: 4px; }
  .plot { order: 3; grid-column: 1 / -1; }
  .name small { max-width: 42vw; }
}
</style>
