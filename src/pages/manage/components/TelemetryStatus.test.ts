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

  it('写入失败为尝试数，只有返回管理员统计时显示，切换项目立即移除', async () => {
    const report = sample();
    report.histogram_writes = {
      accepted_total: 8, duplicate_total: 3, failed_total: 2, rollups_enabled: true, last_failure: at,
    };
    telemetry.mockResolvedValueOnce(report).mockResolvedValueOnce(sample());
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="histogram-writes"]');
    expect(panel.text()).toContain('本副本启动以来');
    expect(panel.text()).toContain('已启用分层汇总');
    expect(panel.text()).toContain('新写入 8 批');
    expect(panel.text()).toContain('重复 3 批');
    expect(panel.text()).toContain('写入失败 2 次');
    expect(panel.get('[role="status"]').text()).toContain('包含后续已补传');
    expect(panel.get('time').attributes('datetime')).toBe(at);
    await wrapper.setProps({ project: 2 });
    await flushPromises();
    expect(wrapper.find('[data-testid="histogram-writes"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('汇总关闭时说明仍有原始分布，未失败不提示补传', async () => {
    const report = sample();
    report.histogram_writes = { accepted_total: 2, duplicate_total: 0, failed_total: 0, rollups_enabled: false };
    telemetry.mockResolvedValue(report);
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="histogram-writes"]');
    expect(panel.text()).toContain('仅写原始分布');
    expect(panel.find('[role="status"]').exists()).toBe(false);
    wrapper.unmount();
  });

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
      limit_bytes: 448 * 1024 * 1024, go_limit_bytes: 336 * 1024 * 1024, active_bytes: 396 * 1024 * 1024, reserved_bytes: 1024,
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

  it('按副本区分已核对批次、补传和实际避免重复写入的样本，刷新后清空旧计数', async () => {
    const report = sample();
    report.host_replay = {
      checked_batches_total: 18, replayed_batches_total: 2, deduplicated_samples_total: 42,
      last_replay: at, receipt_limit: 16, receipt_hours: 24,
    };
    telemetry.mockResolvedValueOnce(report).mockResolvedValueOnce(sample());
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="host-replay"]');
    expect(panel.text()).toContain('本副本启动以来');
    expect(panel.text()).toContain('核对上报 18 批');
    expect(panel.text()).toContain('含重复样本 2 批');
    expect(panel.text()).toContain('避免重复写入 42 条');
    expect(panel.get('time').attributes('datetime')).toBe(at);
    expect(panel.text()).toContain('最近 16 批');
    expect(panel.text()).toContain('有效期 24 小时');
    expect(panel.text()).toContain('仍需核对缺测时段');
    expect(panel.text()).not.toContain('ClickHouse');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="host-replay"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('区分近期追加和早期整批回执，刷新到旧副本时清掉额外提示', async () => {
    const recent = {
      checked_batches_total: 38, replayed_batches_total: 18, deduplicated_samples_total: 378,
      receipt_limit: 16, receipt_hours: 24,
    };
    const extended = {
      ...recent, archive_buckets: 256, archive_per_bucket: 384, archive_hits_total: 2, archive_evictions_total: 1,
    };
    telemetry.mockResolvedValueOnce({ ...sample(), host_replay: extended })
      .mockResolvedValueOnce({ ...sample(), host_replay: { ...extended, archive_hits_total: 0, archive_evictions_total: 0 } })
      .mockResolvedValueOnce({ ...sample(), host_replay: recent });
    const wrapper = render();
    await flushPromises();
    const panel = () => wrapper.get('[data-testid="host-replay"]');
    expect(panel().text()).toContain('其中 2 批由早期整批回执识别');
    expect(panel().text()).toContain('最近 16 批支持在原批次后追加新样本');
    expect(panel().text()).toContain('更早的批次须整批重放');
    expect(panel().text()).toContain('分 256 组，每组最多 384 批');
    expect(panel().get('[role="status"]').text()).toContain('提前淘汰 1 条回执');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(panel().text()).toContain('其中 0 批');
    expect(panel().find('[role="status"]').exists()).toBe(false);
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(panel().text()).not.toContain('早期整批');
    expect(panel().text()).toContain('最多保留最近 16 批');
    wrapper.unmount();
  });

  it('ClickHouse 分开提交的边界可见，无重复时不填入最近匹配时间', async () => {
    const report = sample();
    report.store.storage = 'clickhouse';
    report.host_replay = {
      checked_batches_total: 3, replayed_batches_total: 0, deduplicated_samples_total: 0,
      receipt_limit: 16, receipt_hours: 24,
    };
    telemetry.mockResolvedValueOnce(report);
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="host-replay"]');
    expect(panel.text()).toContain('ClickHouse 和回执库分开提交');
    expect(panel.text()).not.toContain('最近匹配');
    expect(panel.find('time').exists()).toBe(false);
    await wrapper.setProps({ project: 0 });
    expect(wrapper.find('[data-testid="host-replay"]').exists()).toBe(false);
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

  it.each([
    [4, 0, 4], [0, 3, 3], [2, 1, 3], [0, 0, 0],
  ])('本副本心跳超时 %i、队满 %i 时累计拒绝 %i 次，取消与指标上报不并入', async (timeout, full, refused) => {
    const lane = {
      limit: 4, active: 0, queue_limit: 32, waiting: 0, queued_total: 9, resumed_total: 8,
      timeouts_total: 0, full_total: 0, canceled_total: 1,
    };
    const traffic = {
      open_limit: 20, open: 12, in_use: 7, pool_waits_total: 19, pool_wait_ms_total: 1300, queue_timeout_ms: 2000,
      upload: { ...lane, full_total: 9 }, heartbeat: { ...lane, timeouts_total: timeout, full_total: full, last_refusal: at },
      task_pull: { ...lane, full_total: 1 },
    };
    const data = sample([], false);
    telemetry.mockResolvedValueOnce({ ...data, agent_traffic: traffic }).mockResolvedValueOnce(data);
    const wrapper = render();
    await flushPromises();
    const note = wrapper.find('[data-testid="heartbeat-refusals"]');
    expect(note.exists()).toBe(Boolean(refused));
    if (refused) {
      expect(note.text()).toContain(`本副本启动以来拒绝心跳 ${refused} 次`);
      expect(note.text()).toContain('无法定位具体节点');
      expect(note.text()).toContain('核对');
      expect(note.get('time').attributes('datetime')).toBe(at);
      expect(note.element.closest('details')).toBeNull();
    }
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="heartbeat-refusals"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('按请求类型分开显示当前等待、启动以来的拒绝和取消，刷新后按新权限清除', async () => {
    const lane = {
      limit: 4, active: 0, queue_limit: 32, waiting: 0, queued_total: 3, resumed_total: 2,
      timeouts_total: 0, full_total: 0, canceled_total: 1,
    };
    const traffic = {
      open_limit: 20, open: 12, in_use: 7, pool_waits_total: 19, pool_wait_ms_total: 1300, queue_timeout_ms: 2000,
      upload: { ...lane, active: 4, queued_total: 10, waiting: 2, timeouts_total: 3, full_total: 2, last_refusal: at },
      heartbeat: { ...lane, active: 1 }, task_pull: { ...lane, full_total: 1 },
    };
    const data = sample([], false);
    telemetry.mockResolvedValueOnce({ ...data, agent_traffic: traffic })
      .mockResolvedValueOnce({ ...data, agent_traffic: { ...traffic, upload: { ...traffic.upload, waiting: 0 } } })
      .mockResolvedValueOnce(data);
    const wrapper = render();
    await flushPromises();
    const panel = () => wrapper.get('[data-testid="agent-traffic"]');
    expect(panel().text()).toContain('数据库连接使用 7 / 20');
    expect(panel().text()).toContain('处理中 4 / 4');
    expect(panel().get('[role="status"]').text()).toContain('有 2 个请求');
    expect(panel().get('summary').text()).toContain('启动以来拒绝 6 个请求');
    expect(panel().get('time').attributes('datetime')).toBe(at);
    expect(panel().findAll('dt').map((x) => x.text())).toEqual(['指标与插件上报', '节点心跳', '运维任务拉取']);
    expect(panel().text()).toContain('累计等待 19 次，共 1300 毫秒');
    expect(panel().text()).toContain('超时 3，队满 2，取消 1');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(panel().find('[role="status"]').exists()).toBe(false);
    expect(panel().get('summary').text()).toContain('启动以来拒绝 6 个请求');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="agent-traffic"]').exists()).toBe(false);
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

describe('指标汇总的本副本巡检', () => {
  beforeEach(() => telemetry.mockReset());

  const role = {
    mode: 'lease', active: true, running: false,
    completed_total: 3, failed_total: 1, interrupted_total: 0,
    last: { outcome: 'failed', ended_at: at, duration_ms: 17, failed_stages: ['aggregate_300', 'purge_3600'] },
  } as const;

  it('汇总和清理故障分开说明，恢复后保留失败次数', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), rollup_worker: role })
      .mockResolvedValueOnce({ ...sample(), rollup_worker: {
        ...role, completed_total: 4, last: { ...role.last, outcome: 'completed', failed_stages: undefined },
      } });
    const w = render();
    await flushPromises();
    const box = () => w.get('[data-testid="rollup-worker"]');
    expect(box().text()).toContain('租约协调');
    expect(box().get('time').attributes('datetime')).toBe(at);
    expect(box().text()).toContain('最近一次巡检失败');
    expect(box().text()).toContain('5 分钟汇总、小时汇总清理');
    expect(box().text()).toContain('17 ms');
    await w.get('button').trigger('click');
    await flushPromises();
    expect(box().text()).toContain('失败 1 次');
    expect(box().text()).toContain('最近一次巡检完成');
    expect(box().text()).toContain('历史数据覆盖范围仍需');
    expect(box().text()).not.toContain('数据库日志');
  });

  it('切换副本不把未执行误读为集群无数据', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), rollup_worker: { ...role, running: true } })
      .mockResolvedValueOnce({ ...sample(), rollup_worker: {
        ...role, active: false, last: undefined, failed_total: 0, completed_total: 0,
      } });
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('正在巡检');
    await w.get('button').trigger('click');
    await flushPromises();
    const box = w.get('[data-testid="rollup-worker"]');
    expect(box.text()).toContain('当前未执行');
    expect(box.text()).toContain('其他副本可能正在执行');
    expect(box.text()).toContain('尚无巡检结果');
    expect(box.text()).not.toContain('17 ms');
  });

  it('停机或失去租约时单列中断，不宣称完成', async () => {
    telemetry.mockResolvedValue({ ...sample(), rollup_worker: {
      ...role, active: false, interrupted_total: 1, last: { ...role.last, outcome: 'interrupted', failed_stages: undefined },
    } });
    const w = render();
    await flushPromises();
    const box = w.get('[data-testid="rollup-worker"]');
    expect(box.text()).toContain('最近一次巡检中断');
    expect(box.text()).toContain('请检查任务接管');
    expect(box.text()).not.toContain('巡检已完成');
  });

  it.each([
    ['per_replica', '协调已关闭'], ['clickhouse', 'ClickHouse 处理长时间窗'],
    ['stopped', '巡检已停止'], ['starting', '等待启动'],
  ])('分开标注运行模式 %s', async (mode, text) => {
    telemetry.mockResolvedValue({ ...sample(), rollup_worker: {
      mode, active: mode === 'per_replica', running: false, failed_total: 0, completed_total: 0, interrupted_total: 0,
    } });
    const w = render();
    await flushPromises();
    expect(w.get('[data-testid="rollup-worker"]').text()).toContain(text);
  });

  it.each([
    { mode: 'private' }, { completed_total: -1 }, { interrupted_total: 0.5 }, { active: false, running: true },
    { last: null }, { last: { ...role.last, outcome: 'completed' } }, { failed_total: 0 },
    { last: { ...role.last, ended_at: 'bad' } }, { last: { ...role.last, failed_stages: ['private'] } },
    { last: { ...role.last, failed_stages: ['aggregate_300', 'aggregate_300'] } },
  ])('拒绝矛盾读数和未知文本，仅保留独立的存储状态 %j', async (change) => {
    telemetry.mockResolvedValueOnce({ ...sample(), rollup_worker: { ...role, ...change } });
    const w = render();
    await flushPromises();
    const box = w.get('[data-testid="rollup-worker"]');
    expect(box.text()).toContain('无法核实');
    expect(box.text()).not.toContain('private');
    expect(box.text()).not.toContain('最近一次巡检');
    expect(w.text()).toContain('原始样本保留目标');
    w.unmount();
  });

  it('没有超管块、旧服务或撤权后清除上一条巡检结果', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), rollup_worker: role }).mockResolvedValueOnce(sample())
      .mockResolvedValueOnce({ ...sample(), rollup_worker: role }).mockRejectedValueOnce(new Error('403'));
    const w = render();
    const verify = async (shown: boolean) => {
      await flushPromises();
      expect(w.find('[data-testid="rollup-worker"]').exists()).toBe(shown);
    };
    const refresh = async (shown: boolean) => {
      await w.get('button').trigger('click');
      await verify(shown);
    };
    await verify(true);
    await refresh(false);
    await refresh(true);
    await refresh(false);
    expect(telemetry).toHaveBeenCalledTimes(4);
    expect(w.text()).toContain('状态获取失败');
    expect(w.text()).not.toContain('17 ms');
  });
});

