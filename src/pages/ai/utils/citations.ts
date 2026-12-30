/** Only the service's bounded numeric view may populate the citation list. */
type Row = Record<string, unknown>;

export type Reading = {
  id: string;
  target: string;
  kind: string;
  time: string;
  instant: string;
  label: string;
  value?: string;
};

export type Citations = {
  summary: string;
  note: string;
  rows: Reading[];
};

// Match both dimensions. A duration in bytes cannot be shown as a usable sample.
const units = new Map([
  ['sched.runqlat', 'nanoseconds'],
  ['blockio.latency', 'microseconds'],
  ['blockio.error', 'count'],
  ['net.tcp_retrans', 'count'],
  ['memory.oom', 'count'],
  ['vfs.read', 'microseconds'],
  ['vfs.write', 'microseconds'],
  ['vfs.open', 'microseconds'],
  ['vfs.fsync', 'microseconds'],
  ['memory.major_fault', 'count'],
  ['memory.direct_reclaim', 'microseconds'],
  ['net.skb_drop', 'count'],
  ['irq.hardirq', 'microseconds'],
  ['irq.softirq', 'microseconds'],
  ['sched.wakeup_latency', 'nanoseconds'],
  ['sched.migrations', 'count'],
  ['disk.smart', 'count'],
  ['memory.edac', 'count'],
  ['cpu.throttling', 'percent'],
  ['blockio.q2g', 'microseconds'],
  ['blockio.q2d', 'microseconds'],
  ['blockio.d2c', 'microseconds'],
  ['blockio.io_size', 'bytes'],
  ['kernel.hung_task', 'count'],
  ['kernel.softlockup', 'count'],
  ['profile.oncpu', 'count'],
  ['cpu.max', 'cores'],
  ['cpu.stat.throttled_periods', '%'],
  ['host.cpu.utilization', '%'],
  ['http.request.duration.p95', 'ms'],
  ['http.request.rate', 'req/s'],
  ['memory.current', 'B'],
  ['memory.max', 'B'],
  ['memory.events.local.oom_kill.delta', 'count'],
  ['process.exit_code', 'code'],
  ['host.memory.available', 'KiB'],
  ['memory.events.local.oom_kill', 'count'],
  ['transaction.write.p99', 'ms'],
  ['sqlite.begin_immediate.p99', 'ms'],
  ['sqlite.commit.p99', 'ms'],
  ['replica.sync_ack.p99', 'ms'],
  ['replica.fsync.p99', 'ms'],
  ['transaction.rate', 'txn/s'],
]);
const quality = new Map([['valid', '读数有效'], ['stale', '过期'], ['unsupported', '不支持'], ['error', '采集异常']]);

function readingTime(value: unknown) {
  if (typeof value !== 'string') return;
  const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(value);
  if (!parts || parts[1].startsWith('0000')) return;
  const date = new Date(`${parts[1]}Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== parts[1]) return;
  return { instant: value, order: parts[1] + (parts[2] || '').padEnd(9, '0'), time: `${value.slice(0, -1).replace('T', ' ')} UTC` };
}

function formatValue(value: number, unit: string) {
  if (unit === '%' || unit === 'percent') return `${value}%`;
  return `${value} ${unit}`;
}

function reading(input: Row, ids: Set<string>) {
  const { id, kind, resource, observed_at, value, unit = '' } = input;
  const label = typeof input.quality === 'string' && quality.get(input.quality);
  const clock = readingTime(observed_at);
  if (typeof id !== 'string' || !ids.delete(id) || !label || !clock || typeof kind !== 'string'
    || typeof unit !== 'string' || units.get(kind) !== unit || typeof resource !== 'number' || !Number.isInteger(resource)
    || resource < 1 || resource > 500) return;
  const basic = { ...clock, id, label, kind, target: `对象 ${resource}` };
  if (input.quality !== 'valid') return value === undefined ? basic : undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return;
  return { ...basic, value: formatValue(value, unit) };
}

function knownIds(ids: unknown) {
  if (Array.isArray(ids) && ids.length <= 500 && ids.every(id => typeof id === 'string' && /^ev_[0-9]{3,12}$/.test(id))) {
    const unique = new Set<string>(ids);
    if (unique.size === ids.length) return unique;
  }
}

export function readCitations(info: Row | undefined, ids: unknown): Citations | undefined {
  if (!info || info.version !== 'readings/v1') return;
  const { rows, total } = info;
  const available = knownIds(ids);
  if (!available || !Array.isArray(rows) || rows.length < 1 || rows.length > 12
    || typeof total !== 'number' || !Number.isInteger(total) || total < rows.length || total > available.size) return;
  const items: Reading[] = [];
  let previous = '';
  for (let i = 0; i < rows.length; i += 1) {
    const item = rows[i];
    const fact = item && typeof item === 'object' ? reading(item, available) : undefined;
    if (!fact || fact.order < previous) return;
    items.push(fact);
    previous = fact.order;
  }
  const summary = total === items.length ? `核对 ${total} 条引用` : `显示 ${items.length} / ${total} 条引用`;
  return { summary, rows: items, note: '对象编号仅在本次诊断内有效。引用不代表结论成立。' };
}

export function readingsText(view?: Citations) {
  if (!view) return '';
  const facts = view.rows.map(item => [
    [item.id, item.target, item.label].join(' · '),
    [item.kind, item.value].filter(Boolean).join('  '), item.time,
  ].join('\n'));
  return [view.summary, ...facts, view.note].join('\n\n');
}
