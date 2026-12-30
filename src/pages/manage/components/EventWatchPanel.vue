<template>
  <section class="events" data-testid="event-watch" aria-label="平台事件订阅">
    <header>
      <strong>平台事件订阅</strong>
      <span>本副本启动以来 · 全部项目</span>
    </header>
    <div class="scans">
      <section v-for="row in scans" :key="row.label">
        <h4>{{ row.label }}</h4>
        <template v-if="row.valid">
          <p v-if="row.value.completed_total + row.value.failed_total === 0">尚无巡检结果</p>
          <template v-else>
            <p>完成 {{ row.value.completed_total }} 轮 · 失败 {{ row.value.failed_total }} 轮</p>
            <p v-if="row.value.consecutive_failures" role="status" class="warn">
              连续失败 {{ row.value.consecutive_failures }} 轮，下一轮将重试。
            </p>
            <p v-if="row.value.last_failure_stage">
              上次失败在{{ stages[row.value.last_failure_stage] }}
              <time :datetime="row.value.last_failure_at">{{ formatTime(row.value.last_failure_at) }}</time>
            </p>
            <p v-if="row.value.last_completed_at">
              最近完成 <time :datetime="row.value.last_completed_at">{{ formatTime(row.value.last_completed_at) }}</time>
            </p>
          </template>
        </template>
        <p v-else class="warn" role="status">无法核实巡检状态，请刷新。</p>
      </section>
    </div>
    <section v-if="status.task_recovery !== undefined" class="recovery" data-testid="task-recovery" aria-label="任务补查">
      <template v-if="recovery">
        <h4>任务补查</h4>
        <p>每轮回看最近 {{ recovery.overlap_seconds }} 秒，更早的任务从本次启动时间起分批核对。</p>
        <p v-if="recovery.last_missing_at">
          发现 {{ recovery.missing_matches_total }} 条缺失的投递记录，其中 {{ recovery.older_matches_total }} 条来自更早的任务。
          最近发现 <time :datetime="recovery.last_missing_at">{{ formatTime(recovery.last_missing_at) }}</time>
        </p>
        <p v-else>本副本尚未发现缺失的投递记录。</p>
        <p>
          已核对 {{ recovery.older_pages_total }} 页。
          <template v-if="recovery.last_sweep_through">
            上一轮补查的截止时间为
            <time :datetime="recovery.last_sweep_through">{{ formatTime(recovery.last_sweep_through) }}</time>。
          </template>
          <template v-else>首轮补查尚未完成。</template>
        </p>
        <p>同一条记录可能被多个副本发现。请按项目查看回执，核对接收端确认。</p>
      </template>
      <p v-else role="status" class="warn">无法核实补查进度，请刷新后重试。</p>
    </section>
    <p>巡检只负责发现变化和生成待投递记录。接收端返回 2xx 才算确认，人员是否已处理需另行核对。</p>
    <button type="button" class="link" data-testid="open-event-receipts" :aria-expanded="open" @click="toggle">
      {{ open ? '收起本项目回执' : '查看本项目 Webhook 回执' }}
    </button>
    <section v-if="open" data-testid="event-receipts" class="receipts" :aria-busy="loading">
      <h4>本项目的投递记录 · 按创建顺序倒排</h4>
      <div class="actions" role="group" aria-label="筛选投递状态">
        <button
          v-for="option in filters" :key="option.value" type="button"
          :aria-pressed="filter === option.value" :data-filter="option.value || 'all'"
          @click="select(option.value)"
        >{{ option.label }}</button>
        <button type="button" data-testid="refresh-receipts" @click="select(filter)">刷新列表</button>
      </div>
      <p v-if="loading" role="status">正在查询回执</p>
      <p v-else-if="error" role="status" class="warn">回执无法核实。请确认项目权限后刷新。</p>
      <template v-else-if="page">
        <p v-if="page.items.length === 0">没有符合条件的投递记录。</p>
        <ol v-else>
          <li v-for="item in page.items" :key="item.id" data-testid="event-receipt-row">
            <div>
              <b>{{ names[item.event_type] || '平台事件' }}</b>
              <span :class="{ warn: item.status === 'dead' }">{{ states[item.status] }}</span>
            </div>
            <span>记录 #{{ item.id }} · 订阅 #{{ item.subscription_id }} · 尝试 {{ item.attempts }} 次</span>
            <span v-if="item.status !== 'delivered' && item.attempts">
              {{ item.last_status ? '最近 HTTP ' + item.last_status : '没有响应码' }}
            </span>
            <span>
              {{ item.status === 'delivered' ? '确认于' : '更新于' }}
              <time :datetime="item.delivered_at || item.updated_at">{{ formatTime(item.delivered_at || item.updated_at) }}</time>
            </span>
          </li>
        </ol>
        <div v-if="trail.length > 1 || page.next_before" class="actions">
          <button v-if="trail.length > 1" type="button" @click="load(trail.slice(0, -1))">上一页</button>
          <button v-if="page.next_before" type="button" @click="load([...trail, page.next_before])">更早记录</button>
        </div>
      </template>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  dutyApi,
  type EventReceiptPage, type EventReceiptState, type EventScan, type EventWatch,
} from '@/manage/api/incident';
import { formatTime } from '@/manage/format';

