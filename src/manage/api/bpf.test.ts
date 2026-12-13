// bpf.ts 端点契约测试（issue #5/#6）。
//
// 字段名与路径都以 manage-service 源码为准（internal/transport/http/parity/
// bpf_telemetry.go + internal/app/bpftelemetry/query.go + repo/db/model/
// bpf_telemetry.go），这里锁住三件事：
//   1. 请求路径与后端路由注册逐字一致；
//   2. 过滤参数（kind/severity/quality/label/agent_id/from/to/limit）原样透传；
//   3. 响应字段名与后端 JSON tag 一致（fixture 就是后端归并结构的形状）。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bpfApi } from './bpf';
import { get } from './client';

vi.mock('./client', () => ({ get: vi.fn() }));

const getMock = vi.mocked(get);

beforeEach(() => {
  getMock.mockReset();
});

describe('bpfApi 端点契约', () => {
  it('kernelEvents：路径与过滤参数透传（kind/severity/quality/时间窗/limit）', async () => {
    getMock.mockResolvedValue({ list: [] });
    await bpfApi.kernelEvents(7, {
      agent_id: 42,
      resource_id: 'res-node-1',
      kind: 'memory.oom',
      severity: 'critical',
      quality: 'stale',
      from: 1765590000,
      to: 1765593600,
      limit: 100,
    });
    expect(getMock).toHaveBeenCalledOnce();
    const [url, params] = getMock.mock.calls[0];
    expect(url).toBe('/api/v1/projects/7/bpf/kernel-events');
    expect(params).toEqual({
      agent_id: 42,
      resource_id: 'res-node-1',
      kind: 'memory.oom',
      severity: 'critical',
      quality: 'stale',
      from: 1765590000,
      to: 1765593600,
      limit: 100,
    });
  });

  it('kernelEvents：缺省参数不产生多余键', async () => {
    getMock.mockResolvedValue({ list: [] });
    await bpfApi.kernelEvents(9);
    const [, params] = getMock.mock.calls[0];
    expect(params).toEqual({});
  });

  it('histograms：label 过滤为 k=v,k2=v2 形式（后端逗号分隔多对 AND）', async () => {
    getMock.mockResolvedValue({ list: [] });
    await bpfApi.histograms(7, { kind: 'sched.runqlat', label: 'device=vdb,env=prod', from: 1, to: 2 });
    const [url, params] = getMock.mock.calls[0];
    expect(url).toBe('/api/v1/projects/7/bpf/histograms');
    expect(params).toMatchObject({ kind: 'sched.runqlat', label: 'device=vdb,env=prod', from: 1, to: 2 });
  });

  it('kinds：路径与时间窗参数', async () => {
    getMock.mockResolvedValue({ list: [] });
    await bpfApi.kinds(7, { from: 100, to: 200 });
    const [url, params] = getMock.mock.calls[0];
    expect(url).toBe('/api/v1/projects/7/bpf/kinds');
    expect(params).toEqual({ from: 100, to: 200 });
  });
});

describe('bpf 响应字段契约（与后端 JSON tag 锚定）', () => {
  it('HistogramDistribution：归并结构的字段名与后端 query.go 一致', async () => {
    // 形状来自 internal/app/bpftelemetry/query.go 的 HistogramDistribution JSON tag。
    const fixture = {
      kind: 'sched.runqlat',
      unit: 'nanoseconds',
      sample_count: 3,
      total_count: 120,
      sum: 9600,
      min: 1200,
      max: 64000,
      p50: 4096,
      p95: 32768,
      p99: 65536,
      buckets: [
        { le: 2048, count: 40 },
        { le: 4096, count: 60 },
        { le: 65536, count: 120 },
      ],
      quality_counts: { valid: 2, stale: 1 },
    };
    getMock.mockResolvedValue({ list: [fixture] });
    const { list } = await bpfApi.histograms(7);
    const dist = (list || [])[0];
    expect(dist.kind).toBe('sched.runqlat');
    expect(dist.unit).toBe('nanoseconds');
    expect(dist.sample_count).toBe(3);
    expect(dist.total_count).toBe(120);
    expect(dist.p50).toBe(4096);
    expect(dist.p95).toBe(32768);
    expect(dist.p99).toBe(65536);
    expect(dist.buckets[0]).toEqual({ le: 2048, count: 40 });
    expect(dist.quality_counts).toEqual({ valid: 2, stale: 1 });
  });

  it('KernelEvent：字段名与后端 bpf_telemetry.go 存储模型一致', async () => {
    // 形状来自 internal/repo/db/model/bpf_telemetry.go 的 BPFKernelEvent JSON tag：
    // labels / payload_json 是 JSON 字符串，observed_at/ingested_at 是 RFC3339。
    const fixture = {
      id: 1,
      event_id: '9f31c2fe…',
      agent_id: 42,
      resource_id: 'res-node-1',
      kind: 'memory.oom',
      severity: 'critical',
      value: 1,
      unit: 'count',
      labels: '{"comm":"java"}',
      payload_json: '{"pid":31024}',
      artifact_ref: '',
      source: 'bpf',
      quality: 'stale',
      reason: 'history_window_exceeded',
      plugin: 'bpf-sensor',
      version: '1.2.0',
      observed_at: '2026-12-13T02:02:11Z',
      ingested_at: '2026-12-13T02:33:40Z',
    };
    getMock.mockResolvedValue({ list: [fixture] });
    const { list } = await bpfApi.kernelEvents(7);
    const event = (list || [])[0];
    expect(event.event_id).toBe('9f31c2fe…');
    expect(event.kind).toBe('memory.oom');
    expect(event.severity).toBe('critical');
    expect(event.payload_json).toBe('{"pid":31024}');
    expect(event.quality).toBe('stale');
    expect(event.observed_at).toBe('2026-12-13T02:02:11Z');
    expect(event.ingested_at).toBe('2026-12-13T02:33:40Z');
  });
});
