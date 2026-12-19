// metricMetaApi.meta() 模块级缓存回归（issue #25）：
// 全量元数据只拉一次；带指标过滤不走缓存；saveMeta 成功后缓存失效。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateMetricMetaCache, metricMetaApi } from './aggregates';
import { get, put } from './client';

vi.mock('./client', () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  BASE_URL: '',
  http: {},
  del: vi.fn(),
}));

const getMock = vi.mocked(get);
const putMock = vi.mocked(put);

beforeEach(() => {
  getMock.mockReset();
  putMock.mockReset();
  invalidateMetricMetaCache();
});

describe('metricMetaApi.meta 模块级缓存（issue #25）', () => {
  it('连续两次全量 meta 只发一次请求', async () => {
    getMock.mockResolvedValue({ list: [{ metrics_name: 'cpu_usage' }] });
    const first = await metricMetaApi.meta();
    const second = await metricMetaApi.meta();
    expect(getMock).toHaveBeenCalledOnce();
    expect(second).toBe(first);
    expect(getMock.mock.calls[0][0]).toBe('/api/v1/metrics/meta');
  });

  it('带 metric 过滤的查询不走缓存', async () => {
    getMock.mockResolvedValue({ list: [] });
    await metricMetaApi.meta('cpu_usage');
    await metricMetaApi.meta('cpu_usage');
    expect(getMock).toHaveBeenCalledTimes(2);
    expect(getMock.mock.calls[0][1]).toEqual({ metric: 'cpu_usage' });
  });

  it('saveMeta 成功后缓存失效，下次全量重新拉取', async () => {
    getMock.mockResolvedValue({ list: [{ metrics_name: 'cpu_usage' }] });
    await metricMetaApi.meta();
    expect(getMock).toHaveBeenCalledOnce();

    putMock.mockResolvedValue({ meta: { metrics_name: 'cpu_usage' } as never });
    await metricMetaApi.saveMeta('cpu_usage', { metrics_ch_name: 'CPU 使用率' });
    expect(putMock.mock.calls[0][0]).toBe('/api/v1/metrics/meta/cpu_usage');

    await metricMetaApi.meta();
    expect(getMock).toHaveBeenCalledTimes(2);
  });
});
