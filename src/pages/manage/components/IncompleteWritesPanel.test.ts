import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelemetryStatus from './TelemetryStatus.vue';

const telemetry = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/incident', () => ({ dutyApi: { telemetry } }));

const at = '2026-12-30T15:13:04.123456Z';
const data = {
  total: 15, metric_batches_total: 5, plugin_batches_total: 4, receipts_total: 3,
  histograms_total: 2, kernel_events_total: 1, last_detected_at: at,
};
const empty = {
  total: 0, metric_batches_total: 0, plugin_batches_total: 0, receipts_total: 0,
  histograms_total: 0, kernel_events_total: 0,
};
const member = { store: { storage: 'postgres' }, export: { state: 'disabled' } };
const match = '[data-testid="incomplete-writes"]';
const invalid = '[data-testid="incomplete-writes-invalid"]';

function render() {
  return mount(TelemetryStatus, { props: { project: 3 }, global: { stubs: { ElButton: { template: '<button><slot /></button>' } } } });
}
const respond = (value: unknown) => telemetry.mockResolvedValueOnce({ ...member, incomplete_writes: value });
beforeEach(() => telemetry.mockReset());

describe('数据库写入数量核对', () => {
  it('只在发现差额时列出五类异常和最近时间，明确标注作用范围', async () => {
    respond(data);
    const wrapper = render();
    await flushPromises();
    const region = wrapper.get(match);
    expect(region.attributes('role')).toBe('status');
    expect(region.get('time').attributes('datetime')).toBe(at);
    expect(region.get('summary').text()).toContain('核对');
    for (const fragment of ['15 次', '本副本', '全部项目', '指标 5', '插件 4', '回执 3', '直方图 2', '内核事件 1']) {
      expect(region.text()).toContain(fragment);
    }
    expect(region.text()).toContain('明确拒收');
    expect(region.text()).toContain('提交结果未知');
    expect(region.find('button').exists()).toBe(false);
  });

  it('重启后计数归零时移除旧异常', async () => {
    respond(data);
    respond(empty);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(true);
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(false);
    expect(wrapper.find(invalid).exists()).toBe(false);
  });

  it('成员或老服务没有字段时不显示副本数据', async () => {
    respond(data);
    telemetry.mockResolvedValueOnce(member);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(true);
    await wrapper.setProps({ project: 4 });
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(false);
    expect(wrapper.find(invalid).exists()).toBe(false);
  });

  it('切换项目后管理员的旧响应不得回填', async () => {
    let finish!: (value: unknown) => void;
    respond(data);
    telemetry.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    telemetry.mockResolvedValueOnce(member);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(true);
    await wrapper.setProps({ project: 4 });
    expect(wrapper.find(match).exists()).toBe(false);
    await wrapper.setProps({ project: 5 });
    finish({ ...member, incomplete_writes: data });
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(false);
  });

  it.each([
    { total: 14 }, { total: '15' }, { metric_batches_total: -1, total: 9 },
    { plugin_batches_total: 0.25 }, { receipts_total: undefined }, { histograms_total: null },
    { total: Number.MAX_SAFE_INTEGER + 1 }, { kernel_events_total: true },
    { last_detected_at: undefined }, { last_detected_at: '2026-02-30T10:00:00Z' },
    { last_detected_at: '2026-12-30' }, { last_detected_at: 1 }, { ...empty, last_detected_at: at },
  ])('拒绝不一致的统计 %#', async (bad) => {
    respond({ ...data, ...bad });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find(match).exists()).toBe(false);
    expect(wrapper.get(invalid).text()).toContain('刷新');
  });
});
