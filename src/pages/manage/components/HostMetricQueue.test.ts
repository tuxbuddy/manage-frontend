import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeStatus } from '@/manage/api/instances';
import { formatTime } from '@/manage/format';
import HostMetricQueue from './HostMetricQueue.vue';
import { readHostQueue } from '../utils/host-metric-queue';

const runtimeStatus = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/instances', () => ({ instanceApi: { runtimeStatus } }));

const base = {
  mechanism: 'host_metrics', storage: 'disk',
  limit_entries: 25, limit_bytes: 16777216, retain_sec: 86400, used_entries: 0, used_bytes: 0,
  degraded: false, watermark: false, dropped_total: 0, evicted_total: 0,
};
const pending = { ...base, used_entries: 21, used_bytes: 2048, oldest_at: 1798432535, last_ack_at: 1798432497, watermark: true };

function state(overrides: Partial<AgentRuntimeStatus> = {}): AgentRuntimeStatus {
  return {
    agent_id: 7, project_id: 3, online: 'online', last_heartbeat_at: 1798432550, heartbeat_age_sec: 12,
    persistence_stats: [{ mechanism: 'report_spool', used_entries: 992 }, pending],
    ...overrides,
  };
}

function render(projectId = 3, agentId = 7) {
  return mount(HostMetricQueue, {
    props: { projectId, agentId, revision: 1 },
    global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
  });
}

