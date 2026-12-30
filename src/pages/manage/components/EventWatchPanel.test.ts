import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelemetryPanel from './TelemetryStatus.vue';

const { telemetry, eventReceipts } = vi.hoisted(() => ({ telemetry: vi.fn(), eventReceipts: vi.fn() }));
vi.mock('@/manage/api/incident', () => ({ dutyApi: { telemetry, eventReceipts } }));

const at = '2026-12-30T02:15:00Z';
const empty = { completed_total: 0, failed_total: 0, consecutive_failures: 0 };
const failure = { ...empty, failed_total: 2, consecutive_failures: 2, last_failure_at: at, last_failure_stage: 'enqueue' };
const success = { ...failure, completed_total: 1, consecutive_failures: 0, last_completed_at: '2026-12-30T02:17:00Z' };
const base = { export: { configured: false, state: 'disabled' }, store: { storage: 'postgres', mode: 'disabled' } };
const admin = { ...base, event_watch: { presence: success, tasks: failure } };
const panel = '[data-testid="event-watch"]';
const button = '[data-testid="open-event-receipts"]';
const row = '[data-testid="event-receipt-row"]';
const page = '[data-testid="event-receipts"]';
const record = {
  id: 31, project_id: 3, subscription_id: 5, event_type: 'agent.offline', status: 'pending',
  attempts: 1, last_status: 503, updated_at: at,
};
const ok = { ...record, status: 'delivered', delivered_at: at, last_status: 200 };

async function render(value: unknown = admin) {
  telemetry.mockResolvedValueOnce(value);
  const wrapper = mount(TelemetryPanel, {
    props: { project: 3 }, global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
  });
  await flushPromises();
  return wrapper;
}

