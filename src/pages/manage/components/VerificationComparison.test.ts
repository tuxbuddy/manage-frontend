import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VerificationTask, VerifySampleComparison, VerifySummary } from '@/manage/api';
import VerificationComparison from './VerificationComparison.vue';

const compareSamples = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api', () => ({ verifyApi: { compareSamples } }));

const start = '2026-12-29T22:48:39.424357Z';
const selector = 'metric:container_cpu_throttled:container_id=A:avg';
const baseline = { from: start, to: '2026-12-29T22:49:39.424357Z' };
const verify = { from: '2026-12-29T22:49:41.424357Z', to: '2026-12-29T22:50:41.424357Z' };
const sample = (count: number, n: number): VerifySummary => ({
  count, avg: n, min: n, max: n, p50: n, p95: n, p99: n,
});
function task() {
  return {
    id: 35, project_id: 3, agent_id: 1, resource_id: 'node', attempt_id: 2, archived: true,
    status: 'inconclusive', evidence_id: 'ev-35-2', selectors: [],
    evidence: {
      evidence_id: 'ev-35-2', generated_at: '2026-12-29T22:50:44.440395Z', verdict: 'inconclusive',
      baseline_window: { ...baseline }, verify_window: { ...verify },
      metrics: [{ selector, before: sample(2, 60), after: sample(0, 0), verdict: 'inconclusive' }],
    },
  } as unknown as VerificationTask;
}
function response(): { comparison: VerifySampleComparison } {
  return {
    comparison: {
      project_id: 3, task_id: 35, attempt_id: 2, evidence_id: 'ev-35-2', archived: true,
      baseline_window: { ...baseline }, verify_window: { ...verify },
      checked_at: '2026-12-29T23:27:42Z', changed: true,
      metrics: [{
        selector,
        before: { saved: sample(2, 60), current: sample(2, 60), fields: [], changed: false },
        after: {
          saved: sample(0, 0), current: { ...sample(1, 60), incomplete: true },
          changed: true, fields: ['count'],
        },
      }],
    },
  };
}
const trigger = '[data-testid="compare-samples"]';
function panel(item: VerificationTask = task()) {
  return mount(VerificationComparison, {
    props: { task: item },
    global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
  });
}
beforeEach(() => compareSamples.mockReset());