describe('主机指标心跳快照', () => {
  beforeEach(() => runtimeStatus.mockReset());

  it('只读取选中节点的主机样本，区分高水位、未确认和已确认', async () => {
    runtimeStatus.mockResolvedValueOnce(state()).mockResolvedValueOnce(state({
      persistence_stats: [{ ...base, replayed_total: 21, last_ack_at: 1798432541 }],
    }));
    const w = render();
    await flushPromises();
    expect(runtimeStatus).toHaveBeenCalledWith(7);
    expect(w.text()).not.toContain('992');
    expect(w.text()).toContain('磁盘队列');
    expect(w.text()).toContain('21 / 25 条');
    expect(w.text()).toContain('2.0 KiB / 16.0 MiB');
    expect(w.text()).toContain('保留 24h');
    expect(w.text()).toContain(formatTime(pending.oldest_at));
    expect(w.text()).toContain(formatTime(pending.last_ack_at));
    expect(w.text()).toContain('已达容量告警水位');
    expect(w.text()).toContain('补传确认 0 条');
    await w.get('button').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('0 / 25 条');
    expect(w.text()).toContain('无待确认样本');
    expect(w.text()).toContain('补传确认 21 条');
    expect(w.text()).not.toContain('告警水位');
    expect(w.text()).not.toContain(formatTime(pending.oldest_at));
  });

  it('在线状态由服务端判断，显示查询时的心跳年龄，下一次刷新撤下旧警示', async () => {
    runtimeStatus.mockResolvedValueOnce(state({ online: 'offline', heartbeat_age_sec: 38 }))
      .mockResolvedValueOnce(state({ online: 'online', heartbeat_age_sec: 122 }));
    const wrapper = render();
    await flushPromises();
    const offline = wrapper.get('[data-testid="host-offline"]').text();
    expect(offline).toContain('控制面判为离线');
    expect(offline).toContain('当前积压未知');
    expect(offline).toContain('核对');
    expect(wrapper.text()).toContain('查询时距上次心跳 38 秒');
    expect(wrapper.text()).toContain('上次快照已达容量告警水位');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="host-offline"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('查询时距上次心跳 122 秒');
    expect(wrapper.text()).not.toContain('38 秒');
    wrapper.unmount();
  });

  it('旧版未上报队列时仍可核对同项目心跳，缺少归属时隐藏时间与状态', async () => {
    runtimeStatus.mockResolvedValueOnce(state({ online: 'offline', persistence_stats: undefined }))
      .mockResolvedValueOnce(state({ project_id: undefined, persistence_stats: undefined }));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain('查询时距上次心跳 12 秒');
    expect(wrapper.text()).toContain('控制面判为离线');
    expect(wrapper.text()).toContain('心跳未提供');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('查询时距上次心跳');
    expect(wrapper.text()).not.toContain('控制面判为离线');
    wrapper.unmount();
  });

  it('重启后先恢复心跳，下一次心跳带回队列前不沿用离线时的积压', async () => {
    runtimeStatus.mockResolvedValueOnce(state({ online: 'offline', heartbeat_age_sec: 36 }))
      .mockResolvedValueOnce(state({
        last_heartbeat_at: 1798432586, heartbeat_age_sec: 0,
        persistence_stats: [{ mechanism: 'telemetry_spool', used_entries: 73 }],
      }))
      .mockResolvedValueOnce(state({ last_heartbeat_at: 1798432606, persistence_stats: [base] }));
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('上次快照');
    expect(w.text()).toContain('21 / 25 条');
    await w.get('button').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('查询时距上次心跳 0 秒');
    expect(w.text()).toContain('当前积压未知');
    expect(w.text()).toContain('下次心跳后刷新');
    expect(w.text()).not.toContain('离线');
    expect(w.text()).not.toContain('上次快照');
    expect(w.text()).not.toContain('73');
    expect(w.text()).not.toContain('21 / 25 条');
    expect(w.find('[data-testid="host-pending"]').exists()).toBe(false);
    await w.get('button').trigger('click');
    await flushPromises();
    expect(w.text()).toContain('0 / 25 条');
    expect(w.text()).not.toContain('当前积压未知');
    expect(w.text()).not.toContain('下次心跳后刷新');
    w.unmount();
  });

  it('刷新失败后清除上次心跳和旧离线状态', async () => {
    runtimeStatus.mockResolvedValueOnce(state({ online: 'offline', heartbeat_age_sec: 743 }))
      .mockRejectedValueOnce(new Error('denied'));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain('查询时距上次心跳 743 秒');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('无法核实');
    expect(wrapper.text()).not.toContain('743 秒');
    expect(wrapper.text()).not.toContain('控制面判为离线');
    expect(wrapper.text()).not.toContain(formatTime(1798432550));
    wrapper.unmount();
  });

  it('离线仅展示历史快照，磁盘降级、丢弃和淘汰单列', async () => {
    runtimeStatus.mockResolvedValue(state({
      online: 'offline', heartbeat_age_sec: 7230,
      persistence_stats: [{ ...pending, used_bytes: 0, degraded: true, dropped_total: 42, evicted_total: 19 }],
    }));
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('当前积压未知');
    expect(w.text()).toContain('队列已降级');
    expect(w.text()).toContain('丢弃 42 条 · 淘汰 19 条');
    expect(w.text()).toContain('已达容量告警水位');
    expect(w.text()).toContain('核对服务端实收');
    expect(w.text()).not.toContain('恢复正常');
  });

  it.each([true, false])('内存队列区分降级和主动关闭落盘（降级 %s）', async (degraded) => {
    runtimeStatus.mockResolvedValue(state({
      persistence_stats: [{ ...base, storage: 'memory', degraded, limit_entries: 10000, limit_bytes: undefined, retain_sec: undefined }],
    }));
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('内存队列');
    expect(w.text()).toContain('0 / 10000 条');
    expect(w.text()).toContain(degraded ? '队列已降级' : '仅内存暂存');
    expect(w.text()).not.toContain('MiB');
    expect(w.text()).toContain('本次启动后暂无');
  });

  it.each([
    { stats: undefined }, { stats: [] }, { stats: [{ mechanism: 'report_spool', used_entries: 123 }] },
  ])('缺少队列信息不能当作零积压 %#', async ({ stats }) => {
    runtimeStatus.mockResolvedValueOnce(state({ persistence_stats: stats, project_id: undefined }));
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('心跳未提供');
    expect(w.find('[data-testid="host-pending"]').exists()).toBe(false);
    expect(w.text()).not.toContain('0 条');
  });

  it('同一账号切换项目和节点后，较晚的响应和失败不能覆盖新快照', async () => {
    let first!: (status: AgentRuntimeStatus) => void;
    let second!: (err: Error) => void;
    runtimeStatus.mockReturnValueOnce(new Promise((resolve) => { first = resolve; }))
      .mockReturnValueOnce(new Promise((_, reject) => { second = reject; }))
      .mockResolvedValueOnce(state({ project_id: 9, agent_id: 10, persistence_stats: [base] }));
    const w = render();
    await w.setProps({ projectId: 4, agentId: 8 });
    await w.setProps({ projectId: 9, agentId: 10 });
    await flushPromises();
    first(state());
    second(new Error('obsolete'));
    await flushPromises();
    expect(runtimeStatus.mock.calls).toEqual([[7], [8], [10]]);
    expect(w.text()).toContain('0 / 25 条');
    expect(w.text()).not.toContain('21 /');
    expect(w.text()).not.toContain('无法核实');
  });

  it('页面刷新发现权限撤销后清空旧值，无项目或无节点不发请求', async () => {
    runtimeStatus.mockResolvedValueOnce(state()).mockRejectedValueOnce(new Error('403 secret'));
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('21 /');
    await w.setProps({ revision: 2 });
    await flushPromises();
    expect(w.text()).toContain('无法核实');
    expect(w.text()).not.toContain('secret');
    expect(w.text()).not.toContain('21 /');
    await w.setProps({ agentId: 0 });
    await w.setProps({ projectId: 0, agentId: 7 });
    await flushPromises();
    expect(runtimeStatus).toHaveBeenCalledTimes(2);
  });

  it('确认只覆盖当前批次，队列仍有积压时单列说明', async () => {
    const last = { at: pending.last_ack_at, samples: 500, outcome: 'acknowledged' };
    runtimeStatus.mockResolvedValueOnce(state({ persistence_stats: [{ ...pending, last_upload: last }] }))
      .mockResolvedValueOnce(state({ persistence_stats: [{ ...base, last_ack_at: last.at, last_upload: last }] }));
    const w = render();
    await flushPromises();
    const recent = () => w.get('[data-testid="host-last-upload"]').text();
    expect(recent()).toContain('已确认');
    expect(recent()).toContain('500 条');
    expect(recent()).toContain('仍有 21 条待确认');
    expect(recent()).toContain(formatTime(last.at));
    await w.get('button').trigger('click');
    await flushPromises();
    expect(recent()).not.toContain('仍有');
    expect(recent()).toContain('已确认');
  });

  it('明确拒收的对象是这次请求，不能反推此前请求的写入结果', async () => {
    const last = { at: 1798432545, samples: 21, outcome: 'refused' };
    runtimeStatus.mockResolvedValueOnce(state({ persistence_stats: [{ ...pending, last_upload: last }] }));
    const w = render();
    await flushPromises();
    const recent = w.get('[data-testid="host-last-upload"]').text();
    expect(recent).toContain('明确拒收');
    expect(recent).toContain('此前请求是否写入');
    expect(recent).toContain('21 条');
    expect(recent).not.toContain('已丢失');
  });

  it('离线的未确认请求保留时间和核对入口提示，旧版快照没有结果时清除', async () => {
    runtimeStatus.mockResolvedValueOnce(state({ online: 'offline', persistence_stats: [{
      ...pending, last_upload: { at: 1798432545, samples: 4, outcome: 'unknown' },
    }] })).mockResolvedValueOnce(state());
    const w = render();
    await flushPromises();
    const recent = w.get('[data-testid="host-last-upload"]').text();
    expect(recent).toContain('上次快照');
    expect(recent).toContain('结果未知');
    expect(recent).toContain('按采样时间');
    expect(recent).not.toContain('明确拒收');
    await w.get('button').trigger('click');
    await flushPromises();
    expect(w.find('[data-testid="host-last-upload"]').exists()).toBe(false);
    expect(w.find('[data-testid="host-upload-invalid"]').exists()).toBe(false);
    expect(w.text()).toContain('21 / 25');
  });

  it('可选回执异常时保留可核对的队列数量且不展示未受信的文本', async () => {
    const bad = { at: 1798432545, outcome: 'server private data', samples: 1 };
    runtimeStatus.mockResolvedValueOnce(state({ persistence_stats: [{ ...pending, last_upload: bad }] }));
    const w = render();
    await flushPromises();
    expect(w.find('[data-testid="host-last-upload"]').exists()).toBe(false);
    expect(w.get('[data-testid="host-upload-invalid"]').text()).toContain('无法核实');
    expect(w.text()).not.toContain(bad.outcome);
    expect(w.text()).toContain('21 / 25');
  });

  it('不采信缺字段、无匹配确认时间和超范围的请求结果', () => {
    const last = { at: pending.last_ack_at, samples: 1, outcome: 'acknowledged' };
    for (const invalid of [
      null, {}, [], 'refused', { ...last, samples: 0 }, { ...last, samples: 3.7 }, { ...last, samples: 1001 },
      { ...last, samples: Number.MAX_SAFE_INTEGER + 1 }, { ...last, outcome: 'sent' },
      { ...last, at: last.at + 1 }, { ...last, at: last.at - 1, outcome: 'unknown' }, { ...last, at: 0 },
    ]) {
      const actual = readHostQueue(state({ persistence_stats: [{ ...pending, last_upload: invalid }] }), 3, 7);
      expect(actual?.upload).toBeUndefined();
      expect(actual?.invalidUpload).toBe(true);
      expect(actual?.queue?.used_entries).toBe(21);
    }
    const missing = readHostQueue(state({ persistence_stats: [{ ...base, last_upload: last }] }), 3, 7);
    expect(missing?.invalidUpload).toBe(true);
  });

  it('撤销权限后不展示上一条请求的结果', async () => {
    runtimeStatus.mockResolvedValueOnce(state({ persistence_stats: [{
      ...pending, last_upload: { at: 1798432545, samples: 4, outcome: 'refused' },
    }] })).mockRejectedValueOnce(new Error('403'));
    const w = render();
    await flushPromises();
    expect(w.text()).toContain('明确拒收');
    await w.setProps({ projectId: 9, agentId: 11 });
    await flushPromises();
    expect(w.text()).not.toContain('明确拒收');
    expect(w.text()).toContain('无法核实该节点');
  });

  it('不采信错属、重名、不完整或越界的块', () => {
    [
      state({ project_id: 4 }), state({ agent_id: 6 }), state({ project_id: undefined }),
      state({ heartbeat_age_sec: -1 }), state({ last_heartbeat_at: 0 }), state({ online: 'unknown' }),
      state({ persistence_stats: [base, pending] }), state({ persistence_stats: pending }),
      ...[
        { used_entries: -1 }, { used_bytes: '0' }, { watermark: 'true' }, { limit_bytes: 0 },
        { storage: '<img>' }, { dropped_total: 0.4 }, { used_entries: 21 }, { oldest_at: 1 },
        { last_ack_at: 9e14 }, { evicted_total: NaN }, { replayed_total: Number.MAX_SAFE_INTEGER + 1 },
      ].map((patch) => state({ persistence_stats: [{ ...base, ...patch }] })),
    ].forEach((invalid) => {
      expect(() => readHostQueue(invalid, 3, 7)).toThrow();
    });
  });
});
