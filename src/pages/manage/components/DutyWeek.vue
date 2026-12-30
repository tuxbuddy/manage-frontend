<template>
  <section class="duty-week" aria-label="值班周报" :aria-busy="loading || locked" data-testid="duty-week">
    <header class="toolbar">
      <label>起始日（UTC）
        <input type="date" data-testid="week-start" :value="start" :max="today" min="1970-01-01" :disabled="locked"
          @change="selectWeek(($event.target as HTMLInputElement).value)">
      </label>
      <div class="group">
        <button type="button" data-testid="week-earlier" :disabled="locked || !validStart(dateStep(start, -7), today)"
          @click="selectWeek(dateStep(start, -7))">前一周</button>
        <button type="button" :disabled="locked" @click="selectWeek(defaultWeek())">本周</button>
        <button type="button" :disabled="locked || !validStart(dateStep(start, 7), today)"
          @click="selectWeek(dateStep(start, 7))">后一周</button>
      </div>
      <button type="button" data-testid="week-refresh" :disabled="locked || loading" @click="load()">刷新周报</button>
      <button v-if="report" type="button" :disabled="loading || locked" data-testid="week-export"
        title="仅下载当前汇总及统计时间，不含项目编号、告警明细或人员信息" @click="download">下载汇总 JSON</button>
    </header>
    <p v-if="hintDownload" role="alert" class="attention">{{ hintDownload }}</p>
    <p v-if="message" role="status" class="success">{{ message }}</p>
    <p v-if="failure" role="alert" class="attention">{{ failure }}</p>
    <p v-else-if="loading" role="status">正在读取本周记录…</p>
    <template v-else-if="report && summary">
      <div class="context">
        <strong>{{ start }} 至 {{ dateStep(start, 6) }} · UTC</strong>
        <span>统计至 {{ readable(report.calculated_at).slice(0, 19) }} UTC</span>
        <span v-if="!report.can_review">只读 · 请由管理员使用个人账号记录抽查</span>
      </div>
      <p v-if="report.may_be_incomplete" class="limited" role="status" data-testid="week-coverage">
        历史记录可能不完整。部分告警可能已超过保留期，以下仅统计现存记录，不能用来判断当周没有故障。
      </p>
      <div class="stats" data-testid="week-summary">
        <article>
          <h3>首条证据 · 中位时间</h3>
          <strong>{{ elapsed(summary.evidence.median_seconds) }}</strong>
          <p>P90 {{ elapsed(summary.evidence.p90_seconds) }}</p>
          <p>有效 {{ summary.evidence.valid }} · 未记录 {{ summary.evidence.missing }}</p>
        </article>
        <article :class="{ flagged: summary.wrong_recovery.count }">
          <h3>错误恢复 / 有结论的抽查</h3>
          <strong v-if="summary.wrong_recovery.denominator">{{ summary.wrong_recovery.count }} / {{ summary.wrong_recovery.denominator }}</strong>
          <strong v-else>暂无样本</strong>
          <p>已报恢复 {{ summary.resolved }} · 已抽查 {{ summary.reviewed }}</p>
          <p>证据不足 {{ summary.recovery.unclear }} · 未抽查 {{ summary.recovery.not_checked }}</p>
        </article>
        <article>
          <h3>复测有明确结论</h3>
          <strong>{{ percent(summary.conclusive.fraction) }}</strong>
          <p v-if="summary.conclusive.denominator">{{ summary.conclusive.count }} / {{ summary.conclusive.denominator }} 次复测</p>
          <p v-else>尚无关联复测</p>
          <p>未复测 {{ summary.without_attempt }} · 缺测 {{ summary.observation.no_data }}</p>
        </article>
        <article>
          <h3>可独立接手</h3>
          <strong>{{ percent(summary.independent.fraction) }}</strong>
          <p v-if="summary.independent.denominator">{{ summary.independent.count }} / {{ summary.independent.denominator }} 次已抽查交班</p>
          <p v-else>尚无已抽查交班</p>
          <p>需补充 {{ summary.handoffs.needs_help }} · 未抽查 {{ summary.handoffs.not_checked }}</p>
        </article>
      </div>
      <details class="scope">
        <summary>统计口径与明细</summary>
        <p>可下载当前汇总留档，文件含统计时间和数据完整性提示，不含项目编号、明细或人员信息。</p>
        <p>按首次触发与交班时间分别纳入 7 天窗口。跨周的后续复测和抽查仍归入原周，按最新状态更新。请在相同跟进时长下比较。</p>
        <p>当前{{ report.retention_days ? '按创建时间保留终态告警 ' + report.retention_days + ' 天' : '未启用终态告警定期清理' }}。
          仍在处理的故障继续保留。清理告警时会一并清理相关抽查，延长保留期无法找回已清理数据。</p>
        <p>首条证据从告警触发计到人工首次确认对象和证据。页面打开、AI 回复或诊断完成均不算人工确认。
          P90 取升序第 ⌈0.9 × 有效数⌉ 项，缺失计时不参与计算。</p>
        <p>恢复有依据 {{ summary.recovery.supported }} · 人工关闭 {{ summary.recovery.manual }} · 尚未恢复 {{ summary.recovery.active }}。
          仅有明确判断的抽查计入错误恢复分母。交班按实际交接记录抽查，认领或改派不单独计数。</p>
        <p>请核对同一对象的新鲜正常样本或明确的上游恢复事件。接班人能复述对象、已做操作、证据和下一步，并且无需口头补充，即可记为独立接手。</p>
        <p>有观测 {{ summary.observation.observed }} · 缺测 {{ summary.observation.no_data }} · 查询异常 {{ summary.observation.query_error }}
          · 未评估 {{ summary.observation.not_evaluated }}。缺测含断报、过期和样本不足。</p>
        <p>{{ attemptText(summary.attempts) }}。按关联的每次复测计数，包括重试。异常含无法核对的历史记录。</p>
      </details>
      <nav class="group" aria-label="选择抽查记录">
        <button v-for="option in (['signal', 'handoff'] as const)" :key="option" type="button" :data-testid="'week-' + option"
          :aria-pressed="option === kind" :disabled="locked" @click="switchKind(option)">
          {{ option === 'signal' ? '告警' : '交班' }} {{ option === 'signal' ? summary.signals : handoffs }}
        </button>
      </nav>
      <p v-if="!report.items.length" class="empty">
        <template v-if="before">本页已无记录，请返回上一页。</template>
        <template v-else-if="report.may_be_incomplete">此期间没有留存的同类记录。</template>
        <template v-else>本周暂无此类记录。</template>
      </p>
      <ul v-else class="items">
        <li v-for="row in report.items" :key="row.kind + row.id">
          <div class="record">
            <div class="subject">
              <button v-if="row.kind === 'signal'" type="button" class="link" data-testid="week-alert"
                @click="$emit('view', row.id)">告警 #{{ row.id }}</button>
              <strong v-else>交班 #{{ row.id }}</strong>
              <button v-if="row.incident_id" type="button" class="link" data-testid="week-incident"
                @click="$emit('open', row.incident_id)">故障 #{{ row.incident_id }}</button>
              <time :datetime="row.occurred_at">{{ readable(row.occurred_at) }} UTC</time>
            </div>
            <div class="status">
              <strong :class="{ attention: row.outcome === 'incorrect' }">{{ labels[row.outcome] }}</strong>
              <span v-if="row.observation">{{ observations[row.observation] }}</span>
              <span v-if="row.version">版本 {{ row.version }}</span>
              <template v-if="row.kind === 'signal'">
                <p>{{ row.first_evidence_utc ? '首条证据 ' + readable(row.first_evidence_utc) + ' UTC' : '未记录首条证据' }}</p>
                <p>{{ row.attempts ? attemptText(row.attempts) : '未复测' }}</p>
              </template>
            </div>
            <button v-if="report.can_review && editing?.id !== row.id" type="button" data-testid="week-edit"
              :disabled="locked" @click="edit(row)">{{ row.version ? '更正抽查' : '记录抽查' }}</button>
          </div>
          <form v-if="report.can_review && editing?.id === row.id" ref="editor" @submit.prevent="save">
            <label v-if="row.kind === 'signal'">
              首次人工核对证据的时间（UTC）
              <input v-model="evidence" type="text" :disabled="saving || frozen" autocomplete="off" data-testid="week-evidence"
                placeholder="YYYY-MM-DD HH:mm:ss" aria-describedby="week-clock">
              <small id="week-clock">可填至微秒。未记录请留空，清空并保存会移除已有计时。</small>
            </label>
            <label v-if="row.outcome !== 'manual' && row.outcome !== 'active'">
              {{ row.kind === 'signal' ? '恢复抽查' : '接班后能否独立继续' }}
              <select v-model="outcome" data-testid="week-outcome" :disabled="saving || frozen">
                <option v-for="key in options[row.kind]" :key="key" :value="key">{{ labels[key] }}</option>
              </select>
            </label>
            <p v-else>本条仅可补录首条证据时间。</p>
            <p v-if="hint" class="attention" role="alert">{{ hint }}</p>
            <div class="group">
              <button class="primary" type="submit" data-testid="week-save" :disabled="saving || frozen">
                {{ saving ? '保存中…' : '保存抽查' }}
              </button>
              <button v-if="frozen" type="button" data-testid="week-discard" :disabled="saving" @click="load()">放弃草稿并刷新</button>
              <button v-else type="button" data-testid="week-cancel" :disabled="saving" @click="cancel">取消</button>
            </div>
          </form>
        </li>
      </ul>
      <footer v-if="before || report.next_before" class="group">
        <button type="button" data-testid="week-prev-page" :disabled="!before || locked" @click="page(false)">上一页</button>
        <span>第 {{ cursors.length }} 页</span>
        <button type="button" data-testid="week-next-page" :disabled="!report.next_before || locked" @click="page(true)">下一页</button>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { weeklyApi } from '@/manage/api/duty-week';