describe('按原轮次核对样本', () => {
  it('用户点开才查询，分开显示缺测和后来的一条记录，保留原证据', async () => {
    const data = task();
    compareSamples.mockResolvedValueOnce(response());
    const w = panel(data);
    expect(compareSamples).not.toHaveBeenCalled();
    await w.get(trigger).trigger('click');
    await flushPromises();
    expect(compareSamples).toHaveBeenCalledWith(3, 35, 2, 'ev-35-2', expect.any(AbortSignal));
    expect(w.text()).toContain('同一窗口的统计值有变化');
    expect(w.text()).toContain('采样时间无法说明写入时间');
    expect(w.text()).toContain('原判定保留');
    const text = w.get('[data-window="after"]').text();
    expect(text).toContain('判定时0 条 · 无样本');
    expect(text).toContain('本次核对1 样本 · 均值 60.00（覆盖不足）');
    expect(text).toContain('样本数 0 → 1');
    expect(text).not.toContain('均值 0');
    expect(w.get('[data-window="after"] .window-time').attributes('title')).toBe(`[${verify.from}, ${verify.to})`);
    expect(data).toEqual(task());
    await w.get('[data-testid="close-comparison"]').trigger('click');
    expect(w.find('article').exists()).toBe(false);
  });

  it('重查后无样本与服务暂时不可用分别展示，拒绝访问清空之前结果', async () => {
    const body = response();
    body.comparison.metrics[0].before = {
      saved: sample(2, 60), current: sample(0, 0), fields: ['count'], changed: true,
    };
    compareSamples.mockResolvedValueOnce(body).mockRejectedValueOnce({ status: 503 }).mockRejectedValueOnce({ status: 403 });
    const w = panel();
    await w.get(trigger).trigger('click');
    await flushPromises();
    expect(w.get('[data-window="before"]').text()).toContain('样本数 2 → 0');
    await w.get(trigger).trigger('click');
    await flushPromises();
    expect(w.text()).toContain('未能核对');
    expect(w.find('article').exists()).toBe(false);
    expect(w.emitted('access-denied')).toBeUndefined();
    await w.get(trigger).trigger('click');
    await flushPromises();
    expect(w.emitted('access-denied')).toHaveLength(1);
    expect(w.find('article').exists()).toBe(false);
  });

  it('同样的数量仍能反映分布差异，小数不因显示精度丢失', async () => {
    const a = response();
    const m = a.comparison.metrics[0];
    m.after = { saved: sample(0, 0), current: sample(0, 0), fields: [], changed: false };
    a.comparison.changed = false;
    const b = structuredClone(a);
    b.comparison.changed = true;
    const { before } = b.comparison.metrics[0];
    before.current.p95 = 60.00001;
    before.fields = ['p95'];
    before.changed = true;
    compareSamples.mockResolvedValueOnce(a).mockResolvedValueOnce(b);
    const w = panel();
    await w.get(trigger).trigger('click');
    await flushPromises();
    expect(w.text()).toContain('统计值一致');
    await w.get(trigger).trigger('click');
    await flushPromises();
    expect(w.text()).toContain('P95 60 → 60.00001');
  });

  it.each(['项目', '任务', '轮次', '证据', '归档', '处理前窗口', '处理后窗口', '原始读数', '选择器', '当前读数', '变化标签', '变化内容'])(
    '不显示与 %s 不符的响应',
    async key => {
      const { comparison: c } = response();
      const m = c.metrics[0];
      if (key === '项目') c.project_id += 1;
      if (key === '任务') c.task_id += 1;
      if (key === '轮次') c.attempt_id += 1;
      if (key === '证据') c.evidence_id += '-x';
      if (key === '归档') c.archived = false;
      if (key === '处理前窗口') c.baseline_window.from = start.replace('357', '358');
      if (key === '处理后窗口') c.verify_window.to = start;
      if (key === '原始读数') m.before.saved.avg += 1;
      if (key === '选择器') m.selector += 'B';
      if (key === '当前读数') m.after.current.count = -1;
      if (key === '变化标签') c.changed = false;
      if (key === '变化内容') m.after.fields = ['avg'];
      compareSamples.mockResolvedValueOnce({ comparison: c });
      const w = panel();
      await w.get(trigger).trigger('click');
      await flushPromises();
      expect(w.text()).toContain('与本轮证据不符');
      expect(w.find('article').exists()).toBe(false);
    },
  );

  it.each(['cancel', 'change', 'dispose'])('取消、换轮和离开页面均可中止请求，丢弃迟到响应 %s', async mode => {
    let release!: (x: ReturnType<typeof response>) => void;
    compareSamples.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const w = panel();
    await w.get(trigger).trigger('click');
    const signal = compareSamples.mock.calls[0][4];
    if (mode === 'cancel') await w.get('[data-testid="close-comparison"]').trigger('click');
    if (mode === 'change') await w.setProps({ task: { ...task(), attempt_id: 3 } });
    if (mode === 'dispose') w.unmount();
    expect(signal.aborted).toBe(true);
    release(response());
    await flushPromises();
    if (mode !== 'dispose') {
      expect(w.find('article').exists()).toBe(false);
      expect(w.find('[role="alert"]').exists()).toBe(false);
    }
  });

  it('没有后窗或证据编号不一致时不出现查询动作', () => {
    const item = task();
    if (item.evidence) item.evidence.verify_window.to = item.evidence.verify_window.from;
    expect(panel(item).find(trigger).exists()).toBe(false);
    expect(panel({ ...task(), evidence_id: 'unrelated' }).find(trigger).exists()).toBe(false);
    expect(panel({ ...task(), evidence: undefined }).find(trigger).exists()).toBe(false);
  });
});
