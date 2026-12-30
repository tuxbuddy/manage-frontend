import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WeekKind, WeekReport } from '@/manage/api/duty-week';
import { weekSnapshot } from '../utils/duty-week';
import DutyWeek from './DutyWeek.vue';

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));
vi.mock('@/manage/api/duty-week', () => ({ weeklyApi: api }));

function result(project = 8, kind: WeekKind = 'signal', canReview = true): WeekReport {
  const occurred = '2026-06-29T01:02:03.526Z';
  const base = { id: 41, version: 0, occurred_at: occurred, incident_id: 3, kind, outcome: 'not_checked' } as const;
  const missing = { count: 0, denominator: 0, fraction: null };
  return {
    project_id: project, kind, can_review: canReview, week_start: '2026-06-29', end_exclusive: '2026-07-06',
    calculated_at: '2026-07-01T02:00:00Z', retention_days: 180, may_be_incomplete: false, next_before: 0,
    summary: {
      signals: 1,
      observation: { observed: 0, no_data: 1, query_error: 0, not_evaluated: 0 }, without_attempt: 1,
      evidence: { valid: 0, missing: 1, median_seconds: null, p90_seconds: null },
      resolved: 1, reviewed: 0,
      recovery: { active: 0, manual: 0, supported: 0, incorrect: 0, unclear: 0, not_checked: 1 },
      attempts: { pending: 0, succeeded: 0, failed: 0, cancelled: 0, inconclusive: 0, error: 0 },
      handoffs: { not_checked: 1, independent: 0, needs_help: 0 },
      wrong_recovery: { ...missing }, conclusive: { ...missing }, independent: { ...missing },
    },
    items: kind === 'signal' ? [{ ...base, observation: 'no_data' }] : [base],
  };
}

function deferred<T>() {
  let finish: (payload: T) => void;
  const promise = new Promise<T>((resolve) => { finish = resolve; });
  return { promise, resolve: (payload: T) => finish(payload) };
}

const testId = (name: string) => `[data-testid="week-${name}"]`;
const page = () => mount(DutyWeek, { props: { project: 8 } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-07-01T02:00:00Z'));
  api.list.mockReset().mockImplementation((project, start, kind) => result(project, kind));
  api.save.mockReset().mockResolvedValue({ id: 41, kind: 'signal', version: 1 });
});
afterEach(() => { vi.useRealTimers(); });

