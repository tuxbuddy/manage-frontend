import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME, SESSION_COOKIE_NAME } from '../auth';

// 本契约测试只验证 axios 请求形状；把 element-plus 挡在模块图外，避免每次 vi.resetModules()
// 动态重载 client.ts 时重复求值内联后的 element-plus（并发下可达 20s 超时）。
vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

/**
 * 鉴权后端契约锚点（issue #3 / manage-service c86c20c 配套）。
 *
 * 用真实 axios 实例挂内存 adapter（不发网络）捕获前端实际发出的请求形状，
 * 与 manage-service 的会话 Cookie 契约逐字对齐（internal/transport/http/middleware/session.go、
 * internal/app/auth/session.go、docs/AUTH_COOKIE_SESSION.md）：
 *   - 端点：POST /api/v1/auth/login、POST /api/v1/auth/logout、GET /api/v1/auth/me；
 *   - Cookie：manage_session（HttpOnly 会话，前端 JS 不可读，仅锚定名字）、
 *     csrf_token（非 HttpOnly 双提交 Cookie）；
 *   - 头：写请求 X-CSRF-Token == csrf_token Cookie 值；cookie 模式必须带凭据。
 * 后端任何一侧改名/改路径/改语义，这里的断言就是前端视角的契约红灯。
 *
 * 响应体契约（迁移期双模式并存）：login 仍返回 { token, user } —— cookie 模式
 * 前端必须忽略 token（不落 storage），本测试显式锚定这一点。
 */

/** 统一响应体（后端 { code, message, data } 信封）。 */
const USER = {
  id: 1,
  username: 'admin',
  display_name: 'Admin',
  is_super_admin: true,
  status: 1,
  created_at: 1767225600,
};

interface CapturedRequest {
  method: string;
  url: string;
  baseURL: string;
  headers: Record<string, string>;
  body: unknown;
}

let requests: CapturedRequest[] = [];
/** 每条请求的响应体（按 URL 路由，在用例内覆写）。 */
let responder: (req: CapturedRequest) => unknown = () => ({ code: 0, message: 'ok', data: {} });
/** 非 2xx 用例（401 会话失效）改这里。 */
let responseStatus = 200;

/** 把内存 adapter 挂到当前（按模式重建的）axios 实例上捕获请求。
 *
 * sink 为每次 loadModules 新建的收集器实例（不是共享的 `requests` 变量）：
 * 全量并发下某条用例若超时，Vitest 会继续下一条，而被丢下的旧用例异步续体
 * 之后恢复执行时发出的请求只能写入它自己的旧 sink，不会污染下一用例的数组
 * （issue #14 的 requests 2≠1 即此形态）。 */
function installAdapter(http: AxiosInstance, sink: CapturedRequest[]): void {
  http.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const raw = config.headers?.toJSON?.() ?? {};
    const headers: Record<string, string> = {};
    Object.entries(raw).forEach(([key, value]) => {
      headers[key.toLowerCase()] = Array.isArray(value) ? value.join(',') : String(value ?? '');
    });
    let body: unknown = config.data;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        // 非 JSON 体保持原样。
      }
    }
    const captured: CapturedRequest = {
      method: String(config.method || 'get').toUpperCase(),
      url: String(config.url || ''),
      baseURL: String(config.baseURL ?? ''),
      headers,
      body,
    };
    sink.push(captured);
    return {
      data: responder(captured),
      status: responseStatus,
      statusText: responseStatus < 400 ? 'OK' : 'Error',
      headers: {},
      config,
    } as AxiosResponse;
  };
}

/**
 * 以指定模式重建模块图：AUTH_MODE 在模块加载期定格，client.ts 的
 * withCredentials 与请求拦截器都取同一份。同时注入 VITE_SERVICE_API
 * 锚定 auth.ts 与 client.ts 读同一环境变量。
 */
