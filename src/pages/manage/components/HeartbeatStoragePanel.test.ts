import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelemetryPanel from './TelemetryStatus.vue';

const telemetry = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/incident', () => ({ dutyApi: { telemetry } }));
const at = '2026-12-27T11:00:00.456789Z';
const counts = {
  completed_total: 43, written_total: 12, direct_total: 5, reused_total: 20,
  superseded_total: 3, equivalent_total: 2, rejected_total: 2, unconfirmed_total: 4, last_unconfirmed_at: at,
};
const basic = { store: { storage: 'postgres' }, export: { state: 'disabled' } };
const section = '[data-testid="heartbeat-storage"]';
const warning = '[data-testid="heartbeat-unconfirmed"]';
const invalid = '[data-testid="heartbeat-invalid"]';
function render() {
  return mount(TelemetryPanel, { props: { project: 3 }, global: { stubs: { ElButton: { template: '<button><slot /></button>' } } } });
}
function reply(data: unknown) {
  telemetry.mockResolvedValueOnce({ ...basic, heartbeat_storage: data });
}

describe('本副本心跳写入', () => {
  beforeEach(() => telemetry.mockReset());

  it('统计六类互斥结果，直接写入计入已写入，未确认保留时间与查证提示', async () => {
    reply(counts);
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get(section);
    expect(panel.find(invalid).exists()).toBe(false);
    [
      '本副本心跳写入', '处理 43 次', '已写入 12', '复用快照 20', '未确认 4', '已有更晚心跳 3',
      '同一时刻已存相同值 2', '节点已禁用或不存在 2', '其中 5 次', '全部项目', '鉴权', '排队',
    ].forEach((text) => expect(panel.text()).toContain(text));
    expect(panel.get('time').attributes('datetime')).toBe(at);
    expect(panel.get(warning).text()).toContain('重试');
    expect(panel.get(warning).text()).toContain('不确定');
  });

  it('无心跳的副本显示真实的零，旧接口或普通成员没有区块', async () => {
    reply({
      completed_total: 0, written_total: 0, direct_total: 0, reused_total: 0, superseded_total: 0,
      equivalent_total: 0, rejected_total: 0, unconfirmed_total: 0,
    });
    telemetry.mockResolvedValueOnce(basic);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(section).text()).toContain('处理 0 次');
    expect(wrapper.find(warning).exists()).toBe(false);
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find(section).exists()).toBe(false);
  });

  it('切项目清空在途的旧数据，晚到的管理员计数也不能覆盖新结果', async () => {
    let release!: (data: unknown) => void;
    reply(counts);
    telemetry.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    telemetry.mockResolvedValueOnce(basic);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find(section).exists()).toBe(true);
    await wrapper.setProps({ project: 5 });
    expect(wrapper.find(section).exists()).toBe(false);
    await wrapper.setProps({ project: 6 });
    await flushPromises();
    release({ ...basic, heartbeat_storage: counts });
    await flushPromises();
    expect(wrapper.find(section).exists()).toBe(false);
  });

  it.each([
    { completed_total: 48 }, { written_total: 11 }, { direct_total: 13 }, { reused_total: -1 },
    { direct_total: 1.5 }, { rejected_total: '2' }, { superseded_total: NaN },
    { equivalent_total: undefined }, { unconfirmed_total: Number.MAX_SAFE_INTEGER + 1 },
    { last_unconfirmed_at: '2026-02-30T00:00:00Z' }, { last_unconfirmed_at: 'broken' }, { last_unconfirmed_at: undefined },
    { unconfirmed_total: 0, completed_total: 39 },
  ])('不显示矛盾的计数或时间 %o', async (patch) => {
    reply({ ...counts, ...patch });
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get(section);
    expect(panel.get(invalid).text()).toContain('统计不完整');
    expect(panel.find(warning).exists()).toBe(false);
    expect(panel.text()).not.toMatch(/NaN|undefined|已写入|处理 43|broken/);
  });
});