describe('运维任务拉取统计', () => {
  beforeEach(() => telemetry.mockReset());
  const counts = { no_pending_total: 57, pending_empty_total: 1, with_tasks_total: 2, targets_total: 3 };
  const panel = '[data-testid="ops-pull-counts"]';

  it('区分未发现待办、返回非空列表与查到待办后返回空列表', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), ops_pull: counts });
    const wrapper = render();
    await flushPromises();
    const section = wrapper.get(panel);
    expect(section.text()).toContain('本副本启动以来 · 全部项目');
    expect(section.text()).toContain('没有待办 57 次');
    expect(section.text()).toContain('返回任务 2 次');
    expect(section.text()).toContain('共返回 3 个目标');
    expect(section.get('[data-testid="ops-pull-changed"]').text()).toContain('1 次返回空列表');
    expect(section.text()).toContain('任务回执');
    wrapper.unmount();
  });

  it('新进程计数均可为零，刷新后不残留前一副本的提示', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), ops_pull: counts })
      .mockResolvedValueOnce({ ...sample(), ops_pull: { no_pending_total: 0, pending_empty_total: 0, with_tasks_total: 0, targets_total: 0 } });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(panel).text()).toContain('57');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.get(panel).text()).toContain('没有待办 0 次');
    expect(wrapper.get(panel).text()).not.toContain('57');
    expect(wrapper.find('[data-testid="ops-pull-changed"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('切项目、低权限和旧版响应都不能保留上一副本的全局计数', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), ops_pull: counts }).mockResolvedValueOnce(sample());
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(panel).text()).toContain('57');
    await wrapper.setProps({ project: 4 });
    expect(wrapper.find(panel).exists()).toBe(false);
    await flushPromises();
    expect(wrapper.find(panel).exists()).toBe(false);
    wrapper.unmount();
  });

  it.each([
    { pending_empty_total: -1 },
    { with_tasks_total: 4 },
    { with_tasks_total: 0 },
    { no_pending_total: Number.MAX_SAFE_INTEGER + 1 },
    { targets_total: undefined },
  ])('不完整或矛盾的计数不能显示为正常 %j', async (bad) => {
    telemetry.mockResolvedValueOnce({ ...sample(), ops_pull: { ...counts, ...bad } });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get(panel).get('[role="status"]').text()).toContain('无法核实');
    expect(wrapper.get(panel).findAll('b')).toHaveLength(0);
    wrapper.unmount();
  });
});

