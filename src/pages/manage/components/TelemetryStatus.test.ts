import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TelemetryStatus } from '@/manage/api/incident';
import TelemetryPanel from './TelemetryStatus.vue';

const telemetry = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/incident', () => ({ dutyApi: { telemetry } }));

const at = '2026-12-27T11:00:00Z';
function sample(steps?: number[], held = true, failed = false): TelemetryStatus {
  return {
    export: { configured: false, state: 'disabled' },
    store: {
      storage: 'postgres', mode: 'rollup_guarded', raw_hours: 48, retention_hours: 720,
      rollup_5m_hours: 168, rollup_1h_hours: 720,
      last: {
        ended_at: at, cutoff: at, purged: 3, duration_ms: 54,
        held_back: held, failed, waiting_for_steps: steps,
      },
    },
  };
}

function render() {
  return mount(TelemetryPanel, { props: { project: 3 }, global: { stubs: { ElButton: { template: '<button><slot /></button>' } } } });
}

describe('历史清理的汇总保护', () => {
  beforeEach(() => telemetry.mockReset());

  it.each([
    [[3600], '等待 1 小时汇总'],
    [[300], '等待 5 分钟汇总'],
    [[3600, 300, 300], '等待 5 分钟、1 小时汇总'],
    [[12], '等待汇总'],
    [undefined, '等待汇总'],
  ] as const)('只显示未完成的档位 %j', async (steps, status) => {
    telemetry.mockResolvedValue(sample(steps && [...steps]));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[data-testid="retention-last"]').text()).toContain(status);
    expect(wrapper.text()).not.toContain('清理未完成');
    wrapper.unmount();
  });

  it('失败显示未完成，再刷新能清掉等待标志', async () => {
    telemetry.mockResolvedValueOnce(sample([3600], true, true)).mockResolvedValueOnce(sample([], false));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain('清理未完成');
    expect(wrapper.text()).toContain('等待 1 小时汇总');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('清理未完成');
    expect(wrapper.text()).not.toContain('等待');
    expect(wrapper.text()).toContain('3 行');
    wrapper.unmount();
  });

  it('刷新后区分内存压力与历史拒收，不把未确认批次算作补传成功', async () => {
    const ingest = {
      limit_bytes: 448 << 20, go_limit_bytes: 336 << 20, active_bytes: 396 << 20, reserved_bytes: 1024,
      refused: 9, last_refused: at, busy: true,
    };
    telemetry.mockResolvedValueOnce({ ...sample(), ingest })
      .mockResolvedValueOnce({ ...sample(), ingest: { ...ingest, active_bytes: undefined, busy: false } })
      .mockResolvedValueOnce(sample());
    const wrapper = render();
    await flushPromises();
    const panel = () => wrapper.get('[data-testid="ingest-memory"]').text();
    expect(panel()).toContain('396 MiB / 448 MiB');
    expect(panel()).toContain('336 MiB');
    expect(panel()).toContain('503');
    expect(panel()).toContain('拒收 9 批');
    expect(panel()).toContain('最近拒收');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(panel()).toContain('暂无读数');
    expect(panel()).not.toContain('503');
    expect(panel()).toContain('核对采集端补传结果');
    await wrapper.setProps({ project: 8 });
    await flushPromises();
    expect(wrapper.find('[data-testid="ingest-memory"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('区分 SQLite 排队、内部重试、拒收和实际补传，切项目不能残留', async () => {
    const values = sample();
    values.store.storage = 'sqlite';
    const writes = {
      waiting: 4, queued_total: 12, queue_timeouts_total: 0, retries_total: 5, recovered_total: 2, refused_total: 1, last_refusal: at,
    };
    telemetry.mockResolvedValueOnce({ ...values, sqlite_writes: writes })
      .mockResolvedValueOnce({ ...values, sqlite_writes: { ...writes, waiting: 0, queue_timeouts_total: 1, refused_total: 2 } })
      .mockResolvedValueOnce(values);
    const wrapper = render();
    await flushPromises();
    const panel = () => wrapper.get('[data-testid="ingest-sqlite"]').text();
    expect(panel()).toContain('当前排队 4 批');
    expect(panel()).toContain('启动以来排队 12 批');
    expect(panel()).toContain('重试 5 次');
    expect(panel()).toContain('重试后写入 2 批');
    expect(panel()).toContain('放弃写入 1 批');
    expect(panel()).toContain('最近一次');
    expect(wrapper.get('[data-testid="ingest-sqlite"] [role="status"] time').attributes('datetime')).toBe(at);
    expect(panel()).toContain('排队超时 0 批，写锁重试耗尽 1 批');
    expect(panel()).toContain('核对采集端补传');
    expect(panel()).toContain('原始数据和派生指标分开计数');
    expect(wrapper.find('[data-testid="ingest-memory"]').exists()).toBe(false);
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(panel()).toContain('当前排队 0 批');
    expect(panel()).toContain('放弃写入 2 批');
    expect(panel()).toContain('排队超时 1 批，写锁重试耗尽 1 批');
    expect(panel()).not.toContain('补传成功');
    await wrapper.setProps({ project: 12 });
    await flushPromises();
    expect(wrapper.find('[data-testid="ingest-sqlite"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('无锁争用时不显示历史拒收提示，非 SQLite 存储不显示写入排队', async () => {
    const values = sample();
    const writes = { waiting: 0, queued_total: 0, queue_timeouts_total: 0, retries_total: 0, recovered_total: 0, refused_total: 0 };
    telemetry.mockResolvedValueOnce({ ...values, store: { ...values.store, storage: 'sqlite' }, sqlite_writes: writes })
      .mockResolvedValueOnce({ ...values, sqlite_writes: writes });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[data-testid="ingest-sqlite"]').text()).toContain('放弃写入 0 批');
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('最近一次');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="ingest-sqlite"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('没有管理权限时不补出清理回执，切换项目后也不接受旧响应', async () => {
    let complete!: (data: TelemetryStatus) => void;
    const restricted = sample();
    delete restricted.store.last;
    telemetry.mockReturnValueOnce(new Promise((done) => { complete = done; })).mockResolvedValueOnce(restricted);
    const wrapper = render();
    await wrapper.setProps({ project: 9 });
    await flushPromises();
    complete(sample([3600]));
    await flushPromises();
    expect(wrapper.text()).toContain('48 小时');
    expect(wrapper.find('[data-testid="retention-last"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