describe('平台事件订阅', () => {
  beforeEach(() => {
    telemetry.mockReset();
    eventReceipts.mockReset();
  });

  it('此前失败、随后完成和连续失败分别展示，巡检完成不证明 Webhook 已确认', async () => {
    const wrapper = await render();
    const summary = wrapper.get(panel);
    expect(summary.text()).toContain('完成 1 轮 · 失败 2 轮');
    expect(summary.text()).toContain('连续失败 2 轮');
    expect(summary.text()).toContain('写入投递记录');
    expect(summary.findAll('[role="status"]')).toHaveLength(1);
    expect(summary.findAll('time')[0].attributes('datetime')).toBe(at);
    expect(summary.text()).toContain('接收端返回 2xx 才算确认');
    expect(wrapper.find(page).exists()).toBe(false);
    expect(eventReceipts).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('首次巡检前显示尚无结果，读取订阅失败保留阶段', async () => {
    const wrapper = await render({ ...base, event_watch: { presence: empty, tasks: { ...failure, last_failure_stage: 'subscriptions' } } });
    expect(wrapper.get(panel).text()).toContain('尚无巡检结果');
    expect(wrapper.get(panel).text()).toContain('读取订阅');
    wrapper.unmount();
  });

  it('旧服务和普通成员不显示全局状态，发起刷新时立即移除历史回执', async () => {
    const wrapper = await render();
    eventReceipts.mockResolvedValueOnce({ items: [ok] });
    await wrapper.get(button).trigger('click');
    await flushPromises();
    expect(wrapper.get(row).text()).toContain('已确认 2xx');
    telemetry.mockResolvedValueOnce(base);
    await wrapper.get('.head button').trigger('click');
    expect(wrapper.find(panel).exists()).toBe(false);
    await flushPromises();
    expect(wrapper.find(row).exists()).toBe(false);
    wrapper.unmount();
  });

  it('真实状态信息与请求错误信息隔离，展开确认回执后可以收起', async () => {
    eventReceipts.mockResolvedValueOnce({ items: [record, { ...ok, id: 4, payload: 'private', last_error: 'secret' }] });
    const wrapper = await render();
    await wrapper.get(button).trigger('click');
    await flushPromises();
    expect(eventReceipts).toHaveBeenCalledWith(3, { before: undefined, status: undefined });
    expect(wrapper.get(page).text()).toContain('最近 HTTP 503');
    expect(wrapper.get(page).text()).toContain('已确认 2xx');
    expect(wrapper.get(page).text()).not.toMatch(/private|secret|HTTP 200/);
    await wrapper.get(button).trigger('click');
    expect(wrapper.find(page).exists()).toBe(false);
    wrapper.unmount();
  });

  it('更早一页按游标查询，返回上一页和切换状态都重置边界', async () => {
    const list = Array.from({ length: 10 }, (_, i) => ({ ...record, id: 31 - i }));
    eventReceipts.mockResolvedValueOnce({ items: list, next_before: 22 }).mockResolvedValueOnce({ items: [{ ...record, id: 9 }] })
      .mockResolvedValueOnce({ items: list, next_before: 22 }).mockResolvedValueOnce({ items: [] });
    const wrapper = await render();
    await wrapper.get(button).trigger('click');
    await flushPromises();
    expect(wrapper.findAll(row)).toHaveLength(10);
    await wrapper.get(page).findAll('button').find((b) => b.text() === '更早记录')!.trigger('click');
    await flushPromises();
    expect(eventReceipts).toHaveBeenLastCalledWith(3, { before: 22, status: undefined });
    expect(wrapper.get(row).text()).toContain('#9');
    await wrapper.get(page).findAll('button').find((b) => b.text() === '上一页')!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll(row)).toHaveLength(10);
    await wrapper.get('[data-filter="dead"]').trigger('click');
    await flushPromises();
    expect(eventReceipts).toHaveBeenLastCalledWith(3, { before: undefined, status: 'dead' });
    expect(wrapper.get(page).text()).toContain('没有符合条件');
    wrapper.unmount();
  });

  it('切换项目以后迟到的响应不能恢复旧项目的内容', async () => {
    let done!: (result: unknown) => void;
    eventReceipts.mockImplementationOnce(() => new Promise((resolve) => { done = resolve; }));
    const wrapper = await render();
    await wrapper.get(button).trigger('click');
    telemetry.mockResolvedValueOnce(admin);
    await wrapper.setProps({ project: 9 });
    await flushPromises();
    done({ items: [record] });
    await flushPromises();
    expect(wrapper.find(page).exists()).toBe(false);
    expect(wrapper.text()).not.toContain('订阅 #5');
    wrapper.unmount();
  });

  it('快速筛选时拒绝已过期的结果，撤权后清除已显示的回执', async () => {
    let done!: (result: unknown) => void;
    eventReceipts.mockImplementationOnce(() => new Promise((resolve) => { done = resolve; }))
      .mockResolvedValueOnce({ items: [ok] }).mockRejectedValueOnce(new Error('private'));
    const wrapper = await render();
    await wrapper.get(button).trigger('click');
    await wrapper.get('[data-filter="delivered"]').trigger('click');
    await flushPromises();
    done({ items: [record] });
    await flushPromises();
    expect(wrapper.get(row).text()).toContain('已确认 2xx');
    await wrapper.get('[data-testid="refresh-receipts"]').trigger('click');
    await flushPromises();
    expect(wrapper.find(row).exists()).toBe(false);
    expect(wrapper.get(page).text()).toContain('回执无法核实');
    expect(wrapper.get(page).text()).not.toContain('private');
    wrapper.unmount();
  });

  it.each([
    { ...failure, consecutive_failures: 3 }, { ...success, last_completed_at: '??' },
    { ...failure, failed_total: -1 }, { ...failure, last_failure_stage: 'private' }, undefined,
  ])('异常巡检计数不能被当作正常 %j', async (bad) => {
    const wrapper = await render({ ...base, event_watch: { presence: empty, tasks: bad } });
    expect(wrapper.get(panel).text()).toContain('无法核实巡检状态');
    expect(wrapper.get(panel).text()).not.toContain('private');
    wrapper.unmount();
  });

  it.each([
    { items: [{ ...record, project_id: 4 }] }, { items: [record, record] },
    { items: [ok], next_before: 12 }, { items: [{ ...ok, last_status: 502 }] },
    { items: [{ ...ok, delivered_at: undefined }] }, { items: [{ ...record, event_type: 'private' }] },
    { items: [{ ...record, attempts: -1 }] }, { items: [{ ...record, status: 'delivered' }] },
  ])('跨项目、重复或矛盾的投递记录不展示 %j', async (response) => {
    eventReceipts.mockResolvedValueOnce(response);
    const wrapper = await render();
    await wrapper.get(button).trigger('click');
    await flushPromises();
    expect(wrapper.find(row).exists()).toBe(false);
    expect(wrapper.get(page).text()).toContain('回执无法核实');
    wrapper.unmount();
  });
});