const props = defineProps<{ project: number; status: EventWatch }>();
const stages = { scan: '读取或更新状态', subscriptions: '读取订阅', enqueue: '写入投递记录' };
const states = { pending: '待投递', delivered: '已确认 2xx', dead: '已停止重试' };
const names: Record<string, string> = {
  'agent.online': '节点上线', 'agent.offline': '节点离线', 'task.terminal.command': '命令结束',
  'task.terminal.ops': '运维任务结束', 'task.terminal.diagnosis': '诊断任务结束',
  'task.terminal.repository': '仓库任务结束',
};
const filters = [
  { value: '', label: '全部' }, { value: 'pending', label: '待投递' },
  { value: 'delivered', label: '已确认' }, { value: 'dead', label: '已停止重试' },
] as const;
type Filter = EventReceiptState | '';

const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;
const time = (v?: string) => typeof v === 'string' && v.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
function validScan(s: EventScan) {
  if (!s || ![s.completed_total, s.failed_total, s.consecutive_failures].every(natural)
    || s.consecutive_failures > s.failed_total
    || (!s.completed_total && s.consecutive_failures !== s.failed_total)) return false;
  if (s.completed_total ? !time(s.last_completed_at) : s.last_completed_at !== undefined) return false;
  if (!s.failed_total) return s.last_failure_stage === undefined && s.last_failure_at === undefined;
  return time(s.last_failure_at) && typeof s.last_failure_stage === 'string'
    && Object.prototype.hasOwnProperty.call(stages, s.last_failure_stage);
}
const recovery = computed(() => {
  const current = props.status.task_recovery;
  if (!current || !positive(current.overlap_seconds)
    || ![current.missing_matches_total, current.older_matches_total, current.older_pages_total].every(natural)
    || current.older_matches_total > current.missing_matches_total
    || (current.older_matches_total && !current.older_pages_total)) return undefined;
  if (current.missing_matches_total ? !time(current.last_missing_at) : current.last_missing_at !== undefined) return undefined;
  if (current.last_sweep_through !== undefined
    && (current.older_pages_total < 4 || !time(current.last_sweep_through))) return undefined;
  return current;
});
const scans = computed(() => [
  { label: '节点上下线', value: props.status.presence, valid: validScan(props.status.presence) },
  { label: '任务终态', value: props.status.tasks, valid: validScan(props.status.tasks) },
]);
const open = ref(false);
const filter = ref<Filter>('');
const trail = ref<(number | undefined)[]>([undefined]);
const page = ref<EventReceiptPage>();
const loading = ref(false);
const error = ref(false);
let revision = 0;