describe('duty week', () => {
  it('does not infer errors, independent handoffs or zero durations from missing observations', async () => {
    api.list.mockResolvedValueOnce(result(8, 'signal', false));
    const view = page();
    await flushPromises();
    expect(api.list).toHaveBeenCalledWith(8, '2026-06-29', 'signal', 0, expect.any(AbortSignal));
    expect(view.get(testId('summary')).text()).toContain('暂无样本');
    expect(view.text()).toContain('未复测 1');
    expect(view.text()).toContain('缺测 1');
    expect(view.text()).toContain('只读');
    expect(view.find(testId('edit')).exists()).toBe(false);
    await view.get(testId('alert')).trigger('click');
    await view.get(testId('incident')).trigger('click');
    expect(view.emitted('view')).toEqual([[41]]);
    expect(view.emitted('open')).toEqual([[3]]);
    view.unmount();
  });

  it('retains the UTC timestamp and version, blocks double save, reloads on receipt', async () => {
    const pending = deferred<unknown>();
    api.save.mockReturnValueOnce(pending.promise);
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('evidence')).setValue('2026-06-29 01:02:03');
    await view.get('form').trigger('submit');
    expect(api.save).not.toHaveBeenCalled();
    expect(view.text()).toContain('触发');
    await view.get(testId('evidence')).setValue('2026-06-29 01:03:10.123456');
    expect(view.get('form').find('[role="alert"]').exists()).toBe(false);
    await view.get(testId('outcome')).setValue('incorrect');
    await view.get('form').trigger('submit');
    await view.get('form').trigger('submit');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledWith(8, {
      id: 41, version: 0, kind: 'signal', outcome: 'incorrect',
      occurred_at: '2026-06-29T01:02:03.526Z', first_evidence_utc: '2026-06-29T01:03:10.123456Z',
    });
    const current = result();
    Object.assign(current.items[0], { version: 1, outcome: 'incorrect', first_evidence_utc: '2026-06-29T01:03:10.123456Z' });
    Object.assign(current.summary, {
      reviewed: 1,
      evidence: { valid: 1, missing: 0, median_seconds: 66.597456, p90_seconds: 66.597456 },
      wrong_recovery: { count: 1, denominator: 1, fraction: 1 },
    });
    Object.assign(current.summary.recovery, { not_checked: 0, incorrect: 1 });
    api.list.mockResolvedValueOnce(current);
    pending.resolve({ id: 41, version: 1, kind: 'signal' });
    await flushPromises();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(view.text()).toContain('已保存');
    expect(view.find(testId('summary')).exists()).toBe(true);
    expect(view.find('form').exists()).toBe(false);
    view.unmount();
  });

  it('does not allow a manual close to count as recovery; permits explicit evidence correction', async () => {
    const data = result();
    Object.assign(data.items[0], { version: 5, outcome: 'manual', first_evidence_utc: '2026-06-29T02:00:00Z' });
    Object.assign(data.summary, { resolved: 0, evidence: { valid: 1, missing: 0, median_seconds: 3476.474, p90_seconds: 3476.474 } });
    Object.assign(data.summary.recovery, { manual: 1, not_checked: 0 });
    api.list.mockResolvedValueOnce(data);
    api.save.mockResolvedValueOnce({ id: 41, version: 6, kind: 'signal' });
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    expect(view.find(testId('outcome')).exists()).toBe(false);
    expect((view.get(testId('evidence')).element as HTMLInputElement).value).toBe('2026-06-29 02:00:00');
    await view.get(testId('evidence')).setValue('');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(api.save).toHaveBeenCalledWith(8, expect.objectContaining({ version: 5, first_evidence_utc: '', outcome: 'manual' }));
    view.unmount();
  });

  it('separates a transfer review and never attaches a signal clock', async () => {
    api.save.mockResolvedValueOnce({ id: 41, version: 1, kind: 'handoff' });
    const view = page();
    await flushPromises();
    await view.get(testId('handoff')).trigger('click');
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    expect(view.find(testId('evidence')).exists()).toBe(false);
    await view.get(testId('outcome')).setValue('needs_help');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(api.save).toHaveBeenCalledWith(8, {
      kind: 'handoff', id: 41, version: 0, outcome: 'needs_help', occurred_at: '2026-06-29T01:02:03.526Z',
    });
    view.unmount();
  });

  it('keeps a stale draft visible without allowing another overwrite', async () => {
    api.save.mockRejectedValueOnce(Object.assign(new Error(), { status: 409 }));
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('outcome')).setValue('supported');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(view.text()).toContain('已变化');
    expect((view.get(testId('outcome')).element as HTMLSelectElement).value).toBe('supported');
    await view.get('form').trigger('submit');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(view.get(testId('refresh')).attributes('disabled')).toBeDefined();
    expect(view.get(testId('export')).attributes('disabled')).toBeDefined();
    await view.get(testId('discard')).trigger('click');
    await flushPromises();
    expect(view.find('form').exists()).toBe(false);
    view.unmount();
  });

  it('drops all visible contents when the server withdraws access', async () => {
    api.save.mockRejectedValueOnce(Object.assign(new Error(), { status: 403 }));
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('outcome')).setValue('unclear');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(view.text()).toContain('权限');
    expect(view.find('form').exists()).toBe(false);
    expect(view.find(testId('summary')).exists()).toBe(false);
    view.unmount();
  });

  it('rejects a mismatched receipt and does not retry automatically', async () => {
    api.save.mockResolvedValueOnce({ id: 42, version: 1, kind: 'signal' });
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('outcome')).setValue('incorrect');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(view.text()).toContain('刷新');
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('isolates slow reads and late writes across projects', async () => {
    const read = deferred<WeekReport>();
    api.list.mockReturnValueOnce(read.promise);
    const view = page();
    await view.setProps({ project: 10 });
    await flushPromises();
    expect(api.list.mock.calls[0][4].aborted).toBe(true);
    read.resolve(result(8, 'signal', false));
    await flushPromises();
    const write = deferred<unknown>();
    api.save.mockReturnValueOnce(write.promise);
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('outcome')).setValue('incorrect');
    await view.get('form').trigger('submit');
    expect(api.save.mock.calls[0][0]).toBe(10);
    await view.setProps({ project: 11 });
    await flushPromises();
    write.resolve({ id: 41, kind: 'signal', version: 1 });
    await flushPromises();
    expect(api.list).toHaveBeenCalledTimes(3);
    expect(view.find('form').exists()).toBe(false);
    expect(view.text()).not.toContain('已保存');
    view.unmount();
  });

  it('uses the cursor rather than an offset, resets it on week and kind changes', async () => {
    const first = result();
    first.next_before = 22;
    first.summary.signals = 21;
    first.summary.resolved = 21;
    first.summary.recovery.not_checked = 21;
    first.summary.observation.no_data = 21;
    first.summary.evidence.missing = 21;
    first.summary.without_attempt = 21;
    first.items = Array.from({ length: 20 }, (_, index) => ({ ...first.items[0], id: 41 - index }));
    const last = structuredClone(first);
    last.items = [{ ...first.items[0], id: 20 }];
    last.next_before = 0;
    api.list.mockResolvedValueOnce(first).mockResolvedValueOnce(last).mockResolvedValueOnce(first);
    const view = page();
    await flushPromises();
    await view.get(testId('next-page')).trigger('click');
    await flushPromises();
    expect(api.list.mock.calls[1].slice(0, 4)).toEqual([8, '2026-06-29', 'signal', 22]);
    await view.get(testId('prev-page')).trigger('click');
    await flushPromises();
    expect(api.list.mock.calls[2].slice(0, 4)).toEqual([8, '2026-06-29', 'signal', 0]);
    await view.get(testId('handoff')).trigger('click');
    await flushPromises();
    expect(api.list.mock.calls[3].slice(0, 4)).toEqual([8, '2026-06-29', 'handoff', 0]);
    await view.get(testId('earlier')).trigger('click');
    await flushPromises();
    expect(api.list.mock.calls[4].slice(0, 4)).toEqual([8, '2026-06-22', 'handoff', 0]);
    view.unmount();
  });

  it.each([
    'foreign', 'wrong week', 'incorrect type', 'bad counters', 'unsafe id', 'out of range', 'missing fraction', 'future evidence', 'wrong kind', 'unknown retention',
  ])('withholds broken or mismatched data (%s)', async (issue) => {
    const data = result();
    if (issue === 'foreign') data.project_id = 9;
    if (issue === 'wrong week') data.week_start = '2026-06-30';
    if (issue === 'incorrect type') Object.assign(data, { can_review: 'true' });
    if (issue === 'bad counters') data.summary.observation.observed += 1;
    if (issue === 'unsafe id') data.items[0].id = Number.MAX_SAFE_INTEGER + 1;
    if (issue === 'out of range') data.items[0].occurred_at = '2025-07-01T01:00:00Z';
    if (issue === 'missing fraction') data.summary.independent.fraction = 0;
    if (issue === 'future evidence') data.items[0].first_evidence_utc = '2028-01-01T00:00:00Z';
    if (issue === 'wrong kind') data.items[0].kind = 'handoff';
    if (issue === 'unknown retention') Object.assign(data, { may_be_incomplete: 'false' });
    api.list.mockResolvedValueOnce(data);
    const view = page();
    await flushPromises();
    expect(view.find(testId('summary')).exists()).toBe(false);
    expect(view.find(testId('edit')).exists()).toBe(false);
    expect(view.text()).toContain('核对');
    view.unmount();
  });

  it('distinguishes historical gaps from a genuinely empty current period', async () => {
    const data = result();
    data.may_be_incomplete = true;
    data.retention_days = 0;
    Object.assign(data.summary, { signals: 0, resolved: 0, without_attempt: 0 });
    data.summary.observation.no_data = 0;
    data.summary.evidence.missing = 0;
    data.summary.recovery.not_checked = 0;
    data.items = [];
    api.list.mockResolvedValueOnce(data);
    const view = page();
    await flushPromises();
    expect(view.text()).toContain('记录可能不完整');
    expect(view.text()).not.toContain('本周暂无此类记录');
    expect(view.text()).toContain('保留');
    expect(view.text()).not.toContain('0 天');
    await view.get(testId('refresh')).trigger('click');
    await flushPromises();
    expect(view.text()).not.toContain('记录可能不完整');
    view.unmount();
  });

  it('keeps rates with no clear denominator separate from a measured zero', async () => {
    const data = result();
    data.summary.without_attempt = 0;
    data.summary.conclusive = { count: 0, denominator: 2, fraction: 0 };
    data.summary.attempts.cancelled = 2;
    data.items[0].attempts = { ...data.summary.attempts };
    api.list.mockResolvedValueOnce(data);
    const view = page();
    await flushPromises();
    const cards = view.get(testId('summary')).findAll('article');
    expect(cards[1].text()).toContain('暂无样本');
    expect(cards[2].text()).toContain('0%');
    expect(cards[2].text()).toContain('0 / 2');
    expect(cards[3].text()).toContain('暂无样本');
    expect(view.text()).not.toContain('0 / 0');
    view.unmount();
  });

  it('exports only the aggregate allowlist, including honest nulls and coverage flags', () => {
    const report = result();
    const expected = structuredClone(report.summary);
    Object.assign(report, { name: 'secret' });
    Object.assign(report.summary, { reviewer_id: 'secret', other: 42 });
    Object.assign(report.summary.evidence, { notes: 'secret' });
    Object.assign(report.summary.independent, { review: 'secret' });
    Object.assign(report.summary.recovery, { extra: 'secret' });
    expect(weekSnapshot(report)).toEqual({
      schema: 'tuxbuddy.duty-week.v1', week_start: '2026-06-29', end_exclusive: '2026-07-06',
      calculated_at: '2026-07-01T02:00:00Z', retention_days: 180, may_be_incomplete: false, summary: expected,
    });
  });

  it('does not discard the verified summary if local download fails', async () => {
    const view = page();
    await flushPromises();
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { throw new Error(); });
    try {
      await view.get(testId('export')).trigger('click');
      expect(view.text()).toContain('无法下载');
      expect(view.find(testId('summary')).exists()).toBe(true);
      expect(api.save).not.toHaveBeenCalled();
    } finally {
      create.mockRestore();
      view.unmount();
    }
  });

  it('separates old versions from an empty week', async () => {
    api.list.mockRejectedValueOnce(Object.assign(new Error(), { status: 404 }));
    const view = page();
    await flushPromises();
    expect(view.text()).toContain('版本');
    expect(view.find(testId('summary')).exists()).toBe(false);
    await view.get(testId('refresh')).trigger('click');
    await flushPromises();
    expect(view.get(testId('summary')).text()).toContain('暂无样本');
    view.unmount();
  });

  it('keeps an editable draft until it is cancelled and prevents a stale download', async () => {
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('outcome')).setValue('unclear');
    const controls = ['earlier', 'start', 'refresh', 'export', 'handoff'];
    controls.forEach((id) => expect(view.get(testId(id)).attributes('disabled')).toBeDefined());
    expect(api.list).toHaveBeenCalledTimes(1);
    await view.get(testId('cancel')).trigger('click');
    controls.forEach((id) => expect(view.get(testId(id)).attributes('disabled')).toBeUndefined());
    expect(api.save).not.toHaveBeenCalled();
    view.unmount();
  });

  it('withholds an older snapshot returned after a valid review receipt', async () => {
    const view = page();
    await flushPromises();
    await view.get(testId('edit')).trigger('click');
    await view.get(testId('outcome')).setValue('supported');
    await view.get('form').trigger('submit');
    await flushPromises();
    expect(api.save).toHaveBeenCalledOnce();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(view.text()).toContain('回执');
    expect(view.text()).not.toContain('已保存');
    expect(view.find(testId('summary')).exists()).toBe(false);
    expect(view.find(testId('export')).exists()).toBe(false);
    expect(view.find(testId('edit')).exists()).toBe(false);
    view.unmount();
  });

  it('rejects a summary that counts fewer missing observations than shown on the page', async () => {
    const data = result();
    data.summary.signals = 2;
    data.summary.resolved = 2;
    data.summary.recovery.not_checked = 2;
    data.summary.evidence.missing = 2;
    data.summary.without_attempt = 2;
    data.summary.observation.observed = 1;
    data.items.push({ ...data.items[0], id: 40 });
    api.list.mockResolvedValueOnce(data);
    const view = page();
    await flushPromises();
    expect(view.find(testId('summary')).exists()).toBe(false);
    expect(view.find(testId('export')).exists()).toBe(false);
    view.unmount();
  });

  it('does not accept hidden attempts when all signals fit on the page', async () => {
    const data = result();
    data.summary.without_attempt = 0;
    data.summary.conclusive = { count: 0, denominator: 3, fraction: 0 };
    data.summary.attempts.cancelled = 3;
    data.items[0].attempts = { ...data.summary.attempts, cancelled: 2 };
    api.list.mockResolvedValueOnce(data);
    const view = page();
    await flushPromises();
    expect(view.find(testId('summary')).exists()).toBe(false);
    expect(view.find(testId('export')).exists()).toBe(false);
    view.unmount();
  });

  it('does not accept a duplicate assessment in a handoff cohort', async () => {
    const data = result(8, 'handoff');
    data.summary.handoffs.needs_help = 1;
    data.summary.independent = { count: 0, denominator: 1, fraction: 0 };
    data.items.push({ ...data.items[0], id: 40 });
    api.list.mockResolvedValueOnce(result()).mockResolvedValueOnce(data);
    const view = page();
    await flushPromises();
    await view.get(testId('handoff')).trigger('click');
    await flushPromises();
    expect(view.find(testId('summary')).exists()).toBe(false);
    expect(view.find(testId('export')).exists()).toBe(false);
    view.unmount();
  });
});