import type { WeekItem, WeekKind, WeekReport, WeekSummary } from '@/manage/api/duty-week';
import { dateStep, defaultWeek, elapsed, evidenceUTC, matchesWeek, percent, readable, validStart, weekSnapshot } from '../utils/duty-week';

const props = defineProps<{ project: number }>();
defineEmits<{ view: [id: number]; open: [id: number] }>();
const labels = {
  active: '尚未恢复', manual: '人工关闭', not_checked: '未抽查', incorrect: '错误恢复', supported: '恢复有依据',
  unclear: '证据不足', independent: '可独立接手', needs_help: '需补充说明',
};
const observations = { observed: '有观测', no_data: '缺测', query_error: '查询异常', not_evaluated: '未评估' };
const options = {
  handoff: ['not_checked', 'independent', 'needs_help'],
  signal: ['not_checked', 'supported', 'incorrect', 'unclear'],
} as const;
const today = ref(new Date().toISOString().slice(0, 10));
const start = ref(defaultWeek());
const kind = ref<WeekKind>('signal');
const cursors = ref([0]);
const before = computed(() => cursors.value[cursors.value.length - 1]);
const report = ref<WeekReport>();
const summary = computed(() => report.value?.summary);
const handoffs = computed(() => {
  const h = summary.value?.handoffs;
  return h ? h.not_checked + h.independent + h.needs_help : 0;
});
const loading = ref(false);
const saving = ref(false);
const message = ref('');
const failure = ref('');
const editing = ref<WeekItem>();
const locked = computed(() => saving.value || !!editing.value);
const outcome = ref<WeekItem['outcome']>('not_checked');
const evidence = ref('');
const frozen = ref(false);
const hint = ref('');
const hintDownload = ref('');
const editor = ref<HTMLFormElement[]>([]);
let revision = 0;
let controller: AbortController | undefined;