function matches(result: EventReceiptPage, project: number, selected: Filter, before?: number) {
  if (!result || !Array.isArray(result.items) || result.items.length > 10) return false;
  const valid = result.items.every((item, index) => {
    const previous = index > 0 ? result.items[index - 1].id : before;
    if (!item || item.project_id !== project || !positive(item.id) || !positive(item.subscription_id)
      || (previous !== undefined && item.id >= previous) || !time(item.updated_at)
      || typeof item.event_type !== 'string' || !Object.prototype.hasOwnProperty.call(names, item.event_type)
      || typeof item.status !== 'string' || !Object.prototype.hasOwnProperty.call(states, item.status)
      || (selected && item.status !== selected) || !natural(item.attempts) || !natural(item.last_status)
      || (item.last_status !== 0 && (item.last_status < 100 || item.last_status >= 600))) return false;
    const accepted = item.last_status >= 200 && item.last_status < 300;
    if (item.status === 'delivered') {
      if (!time(item.delivered_at) || !accepted || item.attempts === 0) return false;
    } else if (item.delivered_at !== undefined || accepted) return false;
    return true;
  });
  return valid && (result.next_before === undefined
    || (result.items.length === 10 && positive(result.next_before) && result.next_before === result.items[9].id));
}

async function load(stack: (number | undefined)[]) {
  revision += 1;
  const token = revision;
  const { project } = props;
  const selected = filter.value;
  const before = stack[stack.length - 1];
  page.value = undefined;
  error.value = false;
  loading.value = true;
  try {
    const result = await dutyApi.eventReceipts(project, { before, status: selected || undefined });
    if (token !== revision) return;
    if (!matches(result, project, selected, before)) {
      error.value = true;
      return;
    }
    page.value = result;
    trail.value = stack;
  } catch {
    if (token === revision) error.value = true;
  } finally {
    if (token === revision) loading.value = false;
  }
}
function select(value: Filter) {
  filter.value = value;
  return load([undefined]);
}
function reset() {
  revision += 1;
  open.value = false;
  loading.value = false;
  error.value = false;
  page.value = undefined;
  trail.value = [undefined];
  filter.value = '';
}
function toggle() {
  if (open.value) return reset();
  open.value = true;
  return select('');
}
watch(() => props.project, reset, { flush: 'sync' });
onBeforeUnmount(reset);
</script>

<style scoped lang="less">
.events {
  min-width: 0;
  margin: 8px 0;
  padding: 10px 12px;
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1.65;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;

  header,
  .actions,
  li > div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
  }

  header,
  li > div { justify-content: space-between; }
  strong { font-size: 14px; }
  strong, b, h4 { color: var(--el-text-color-primary); }

  p, h4, ol { margin: 0; }

  .recovery { margin-bottom: 8px; }

  .scans {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
    gap: 8px;
    margin: 8px 0;
  }

  section { min-width: 0; }

  .receipts {
    margin-top: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  ol {
    padding: 0;
    list-style: none;
  }

  li {
    padding: 7px 0;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  li > span { display: block; }
  .actions { margin: 6px 0; }

  button {
    min-height: 30px;
    max-width: 100%;
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid var(--el-border-color);
    color: inherit;
    background: var(--el-bg-color);
    font: inherit;
    cursor: pointer;
    white-space: normal;
  }

  button[aria-pressed='true'], button:hover {
    color: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  .link {
    margin-top: 6px;
    color: var(--el-color-primary-dark-2);
  }

  .warn {
    color: color-mix(in srgb, var(--el-color-warning) 48%, var(--el-text-color-primary));
    font-weight: 600;
  }

  @media (max-width: 660px) {
    padding-inline: 8px;
    font-size: 13px;
    button { min-height: 44px; }
    li { padding: 10px 0; }
    time { display: inline-block; }
  }
}
</style>
