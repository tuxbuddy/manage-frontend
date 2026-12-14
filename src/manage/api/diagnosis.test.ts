// diagnosis.ts 端点契约测试（issue #11）。
//
// 路径与字段都以两侧后端源码为准：
//   - manage-service internal/transport/http/parity/diagnosis.go（控制台面 5 条路由）
//   - manage-service internal/app/diagnosis/service.go（View / ArtifactRef / 模板字段）
//   - ai-service internal/transport/http/handler/incident.go（export-case 经 /ai/ 反代）
// 这里锁住：请求路径逐字一致、创建体字段与审批标记原样透传、
// 案例导出走 /ai 前缀 + ai-service 信封解析。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { diagnosisApi } from './diagnosis';
import { get, post } from './client';

vi.mock('./client', () => ({
  get: vi.fn(),
  post: vi.fn(),
  BASE_URL: '',
  http: {},
  del: vi.fn(),
  put: vi.fn(),
}));

const getMock = vi.mocked(get);
const postMock = vi.mocked(post);

beforeEach(() => {
  getMock.mockReset();
  postMock.mockReset();
});

describe('diagnosisApi 控制台面端点契约', () => {
  it('templates：GET /api/v1/diagnosis-templates', async () => {
    getMock.mockResolvedValue({ list: [] });
    await diagnosisApi.templates();
    expect(getMock).toHaveBeenCalledOnce();
    expect(getMock.mock.calls[0][0]).toBe('/api/v1/diagnosis-templates');
  });

  it('create：路径与创建体（含 approved 显式审批）原样透传', async () => {
    postMock.mockResolvedValue({ task: { id: 1 } });
    await diagnosisApi.create(7, {
      agent_id: 42,
      template: 'cpu_profile',
      duration_sec: 60,
      approved: true,
    });
    expect(postMock).toHaveBeenCalledOnce();
    const [url, body] = postMock.mock.calls[0];
    expect(url).toBe('/api/v1/projects/7/diagnosis-tasks');
    expect(body).toEqual({
      agent_id: 42,
      template: 'cpu_profile',
      duration_sec: 60,
      approved: true,
    });
  });

  it('get / cancel：任务详情与取消路径', async () => {
    getMock.mockResolvedValue({ task: { id: 9 } });
    await diagnosisApi.get(9);
    expect(getMock.mock.calls[0][0]).toBe('/api/v1/diagnosis-tasks/9');

    postMock.mockResolvedValue({ task: { id: 9, status: 'canceled' } });
    await diagnosisApi.cancel(9);
    expect(postMock.mock.calls[0][0]).toBe('/api/v1/diagnosis-tasks/9/cancel');
  });

  it('list：项目下任务列表 + 过滤参数透传', async () => {
    getMock.mockResolvedValue({ list: [], total: 0, page: 1, page_size: 20 });
    await diagnosisApi.list(7, { agent_id: 42, status: 'succeeded', page: 2, page_size: 10 });
    const [url, params] = getMock.mock.calls[0];
    expect(url).toBe('/api/v1/projects/7/diagnosis-tasks');
    expect(params).toEqual({ agent_id: 42, status: 'succeeded', page: 2, page_size: 10 });
  });
});

describe('exportCase（ai-service 案例导出）', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('走 /ai 前缀反代到 ai-service POST /api/v1/diagnosis-tasks/:id/export-case', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ code: 0, msg: '', data: { case: { id: 1 }, source: 'manage' } }),
    });
    const result = await diagnosisApi.exportCase(9, { project_id: 7 });
    expect(result).toEqual({ case: { id: 1 }, source: 'manage' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/ai/api/v1/diagnosis-tasks/9/export-case');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ project_id: 7 });
  });

  it('ai-service 业务错误信封（code!==0）如实抛出，不伪装成功', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ code: 503, msg: 'CASE_DISABLED', data: null }),
    });
    await expect(diagnosisApi.exportCase(9)).rejects.toThrow('CASE_DISABLED');
  });

  it('非 JSON 响应回落 HTTP 状态错误', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => 'not found',
    });
    await expect(diagnosisApi.exportCase(9)).rejects.toThrow('HTTP 404');
  });
});
