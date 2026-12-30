import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElMessage } from 'element-plus';
import { alertApi, type AlertRuleInput } from './alerts';
import { http } from './client';
import { ruleCreationProblem } from '@/pages/manage/utils/alert-rule-input';

vi.mock('element-plus', () => ({ ElMessage: { error: vi.fn() } }));
vi.mock('../auth', () => ({
  AUTH_MODE: 'storage', CSRF_HEADER_NAME: 'X-CSRF-Token', readCsrfToken: () => '',
  manageSession: { token: () => 'private-token', clear: vi.fn() }, redirectToLogin: vi.fn(),
}));

const original = http.defaults.adapter;
const input: AlertRuleInput = { name: 'CPU', source: 'metric', kind: 'cpu_usage', threshold: 95 };

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { http.defaults.adapter = original; });

describe('创建规则的写入确认', () => {
  it.each([
    { status: 503, code: 1012, expected: 'refused' },
    { status: 500, code: 1012, expected: 'unknown' },
    { status: 500, code: 1009, expected: 'unknown' },
    { status: 503, code: 1007, expected: 'unknown' },
    { status: 503, code: '1012', expected: 'unknown' },
    { status: 503, code: undefined, expected: 'unknown' },
    { status: 502, code: undefined, expected: 'unknown' },
    { status: 408, code: undefined, expected: 'unknown' },
    { status: 400, code: 1001, expected: null },
    { status: 403, code: 1003, expected: null },
    { status: 429, code: 1008, expected: null },
  ])('HTTP $status 和业务码 $code 只提交一次', async ({ status, code, expected }) => {
    const adapter = vi.fn(async (config) => {
      throw Object.assign(new Error('HTTP'), { config, response: { status, headers: { 'retry-after': '1' }, data: {
        code, message: 'alert rule not created, database busy', secret: 'private-details',
      } } });
    });
    http.defaults.adapter = adapter;
    const err = await alertApi.createRule(17, input).catch(e => e);
    expect(adapter).toHaveBeenCalledOnce();
    expect(adapter.mock.calls[0][0].url).toBe('/api/v1/projects/17/alert-rules');
    expect(err.status).toBe(status);
    expect(err.bizCode).toBe(typeof code === 'number' ? code : undefined);
    expect(JSON.stringify(err)).not.toMatch(/private-|headers|config|response/);
    expect(ElMessage.error).not.toHaveBeenCalled();
    expect(ruleCreationProblem(err)).toBe(expected);
  });

  it.each(['ECONNABORTED', 'ERR_NETWORK'])('连接错误 %s 保留未确认状态', async (code) => {
    const adapter = vi.fn(async (config) => { throw Object.assign(new Error('unexpected disconnect'), { config, code }); });
    http.defaults.adapter = adapter;
    const err = await alertApi.createRule(17, input).catch(e => e);
    expect(adapter).toHaveBeenCalledOnce();
    expect(ElMessage.error).not.toHaveBeenCalled();
    expect(ruleCreationProblem(err)).toBe('unknown');
  });

  it.each([
    {},
    { rule: { id: 0, project_id: 17 } },
    { rule: { id: 12, project_id: 16 } },
    { rule: { id: '12', project_id: 17 } },
  ])('不完整或跨项目的成功回执仍待核对 %j', async (data) => {
    http.defaults.adapter = async config => ({
      status: 200, statusText: 'OK', headers: {}, config, data: { code: 0, data },
    });
    await expect(alertApi.createRule(17, input)).rejects.toThrow('未能确认');
  });

  it('认可当前项目的有效回执', async () => {
    const data = { rule: { id: 12, project_id: 17 } };
    http.defaults.adapter = async config => ({
      status: 200, statusText: 'OK', headers: {}, config, data: { code: 0, data },
    });
    await expect(alertApi.createRule(17, input)).resolves.toEqual(data);
  });

  it('其它操作仍有全局错误提示', async () => {
    http.defaults.adapter = async (config) => { throw Object.assign(new Error('gateway'), { config, response: { status: 502, data: {} } }); };
    await expect(alertApi.listRules(17)).rejects.toMatchObject({ status: 502, notified: true });
    expect(ElMessage.error).toHaveBeenCalledOnce();
  });
});