function attemptText(group: WeekSummary['attempts']) {
  return `已改善 ${group.succeeded} · 未改善 ${group.failed} · 证据不足 ${group.inconclusive} · 待完成 ${group.pending} · 已取消 ${group.cancelled} · 异常 ${group.error}`;
}

function cancel() {
  editing.value = undefined;
  frozen.value = false;
  hint.value = '';
  evidence.value = '';
  outcome.value = 'not_checked';
}

function edit(row: WeekItem) {
  if (!report.value?.can_review || saving.value) return;
  cancel();
  editing.value = row;
  message.value = '';
  outcome.value = row.outcome;
  evidence.value = readable(row.first_evidence_utc || '');
  nextTick(() => editor.value[0]?.querySelector<HTMLElement>('input, select')?.focus());
}

function forbidden(error: { status?: number }) {
  return error?.status === 401 || error?.status === 403;
}

async function load(confirmation?: Pick<WeekItem, 'kind' | 'id' | 'occurred_at' | 'version'>) {
  revision += 1;
  const request = revision;
  controller?.abort();
  controller = new AbortController();
  report.value = undefined;
  cancel();
  loading.value = false;
  saving.value = false;
  failure.value = '';
  message.value = '';
  hintDownload.value = '';
  today.value = new Date().toISOString().slice(0, 10);
  if (!validStart(start.value, today.value)) {
    failure.value = '请在 1970 年至今天之间选择有效的 UTC 起始日。';
    return;
  }
  if (!Number.isSafeInteger(props.project) || props.project < 1) {
    failure.value = '请先选择项目。';
    return;
  }
  loading.value = true;
  try {
    const value = await weeklyApi.list(props.project, start.value, kind.value, before.value, controller.signal);
    if (request !== revision) return;
    if (!matchesWeek(value, props.project, start.value, kind.value, before.value)) {
      failure.value = '无法核对项目、日期或统计数据，请刷新后再试。';
      return;
    }
    if (confirmation) {
      const returned = value.items.find((item) => item.id === confirmation.id && item.kind === confirmation.kind);
      if (!returned || returned.version < confirmation.version || returned.occurred_at !== confirmation.occurred_at) {
        failure.value = '已收到保存回执，但当前页未能核对新版本。请刷新周报，勿重复提交。';
        return;
      }
      message.value = returned.version > confirmation.version
        ? '此记录在保存后又有更新，已显示最新版本。'
        : `${returned.kind === 'signal' ? '告警' : '交班'} #${returned.id} 的抽查已保存，版本 ${returned.version}。`;
    }
    report.value = value;
  } catch (error: any) {
    if (request !== revision) return;
    if (forbidden(error)) failure.value = '无权读取当前周报，请核对项目权限或重新登录。';
    else if (error?.status === 404) failure.value = '项目或周报接口不可用，请核对后端版本与项目。';
    else failure.value = '周报读取失败，请稍后刷新。';
  } finally {
    if (request === revision) loading.value = false;
  }
}

