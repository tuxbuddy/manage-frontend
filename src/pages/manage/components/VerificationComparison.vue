<template>
  <section v-if="available" class="sample-check" data-testid="sample-comparison" aria-label="核对同一窗口的样本">
    <div class="controls">
      <el-button size="small" plain type="primary" :loading="busy" data-testid="compare-samples" @click="compare">
        {{ result ? '重新核对' : '核对同窗样本' }}
      </el-button>
      <el-button v-if="busy || result" size="small" link data-testid="close-comparison" @click="reset">
        {{ busy ? '取消查询' : '收起' }}
      </el-button>
      <span v-if="!result && !busy && !error">只读查询，保留本轮判定</span>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="result">
      <p role="status">
        <strong :class="{ changed: result.changed }">{{ result.changed ? '同一窗口的统计值有变化' : '两次查询的统计值一致' }}</strong>
        <span> · 本地时间 <time :datetime="result.checked_at">{{ formatTime(result.checked_at) }}</time></span>
      </p>
      <article v-for="(m, index) in result.metrics" :key="m.selector + ':' + index">
        <code>{{ m.selector }}</code>
        <div v-for="side in sides" :key="side" class="sample-window" :data-window="side">
          <strong>{{ side === 'before' ? '处理前' : '处理后' }}</strong>
          <span class="window-time" :title="range(side, true)">{{ range(side) }}</span>
          <div class="readings">
            <div>
              <span>判定时</span>
              <div>{{ reading(index, side, 'saved') }}</div>
            </div>
            <div :class="{ changed: m[side].changed }">
              <span>本次核对</span>
              <div>{{ reading(index, side, 'current') }}</div>
            </div>
          </div>
          <div v-if="m[side].changed" class="differences">
            <div v-for="key in m[side].fields" :key="key">
              {{ labels[key] }} {{ value(m[side].saved, key) }} → {{ value(m[side].current, key) }}
            </div>
          </div>
        </div>
      </article>
      <p v-if="result.changed">补传、数据清理等都可能造成差异。采样时间无法说明写入时间。原判定保留，如需新结论，请重新发起复测。</p>
      <p v-else>只比较两个原窗口的统计值。本次核对不改变原判定。</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { verifyApi, type VerificationTask, type VerifySampleComparison, type VerifySummary } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { readAccessDenied } from '../utils/incident';
import { closed, matchesAttempt } from '../utils/verification-comparison';
import { quantileForRow, sampleText } from '../utils/verification-evidence';

const props = defineProps<{ task: VerificationTask }>();
const emit = defineEmits<{ (event: 'access-denied'): void }>();
const result = ref<VerifySampleComparison>();
const busy = ref(false);
const error = ref('');
let active: AbortController | undefined;
const sides = ['before', 'after'] as const;
type Side = typeof sides[number];
const labels: Record<keyof VerifySummary, string> = {
  count: '样本数', incomplete: '覆盖情况', first_unix: '首条', last_unix: '末条',
  avg: '均值', min: '最小值', max: '最大值', p50: 'P50', p95: 'P95', p99: 'P99',
};
const available = computed(() => {
  const t = props.task;
  const ev = t.evidence;
  return t.id > 0 && t.project_id > 0 && t.attempt_id > 0 && !!t.evidence_id && t.evidence_id === ev?.evidence_id
    && ev.verdict === t.status && ['succeeded', 'failed', 'inconclusive'].includes(t.status)
    && !!ev.metrics?.length && closed(ev.baseline_window) && closed(ev.verify_window);
});

function range(side: Side, exact = false) {
  const w = side === 'before' ? result.value?.baseline_window : result.value?.verify_window;
  if (!w) return '';
  if (exact) return `[${w.from}, ${w.to})`;
  return `${formatTime(w.from)} 至 ${formatTime(w.to)}（不含终点）`;
}

function reading(index: number, side: Side, version: 'saved' | 'current') {
  const metric = props.task.evidence?.metrics[index];
  const pair = result.value?.metrics[index]?.[side];
  if (!metric || !pair) return '';
  if (pair[version].count === 0) return '0 条 · 无样本';
  return sampleText(
    { ...metric, before: pair.saved, after: pair.current },
    version === 'saved' ? 'before' : 'after', false, quantileForRow(props.task, metric),
  );
}

function value(summary: VerifySummary, key: keyof VerifySummary) {
  if (key === 'incomplete') return summary.incomplete ? '覆盖不足' : '已覆盖';
  if (key === 'first_unix' || key === 'last_unix') return formatTime(summary[key]);
  return String(summary[key]);
}

function reset() {
  active?.abort();
  active = undefined;
  busy.value = false;
  result.value = undefined;
  error.value = '';
}
watch(() => [props.task, props.task.project_id, props.task.id, props.task.attempt_id, props.task.evidence_id,
  props.task.evidence, props.task.archived, available.value], reset, { flush: 'sync' });
onBeforeUnmount(reset);

async function compare() {
  const t = props.task;
  if (!available.value || busy.value || !t.evidence_id) return;
  reset();
  const controller = new AbortController();
  active = controller;
  busy.value = true;
  try {
    const data = await verifyApi.compareSamples(t.project_id, t.id, t.attempt_id, t.evidence_id, controller.signal);
    if (active !== controller) return;
    if (!matchesAttempt(t, data?.comparison)) {
      error.value = '返回的数据与本轮证据不符，请刷新复测记录。';
      return;
    }
    result.value = data.comparison;
  } catch (cause) {
    if (active !== controller) return;
    if (readAccessDenied(cause)) {
      error.value = '已无权查看本轮样本。';
      emit('access-denied');
    } else {
      error.value = '这次未能核对样本。请刷新原记录，或稍后重试。';
    }
  } finally {
    if (active === controller) {
      active = undefined;
      busy.value = false;
    }
  }
}
</script>

<style scoped lang="less">
.sample-check {
  container-type: inline-size;
  margin: 10px 0;
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

article {
  padding: 10px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  margin-top: 6px;
}

code {
  color: var(--el-text-color-primary);
  white-space: normal;
}

.sample-window {
  padding-top: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
  margin-top: 6px;
}

.window-time {
  display: block;
}

.readings {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  padding: 6px 0;
}

.readings span {
  font-weight: 600;
}

.changed, .differences {
  color: var(--el-color-warning-dark-2);
}

p {
  margin: 6px 0;
}

@container (max-width: 370px) {
  .readings {
    grid-template-columns: 1fr;
  }
}
</style>