async function loadModules(mode: 'cookie' | 'storage') {
  vi.resetModules();
  vi.stubEnv('VITE_AUTH_MODE', mode);
  vi.stubEnv('VITE_SERVICE_API', 'http://manage.example');
  const client = await import('./client');
  const account = await import('./account');
  const auth = await import('../auth');
  // 每次重建模块图都换一个新的收集器数组实例：adapter 闭包捕获的是这个
  // 数组对象本身，而不是模块级 `requests` 变量——超时用例的迟到请求
  // 不会写进后续用例的数组（见 installAdapter 注释）。
  const captured: CapturedRequest[] = [];
  requests = captured;
  responder = () => ({ code: 0, message: 'ok', data: {} });
  responseStatus = 200;
  installAdapter(client.http, captured);
  return { client, account, auth };
}

describe('鉴权契约：Cookie 名与 CSRF 头（与 manage-service 逐字对齐）', () => {
  it('会话 Cookie 名为 manage_session（HttpOnly，前端永不读取，仅契约锚定）', async () => {
    const auth = await import('../auth');
    expect(SESSION_COOKIE_NAME).toBe('manage_session');
    expect(auth.SESSION_COOKIE_NAME).toBe('manage_session');
  });

  it('双提交 Cookie 为 csrf_token、回显头为 X-CSRF-Token', async () => {
    expect(CSRF_COOKIE_NAME).toBe('csrf_token');
    expect(CSRF_HEADER_NAME).toBe('X-CSRF-Token');
  });
});

describe('cookie 模式请求形状（真实 axios 实例 + 内存 adapter）', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '#/manage/dashboard';
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'csrf_token=csrf-123';
    vi.unstubAllEnvs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    // 用例间隔离：清空共享收集器与响应桩，避免残留影响下一用例。
    requests = [];
    responder = () => ({ code: 0, message: 'ok', data: {} });
    responseStatus = 200;
  });

  it('登录：POST /api/v1/auth/login；响应体 token 即使存在也不得落地 storage', async () => {
    const { account, auth, client } = await loadModules('cookie');
    // 迁移期兼容：后端 login 响应体仍带 token（docs/AUTH_COOKIE_SESSION.md 第 2 节）。
    responder = () => ({ code: 0, message: 'ok', data: { token: 'jwt-from-login-body', user: USER } });

    const data = await account.manageApi.login('admin', 'pw-secret');
    // 登录页的真实后续（Login.vue）：save(data.token, data.user) —— cookie 模式
    // 下 save 必须忽略 token，只把 user 放进内存。
    auth.manageSession.save(data.token, data.user);

    // 端点与方法逐字锚定。
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('/api/v1/auth/login');
    expect(requests[0].baseURL).toBe('http://manage.example');
    expect(requests[0].body).toEqual({ username: 'admin', password: 'pw-secret' });
    // cookie 模式验收标准 #1：令牌（含响应体里的迁移期副本）不出现在前端可读存储。
    expect(localStorage.getItem('manage_token')).toBeNull();
    expect(localStorage.getItem('manage_user')).toBeNull();
    expect(auth.manageSession.token()).toBe('');
    expect(auth.manageSession.user()).toEqual(USER);
    // 会话 Cookie 由浏览器自动携带，axios 实例必须开凭据。
    expect(client.http.defaults.withCredentials).toBe(true);
  });

  it('登出：cookie 模式固定调 POST /api/v1/auth/logout（服务端吊销 + 清 Cookie）', async () => {
    const { account } = await loadModules('cookie');
    responder = () => ({ code: 0, message: 'ok', data: { ok: true } });

    await account.manageApi.logout();

    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('/api/v1/auth/logout');
    expect(requests[0].baseURL).toBe('http://manage.example');
  });

  it('会话恢复：GET /api/v1/auth/me 是唯一恢复入口，恢复不写 storage', async () => {
    const { account, auth } = await loadModules('cookie');
    responder = () => ({ code: 0, message: 'ok', data: { user: USER } });

    const data = await account.manageApi.me();


    expect(data.user).toEqual(USER);
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toBe('/api/v1/auth/me');
    expect(requests[0].baseURL).toBe('http://manage.example');
    // 响应本身不带 token；account.me 只是取数，落内存由 restoreSession 负责
    // （覆盖在 src/manage/auth.test.ts），这里锚定恢复路径不产生任何 storage 写入。
    expect(auth.manageSession.user()).toBeNull();
    expect(localStorage.getItem('manage_token')).toBeNull();
    expect(localStorage.getItem('manage_user')).toBeNull();
  });

  it('CSRF 双提交：写请求回显 X-CSRF-Token == csrf_token Cookie，GET 不带；Cookie 重签后取新值', async () => {
    const { account } = await loadModules('cookie');
    responder = () => ({ code: 0, message: 'ok', data: { ok: true } });

    await account.manageApi.logout();
    expect(requests[0].headers['x-csrf-token']).toBe('csrf-123');

    await account.manageApi.me();
    expect(requests[1].headers['x-csrf-token']).toBeUndefined();

    // 服务端重签 csrf_token（重登录/续期）后，下一次写请求回显新值。
    document.cookie = 'csrf_token=csrf-456';
    await account.manageApi.logout();
    expect(requests[2].headers['x-csrf-token']).toBe('csrf-456');
  });

  it('读取 403 保留 HTTP 状态供页面清除原数据，不把请求配置传给页面', async () => {
    const { client } = await loadModules('cookie');
    client.http.defaults.adapter = async (config) => {
      throw Object.assign(new Error('forbidden'), {
        config,
        response: { status: 403, data: { message: '当前成员已移除' } },
      });
    };
    const failure = await client.get('/api/v1/alerts/7/verifications').catch(error => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).toMatchObject({ message: '当前成员已移除', status: 403 });
    expect(failure).not.toHaveProperty('config');
    expect(failure).not.toHaveProperty('response');
    expect(window.location.hash).toBe('#/manage/dashboard');
  });

  it('HTTP 401（会话失效）：清内存用户并跳转登录页，不弹网络错误提示', async () => {
    const { account, auth } = await loadModules('cookie');
    responseStatus = 401;
    responder = () => ({ code: 1002, message: '登录已过期' });

    await expect(account.manageApi.me()).rejects.toThrow('登录已过期');

    expect(auth.manageSession.user()).toBeNull();
    expect(auth.manageSession.isAuthenticated()).toBe(false);
    expect(window.location.hash).toBe('#/manage/login?redirect=%2Fmanage%2Fdashboard');
  });

  it('信封 code 1002（HTTP 200）：同样清会话并跳转登录页', async () => {
    const { account, auth } = await loadModules('cookie');
    responder = () => ({ code: 1002, message: '登录已过期' });

    await expect(account.manageApi.me()).rejects.toThrow('登录已过期');

    expect(auth.manageSession.isAuthenticated()).toBe(false);
    expect(window.location.hash).toBe('#/manage/login?redirect=%2Fmanage%2Fdashboard');
  });
});