const auditCounts = {
  submitted_total: 20, confirmed_total: 16, pending: 4,
  queue_depth: 1, queue_capacity: 8192, http_dropped_total: 0,
  write_errors_total: 1, deferred_total: 3, retry_pending: 3, recovered_total: 0,
  unconfirmed_total: 0, retry_overflow_total: 0, last_error_at: at, last_error_kind: 'timeout',
};

describe('本副本审计写入', () => {
  beforeEach(() => telemetry.mockReset());

  it('重试中、已补回和普通在途分开呈现，刷新不把尝试次数折算成丢失条数', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), audit_writes: auditCounts })
      .mockResolvedValueOnce({ ...sample(), audit_writes: {
        ...auditCounts, retry_pending: 0, recovered_total: 3, confirmed_total: 19,
        pending: 1, write_errors_total: 2, last_error_kind: 'unknown-sensitive-reason',
      } });
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="audit-writes"]');
    expect(panel.text()).toContain('本副本启动以来');
    expect(panel.text()).toContain('全部项目');
    expect(panel.text()).toContain('待确认 4 条');
    expect(panel.get('[role="status"]').text()).toContain('重试中 3 条');
    expect(panel.text()).toContain('队列 1 / 8192');
    expect(panel.text()).toContain('写入超时');
    expect(panel.text()).not.toContain('需要核对');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    const fresh = wrapper.get('[data-testid="audit-writes"]');
    expect(fresh.text()).toContain('已补回 3 条');
    expect(fresh.text()).toContain('写入失败 2 次');
    expect(fresh.text()).toContain('待确认 1 条');
    expect(fresh.text()).not.toContain('unknown-sensitive-reason');
    expect(fresh.text()).not.toContain('重试中');
    expect(fresh.find('[role="status"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('初次入队失败与重试结束仍未确认分别提示，重试队列溢出只计一次', async () => {
    telemetry.mockResolvedValue({ ...sample(), audit_writes: {
      ...auditCounts, submitted_total: 26, http_dropped_total: 2,
      deferred_total: 7, unconfirmed_total: 4, retry_overflow_total: 1, write_errors_total: 6,
      last_unconfirmed_at: at, last_drop_at: at,
    } });
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="audit-writes"]');
    expect(panel.text()).toContain('队列满丢弃 2 条');
    expect(panel.text()).toContain('未确认 4 条');
    expect(panel.text()).toContain('其中 1 条未取得重试名额');
    expect(panel.text()).toContain('重试中 3 条');
    expect(panel.text()).toContain('请求编号');
    expect(panel.text()).toContain('无需重做业务操作');
    expect(panel.text()).not.toContain('丢失 4');
    expect(panel.findAll('time')).toHaveLength(3);
    wrapper.unmount();
  });

  it('无写入时不推断投递成功，旧版本、非管理员和项目切换不残留统计', async () => {
    telemetry.mockResolvedValueOnce({ ...sample(), audit_writes: {
      ...auditCounts, submitted_total: 0, confirmed_total: 0, pending: 0, queue_depth: 0,
      deferred_total: 0, retry_pending: 0, write_errors_total: 0, last_error_at: undefined,
    } }).mockResolvedValueOnce(sample()).mockRejectedValueOnce(new Error('denied'));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[data-testid="audit-writes"]').text()).toContain('暂无审计写入');
    await wrapper.setProps({ project: 7 });
    expect(wrapper.find('[data-testid="audit-writes"]').exists()).toBe(false);
    await flushPromises();
    expect(wrapper.find('[data-testid="audit-writes"]').exists()).toBe(false);
    await wrapper.setProps({ project: 8 });
    await flushPromises();
    expect(wrapper.find('[data-testid="audit-writes"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it.each([
    { submitted_total: 19 }, { confirmed_total: Number.NaN }, { retry_pending: 5 },
    { deferred_total: 2 }, { queue_depth: 8 }, { queue_capacity: 0 }, { retry_overflow_total: 1 },
    { pending: -1 }, { http_dropped_total: 1.5 }, { write_errors_total: Number.MAX_SAFE_INTEGER + 1 },
    { last_error_at: 'invalid-time' }, { write_errors_total: 0 }, { write_errors_total: undefined },
  ])('对不完整或不自洽的计数只提示重新查询 %j', async (delta) => {
    telemetry.mockResolvedValue({ ...sample(), audit_writes: { ...auditCounts, ...delta } });
    const wrapper = render();
    await flushPromises();
    const panel = wrapper.get('[data-testid="audit-writes"]');
    expect(panel.get('[role="status"]').text()).toContain('无法核实');
    expect(panel.text()).not.toContain('已确认');
    expect(panel.text()).not.toContain('NaN');
    wrapper.unmount();
  });
});
