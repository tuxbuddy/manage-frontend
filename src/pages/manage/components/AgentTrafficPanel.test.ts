import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { AgentTraffic } from '@/manage/api/incident';
import Panel from './AgentTrafficPanel.vue';

const sample = {
  wait_finished_total: 5, wait_ge_500ms_total: 3, wait_max_ms: 2270,
  handler_finished_total: 41, handler_ge_500ms_total: 4, handler_max_ms: 708,
  deadline_after_acquire_total: 1,
};
const zero = {
  wait_finished_total: 0, wait_ge_500ms_total: 0, wait_max_ms: 0,
  handler_finished_total: 0, handler_ge_500ms_total: 0, handler_max_ms: 0,
  deadline_after_acquire_total: 0,
};
const blank = {
  limit: 4, active: 0, queue_limit: 32, waiting: 0, queued_total: 0, resumed_total: 0,
  timeouts_total: 0, full_total: 0, canceled_total: 0,
};
const base: AgentTraffic = {
  open_limit: 20, open: 10, in_use: 3, pool_waits_total: 12, pool_wait_ms_total: 9841, queue_timeout_ms: 2000,
  upload: blank, heartbeat: blank, task_pull: blank,
};
function data(timing: unknown = sample): AgentTraffic {
  const heartbeat = {
    ...blank, active: 4, waiting: 2, queued_total: 7, resumed_total: 2,
    timeouts_total: 2, full_total: 3, canceled_total: 1, timing,
  };
  return { ...base, heartbeat, upload: { ...blank, timing: zero } } as AgentTraffic;
}

describe('分开核对三个请求队列', () => {
  it('只统计结束的等待，超时拿到名额不算处理，不重复累加拒绝数', () => {
    const w = mount(Panel, { props: { traffic: data() } });
    const row = w.findAll('dl')[1]!;
    expect(w.text()).toContain('排队预算为 2000 毫秒');
    expect(w.text()).toContain('处理结束含失败请求');
    expect(w.text()).not.toContain('最多排队');
    expect(row.text()).toContain('等待满 500 毫秒 3 / 5 次');
    expect(row.text()).toContain('最长等待 2270 毫秒');
    expect(row.text()).toContain('处理满 500 毫秒 4 / 41 次');
    expect(row.text()).toContain('最长处理 708 毫秒');
    expect(row.text()).toContain('拿到名额时已超时 1 次');
    expect(w.get('summary').text()).toContain('拒绝 5 个请求');
    expect(w.get('[data-testid="heartbeat-refusals"]').text()).toContain('拒绝心跳 5 次');
    expect(w.findAll('dl')[0]!.text()).toContain('尚无结束的等待');
    expect(w.findAll('dl')[0]!.text()).toContain('尚无结束的处理');
    expect(w.findAll('dl')[2]!.text()).not.toContain('满 500');
    expect(w.text()).not.toContain('0 / 0');
    w.unmount();
  });

  it('刷新到旧版或另一副本时不沿用上次的计时和拒绝', async () => {
    const w = mount(Panel, { props: { traffic: data() } });
    expect(w.text()).toContain('最长处理 708 毫秒');
    await w.setProps({ traffic: base });
    expect(w.text()).not.toContain('最长处理');
    expect(w.text()).toContain('未提供分段耗时');
    expect(w.get('summary').text()).toContain('拒绝 0 个请求');
    expect(w.find('[data-testid="heartbeat-refusals"]').exists()).toBe(false);
    w.unmount();
  });

  it.each([
    { wait_finished_total: 7 }, { handler_finished_total: -1 }, { wait_ge_500ms_total: 6 },
    { handler_max_ms: 499 }, { wait_max_ms: null }, { deadline_after_acquire_total: 3 },
    { handler_ge_500ms_total: 0 }, { handler_finished_total: 41.5 }, { wait_max_ms: '500' },
    { wait_max_ms: 1 }, { handler_finished_total: Number.MAX_SAFE_INTEGER + 1 },
  ])('计时与原始计数不符时保留拒绝明细并提示不能核对 %j', (overrides) => {
    const w = mount(Panel, { props: { traffic: data({ ...sample, ...overrides }) } });
    const row = w.findAll('dl')[1]!;
    expect(row.text()).toContain('分段耗时无法核对');
    expect(row.text()).toContain('超时 2，队满 3，取消 1');
    expect(row.text()).not.toContain('最长处理');
    expect(row.text()).not.toContain('满 500');
    w.unmount();
  });
});
