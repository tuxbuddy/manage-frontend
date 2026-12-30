import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelemetryStatus from './TelemetryStatus.vue';

const telemetry = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/incident', () => ({ dutyApi: { telemetry } }));

const stats = {
  stored_batches_total: 12,
  replayed_batches_total: 2,
  deduplicated_rows_total: 6,
  conflicts_total: 1,
  unmarked_batches_total: 3,
  evictions_total: 4,
  external_unconfirmed_total: 2,
  external_reconciled_total: 1,
  external_unavailable_total: 3,
  projection_failures_total: 1,
  receipt_limit: 64,
  receipt_seconds: 600,
};
const base = { store: { storage: 'postgres' }, export: { state: 'disabled' } };
const region = '[data-testid="plugin-uploads"]';
const invalid = '[data-testid="plugin-uploads-invalid"]';
const render = () => mount(TelemetryStatus, {
  props: { project: 3 },
  global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
});
const respond = (value: unknown) => telemetry.mockResolvedValueOnce({ ...base, plugin_uploads: value });
beforeEach(() => telemetry.mockReset());

describe('插件上报的原始记录与派生指标', () => {
  it('按副本显示去重和保护范围，保留异常与跨库限制', async () => {
    respond(stats);
    const wrapper = render();
    await flushPromises();
    const part = wrapper.get(region);
    [
      '本副本', '全部项目', '首次写入 12 批', '重试命中 2 批', '避免重复写入 6 行', '未带编号 3 批',
      '编号冲突 1 次', '提前淘汰 4 条', '最近 64 批', '600 秒', '派生指标写入失败 1 次',
      '跨库结果待核对 2 次', '核对后确认 1 批', '跨库上报不可用 3 次', '保留原编号', '不会再次写入', 'ClickHouse', '原始行', '重新发送',
    ].forEach((text) => expect(part.text()).toContain(text));
    expect(part.get('summary').text()).toContain('核对');
    expect(part.find('button').exists()).toBe(false);
  });

  it('仅有健康读数时保留限制说明，无告警', async () => {
    respond({ ...stats, conflicts_total: 0, external_unconfirmed_total: 0, external_unavailable_total: 0, projection_failures_total: 0 });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(region).text()).toContain('重试命中 2 批');
    expect(wrapper.get(region).find('[role="status"]').exists()).toBe(false);
  });

  it.each([
    { ...stats, receipt_limit: 0 }, { ...stats, receipt_seconds: -1 },
    { ...stats, replayed_batches_total: 7 }, { ...stats, replayed_batches_total: 0 },
    { ...stats, evictions_total: 17 }, { ...stats, external_unconfirmed_total: Number.MAX_SAFE_INTEGER + 1 },
    { ...stats, stored_batches_total: '12' }, { ...stats, conflicts_total: null },
    { ...stats, deduplicated_rows_total: 1.2 }, {},
    { ...stats, external_reconciled_total: 3 }, { ...stats, external_unavailable_total: -1 },
    { ...stats, external_reconciled_total: null },
  ])('关键计数缺失或异常时隐藏数字 %#', async (row) => {
    respond(row);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(invalid).attributes('role')).toBe('status');
    expect(wrapper.find(region).exists()).toBe(false);
  });

  it('重启后仍能核对其他副本留下的待确认回执', async () => {
    respond({
      ...stats, stored_batches_total: 0, evictions_total: 0, external_unconfirmed_total: 0,
      external_unavailable_total: 0, projection_failures_total: 0, conflicts_total: 0,
    });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(region).text()).toContain('核对后确认 1 批');
    expect(wrapper.get(region).find('[role="status"]').exists()).toBe(false);
  });

  it('切换到无读数的账号或旧服务后不保留原计数', async () => {
    respond(stats);
    telemetry.mockResolvedValueOnce(base);
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find(region).exists()).toBe(true);
    await wrapper.setProps({ project: 9 });
    await flushPromises();
    expect(wrapper.find(region).exists()).toBe(false);
    expect(wrapper.find(invalid).exists()).toBe(false);
  });

  it('撤权后返回的旧响应不能重新显示统计', async () => {
    let done!: (value: unknown) => void;
    telemetry.mockReturnValueOnce(new Promise((resolve) => { done = resolve; }));
    telemetry.mockRejectedValueOnce(new Error('forbidden'));
    const wrapper = render();
    await wrapper.setProps({ project: 5 });
    await flushPromises();
    done({ ...base, plugin_uploads: stats });
    await flushPromises();
    expect(wrapper.find(region).exists()).toBe(false);
    expect(wrapper.text()).not.toContain('首次写入');
  });
});
