import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { responseUse, logout, replace } = vi.hoisted(() => ({
  responseUse: vi.fn(),
  logout: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('axios', () => {
  const request = {
    interceptors: {
      request: { use: vi.fn() },
      response: { use: responseUse },
    },
    request: vi.fn(),
  };

  return {
    default: {
      CancelToken: { source: () => ({ token: 'cancel-token' }) },
      create: () => request,
      defaults: { headers: { common: {} } },
    },
  };
});

vi.mock('@/router', () => ({ default: { replace } }));
vi.mock('@/store/modules/user', () => ({
  getUserStore: () => ({ logout, token: '', requestHeader: '' }),
}));
vi.mock('./eventBus', () => ({ emitter: { emit: vi.fn() } }));
vi.mock('@/utils/func', () => ({ getModuleId: vi.fn() }));

// Vitest 5：顶层 await import 会在 vi.mock 工厂生效前执行，改用静态导入让 hoisted mock 生效。
import './http';

const source = readFileSync('src/utils/http.ts', 'utf8');

// Vitest 5 默认 clearMocks=true，会在每个用例前清空 mock.calls；拦截器在模块导入期
// 已注册，这里在模块求值期捕获已注册的处理函数，避免用例中拿到 undefined。
const registeredResponseInterceptor = responseUse.mock.calls[0]?.[0];

/** 读取测试替身捕获的响应拦截器，复用真实的响应处理逻辑。 */
function responseHandler() {
  return registeredResponseInterceptor;
}

function errorResponse(returnCode: number) {
  return {
    config: {},
    data: {
      success: false,
      return_code: returnCode,
      error_message: 'request failed',
    },
    statusText: 'OK',
  };
}

describe('HTTP authentication and authorization errors', () => {
  beforeEach(() => {
    logout.mockReset();
    replace.mockReset();
  });

  it('logs out and redirects to login when the backend reports an expired session', async () => {
    await responseHandler()(errorResponse(401001));

    expect(logout).toHaveBeenCalledOnce();
    expect(replace).toHaveBeenCalledWith('/login');
    expect(replace).not.toHaveBeenCalledWith('/result/403');
  });

  it('redirects to 403 without logging out when the backend denies permission', async () => {
    await responseHandler()(errorResponse(403002));

    expect(logout).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledOnce();
    expect(replace).toHaveBeenCalledWith('/result/403');
  });

  it.each([
    [403002, '账号已被锁定，请 15 分钟后再试'],
    [403002, '登录请求过于频繁，请稍后重试'],
    [401001, '用户账号密码不匹配'],
  ])('keeps login rejection %s on the login form and preserves its reason', async (code, message) => {
    const response = errorResponse(code);
    response.config = { url: '/trpc.manage.footstone.User/IdentifyAccount' };
    response.data.error_message = message;

    await expect(responseHandler()(response)).rejects.toMatchObject({ msg: message, return_code: code });
    expect(replace).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });
});

describe('HTTP response success code comparison', () => {
  it('requires a numeric 200 response code', () => {
    expect(source).not.toMatch(/(^|[^=])==\s*200\b/m);
    expect(source.match(/code === 200/g)).toHaveLength(2);
  });
});

describe('HTTP status validation', () => {
  it('only fulfills successful 2xx responses', () => {
    expect(source).toContain('status >= 200 && status < 300');
    expect(source).not.toContain('status <= 503');
  });
});