function selectWeek(date: string) {
  if (locked.value) return;
  start.value = date;
  cursors.value = [0];
  load();
}

function switchKind(next: WeekKind) {
  if (locked.value || kind.value === next) return;
  kind.value = next;
  cursors.value = [0];
  load();
}

function page(forward: boolean) {
  if (locked.value || !report.value) return;
  if (forward && report.value.next_before) cursors.value.push(report.value.next_before);
  else if (!forward && before.value) cursors.value.pop();
  else return;
  load();
}

function download() {
  if (!report.value || loading.value || locked.value) return;
  hintDownload.value = '';
  const data = weekSnapshot(report.value);
  let url = '';
  try {
    const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `duty-week-${data.week_start}.json`;
    link.click();
  } catch {
    hintDownload.value = '无法下载摘要，请检查浏览器是否允许下载。';
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function save() {
  const row = editing.value;
  if (saving.value || frozen.value || !report.value?.can_review || !row) return;
  const request = revision;
  const { version, id, occurred_at: occurredAt } = row;
  const first = row.kind === 'signal' ? evidenceUTC(evidence.value, occurredAt) : undefined;
  if (first === null) {
    hint.value = '请用 UTC 填写真实时间，范围从触发时刻到现在。尚无记录时可留空。';
    return;
  }
  if (row.outcome === outcome.value && (first || '') === (row.first_evidence_utc || '')) {
    hint.value = '记录没有变化，请填写抽查结果或取消编辑。';
    return;
  }
  saving.value = true;
  hint.value = '';
  try {
    const receipt = await weeklyApi.save(props.project, {
      version, id, kind: row.kind, outcome: outcome.value, occurred_at: occurredAt,
      ...(first === undefined ? {} : { first_evidence_utc: first }),
    });
    if (request !== revision) return;
    if (receipt?.id !== id || receipt.kind !== row.kind || receipt.version !== version + 1) {
      frozen.value = true;
      hint.value = '无法核对保存回执，请刷新确认结果。';
      return;
    }
    await load({ ...receipt, occurred_at: occurredAt });
  } catch (error: any) {
    if (request !== revision) return;
    if (forbidden(error)) {
      cancel();
      report.value = undefined;
      failure.value = '保存被拒绝，请核对账号和当前项目权限。';
    } else if (error?.status === 400) {
      hint.value = '保存失败，请核对结论与 UTC 时间。';
    } else {
      frozen.value = true;
      hint.value = error?.status === 409 || error?.bizCode === 1005
        ? '抽查或告警状态已变化，请记下草稿，刷新后重新核对。'
        : '保存结果未确认，请先刷新核对，避免重复提交。';
    }
  } finally {
    if (request === revision) saving.value = false;
  }
}

watch([evidence, outcome], () => {
  if (!saving.value && !frozen.value) hint.value = '';
}, { flush: 'sync' });

watch(() => props.project, () => {
  cursors.value = [0];
  load();
}, { immediate: true, flush: 'sync' });
onBeforeUnmount(() => {
  revision += 1;
  controller?.abort();
});
</script>

<style scoped lang="less">
.duty-week {
  min-width: 0;
  color: var(--el-text-color-regular);
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
p, ul, h3 { margin: 0; }
button, input, select {
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
  min-height: 34px;
  padding: 4px 11px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 5px;
  color: inherit;
  font: inherit;
}
button, summary { cursor: pointer; }
button:disabled { opacity: .58; cursor: default; }
button[aria-pressed="true"], button:hover:enabled {
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-5);
  color: var(--el-color-primary);
}
button.primary { background: var(--el-color-primary); border-color: var(--el-color-primary); color: var(--el-color-white); }
button.link { padding: 0; min-height: 26px; border: 0; color: var(--el-color-primary); background: transparent; }
:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
.toolbar, .group, .context, .toolbar label, .subject, .status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.toolbar, .context { margin-bottom: 14px; gap: 10px 16px; }
.context, .scope, .status p, time, small { font-size: 13px; }
.context strong { color: var(--el-text-color-primary); font-size: 15px; }
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
  gap: 12px;
}
article {
  padding: 14px 16px;
  background: var(--el-fill-color-lighter);
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
}
h3 { font-size: 14px; font-weight: 500; }
article strong {
  display: block;
  margin: 5px 0;
  color: var(--el-text-color-primary);
  line-height: 1.32;
  font-size: 22px;
}
article p { font-size: 13px; }
article.flagged { border-color: var(--el-color-warning); }
.limited {
  padding: 8px 12px;
  border-inline-start: 3px solid var(--el-color-warning);
  background: var(--el-color-warning-light-9);
  margin-bottom: 12px;
}
.flagged strong, .attention { color: var(--el-color-danger-dark-2); }
.success { margin-bottom: 10px; color: var(--el-color-success-dark-2); }
.scope { margin: 12px 0 18px; }
.scope p { margin: 5px 0; }
summary { width: fit-content; color: var(--el-color-primary); }
.items { list-style: none; padding: 0; }
.items li { border-bottom: 1px solid var(--el-border-color-lighter); }
.record {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto;
  align-items: center;
  gap: 8px 20px;
  padding: 14px 0;
}
.subject, .status { gap: 1px 12px; }
time, .status p { width: 100%; }
form {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 14px;
  margin: 0 0 12px;
  border-inline-start: 3px solid var(--el-color-primary);
  background: var(--el-fill-color-lighter);
}
form label { display: grid; gap: 4px; width: min(100%, 460px); min-width: 0; }
.empty, footer { margin: 16px 0; }
@media (max-width: 860px) {
  .record { grid-template-columns: minmax(0, 1fr); justify-items: start; }
  button, select, input { min-height: 38px; }
  button.link { min-height: 34px; }
}
</style>
