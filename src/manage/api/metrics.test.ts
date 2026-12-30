import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from './client';
import { metricApi } from './metrics';

vi.mock('./client', () => ({ get: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

const row = { id: 7, agent_id: 3, metric: 'cpu_usage', tags: '', value: 0, ts: 1_800_000_000 };

describe('主机指标在接口边界校验来源和采样时间', () => {
  it('接受带时区的时间与 Unix 秒，保留实测零值', async () => {
    const point = { ...row, ts: '2026-12-08T12:00:00.723+08:00' };
    vi.mocked(get).mockResolvedValueOnce({ list: [point, row] });
    const result = await metricApi.latest(3);
    expect(get).toHaveBeenCalledWith('/api/v1/agents/3/metrics/latest');
    expect(result).toEqual({ list: [{ ...row, ts: Date.UTC(2026, 11, 8, 4) / 1000 }, row], rejected: 0 });
    expect(point.ts).toBe('2026-12-08T12:00:00.723+08:00');
  });

  it('拒绝旧缓存的零时间、无法定位的时间、非数值和错节点，计数不暴露内容', async () => {
    const times = [0, -1, null, '0', 'invalid', '1970-01-01T00:00:00Z', '2026-12-08', Number.NaN, 1_800_000_000_000];
    const invalid = [...times.map(ts => ({ ...row, ts })), { ...row, agent_id: 4 }, { ...row, value: null },
      { ...row, value: Number.POSITIVE_INFINITY }, { ...row, value: '42' }, { ...row, metric: ' ' }, null];
    vi.mocked(get).mockResolvedValueOnce({ list: [...invalid, row] });
    expect(await metricApi.latest(3)).toEqual({ list: [row], rejected: invalid.length });
  });

  it('项目聚合允许多台节点，单节点和单指标查询严格按选择过滤', async () => {
    const second = { ...row, agent_id: 9 };
    const reply = { list: [row, second, { ...row, metric: 'net_rx_bytes' }] };
    vi.mocked(get).mockResolvedValueOnce(reply).mockResolvedValueOnce(reply).mockResolvedValueOnce({ list: null });
    expect(await metricApi.query(12, { metric: row.metric })).toEqual({ list: [row, second], rejected: 1 });
    expect(await metricApi.query(12, { metric: row.metric, agent_id: 9 })).toEqual({ list: [second], rejected: 2 });
    expect(await metricApi.latest(3)).toEqual({ list: [], rejected: 0 });
  });
});