describe('storage 模式行为不回归（迁移期 Bearer 兼容）', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '#/manage/dashboard';
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    vi.unstubAllEnvs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    requests = [];
    responder = () => ({ code: 0, message: 'ok', data: {} });
    responseStatus = 200;
  });

  it('登录仍把 token 写入 localStorage manage_token，请求带 Bearer', async () => {
    const { account, auth, client } = await loadModules('storage');
    responder = () => ({ code: 0, message: 'ok', data: { token: 'jwt-from-login-body', user: USER } });

    const data = await account.manageApi.login('admin', 'pw-secret');
    // 登录页的真实后续（Login.vue）：storage 模式 save 把 token 持久化。
    auth.manageSession.save(data.token, data.user);

    expect(data.token).toBe('jwt-from-login-body');
    expect(localStorage.getItem('manage_token')).toBe('jwt-from-login-body');
    // 登录后的后续请求（登录请求本身尚无令牌可带）自动附 Bearer 头。
    responder = () => ({ code: 0, message: 'ok', data: { user: USER } });
    await account.manageApi.me();
    expect(requests[1].url).toBe('/api/v1/auth/me');
    expect(requests[1].headers.authorization).toBe('Bearer jwt-from-login-body');
    // storage 模式不依赖 Cookie 携带，保持 axios 默认。
    expect(client.http.defaults.withCredentials).toBe(false);
  });

  it('登出仍是纯本地清理，不发 /auth/logout', async () => {
    const { account } = await loadModules('storage');

    await account.manageApi.logout();

    expect(requests).toHaveLength(0);
  });
});
