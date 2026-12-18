import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * src/manage/auth.ts 单测（issue #3）：
 * 覆盖 storage / cookie 双模式的会话行为与鉴权请求注入。
 * AUTH_MODE 在模块加载期确定，用 vi.resetModules + stubEnv 分别加载两种模式。
 */

const USER = {
  id: 1,
  username: 'admin',
  display_name: 'Admin',
  is_super_admin: true,
  status: 1,
  created_at: 1767225600,
};

async function loadAuthModule(mode: 'storage' | 'cookie' | 'nonsense') {
  vi.resetModules();
  vi.stubEnv('VITE_AUTH_MODE', mode);
  return import('./auth');
}

describe('auth module (storage mode, current default)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists token and user in localStorage under the manage_token keys', async () => {
    const auth = await loadAuthModule('storage');
    expect(auth.AUTH_MODE).toBe('storage');

    auth.manageSession.save('jwt-abc', USER);
    expect(localStorage.getItem('manage_token')).toBe('jwt-abc');
    expect(JSON.parse(localStorage.getItem('manage_user') || '')).toEqual(USER);
    expect(auth.manageSession.token()).toBe('jwt-abc');
    expect(auth.manageSession.user()).toEqual(USER);
    expect(auth.manageSession.isAuthenticated()).toBe(true);
  });

  it('clear removes both keys', async () => {
    const auth = await loadAuthModule('storage');
    auth.manageSession.save('jwt-abc', USER);
    auth.manageSession.clear();
    expect(localStorage.getItem('manage_token')).toBeNull();
    expect(localStorage.getItem('manage_user')).toBeNull();
    expect(auth.manageSession.isAuthenticated()).toBe(false);
  });

  it('save without a token keeps the existing token intact', async () => {
    const auth = await loadAuthModule('storage');
    auth.manageSession.save('jwt-abc', USER);
    auth.manageSession.save(undefined, { ...USER, username: 'alice' });
    expect(auth.manageSession.token()).toBe('jwt-abc');
    expect(auth.manageSession.user()?.username).toBe('alice');
  });

  it('survives corrupted user payloads', async () => {
    const auth = await loadAuthModule('storage');
    localStorage.setItem('manage_user', '{broken json');
    expect(auth.manageSession.user()).toBeNull();
  });

  it('authFetchOptions injects Bearer header only when a token exists', async () => {
    const auth = await loadAuthModule('storage');
    expect(auth.authFetchOptions({ method: 'POST' }).headers).toEqual({});
    auth.manageSession.save('jwt-abc', USER);
    const opts = auth.authFetchOptions({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(opts.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer jwt-abc' });
    // storage 模式不依赖 cookie 携带
    expect(opts.credentials).toBeUndefined();
  });

  it('buildAuthHeaders matches the legacy Bearer behavior', async () => {
    const auth = await loadAuthModule('storage');
    expect(auth.buildAuthHeaders()).toEqual({});
    auth.manageSession.save('jwt-abc', USER);
    expect(auth.buildAuthHeaders()).toEqual({ Authorization: 'Bearer jwt-abc' });
  });
});

describe('auth module (cookie mode, BFF session)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'csrf_token=csrf-123';
  });

  it('never writes the token to localStorage and keeps the user in memory only', async () => {
    const auth = await loadAuthModule('cookie');
    expect(auth.AUTH_MODE).toBe('cookie');

    auth.manageSession.save(undefined, USER);
    expect(localStorage.getItem('manage_token')).toBeNull();
    expect(localStorage.getItem('manage_user')).toBeNull();
    expect(auth.manageSession.token()).toBe('');
    expect(auth.manageSession.user()).toEqual(USER);
    expect(auth.manageSession.isAuthenticated()).toBe(true);

    auth.manageSession.clear();
    expect(auth.manageSession.user()).toBeNull();
    expect(auth.manageSession.isAuthenticated()).toBe(false);
  });

  it('exposes the in-memory user reactively so computed permissions update after restore', async () => {
    const { computed } = await import('vue');
    const auth = await loadAuthModule('cookie');
    const isSuperAdmin = computed(() => auth.manageSession.user()?.is_super_admin === true);
    expect(isSuperAdmin.value).toBe(false);

    auth.manageSession.save(undefined, USER);
    expect(isSuperAdmin.value).toBe(true);

    auth.manageSession.clear();
    expect(isSuperAdmin.value).toBe(false);
  });

  it('authFetchOptions requests credentials and echoes the CSRF token on unsafe methods', async () => {
    const auth = await loadAuthModule('cookie');

    const post = auth.authFetchOptions({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
    expect(post.credentials).toBe('include');
    expect(post.headers).toEqual({ 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf-123' });

    const get = auth.authFetchOptions({ method: 'GET' });
    expect(get.credentials).toBe('include');
    expect(get.headers).toEqual({});
  });

  it('buildAuthHeaders exposes only the CSRF header in cookie mode', async () => {
    const auth = await loadAuthModule('cookie');
    expect(auth.buildAuthHeaders()).toEqual({ 'X-CSRF-Token': 'csrf-123' });
    expect(auth.AUTH_FETCH_CREDENTIALS).toBe('include');
  });

  it('readCsrfToken parses the csrf cookie value', async () => {
    const auth = await loadAuthModule('cookie');
    expect(auth.readCsrfToken('a=1; csrf_token=tok%40x; b=2')).toBe('tok@x');
    expect(auth.readCsrfToken('')).toBe('');
  });

  it('picks up a re-issued csrf cookie on the next request (refresh handling)', async () => {
    const auth = await loadAuthModule('cookie');
    expect(auth.buildAuthHeaders()).toEqual({ 'X-CSRF-Token': 'csrf-123' });
    // 服务端重签 csrf_token（重新登录/续期）后，无需任何失效逻辑，下一次
    // 请求实时读取 document.cookie 即取到新值。
    document.cookie = 'csrf_token=csrf-456';
    expect(auth.buildAuthHeaders()).toEqual({ 'X-CSRF-Token': 'csrf-456' });
    expect(auth.authFetchOptions({ method: 'POST' }).headers).toEqual({ 'X-CSRF-Token': 'csrf-456' });
  });
});

describe('restoreSession (cookie mode: GET /api/v1/auth/me)', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '#/manage/dashboard';
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = 'csrf_token=csrf-123';
    vi.unstubAllEnvs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** 布好环境并加载 cookie 模式 auth 模块；SERVICE_BASE 经 stubEnv 注入。 */
  async function loadCookieAuth() {
    vi.stubEnv('VITE_SERVICE_API', 'http://manage.example');
    const auth = await loadAuthModule('cookie');
    return auth;
  }

  it('restores the in-memory user via /auth/me without touching storage', async () => {
    const auth = await loadCookieAuth();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ code: 0, message: 'ok', data: { user: USER } }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const user = await auth.restoreSession();

    expect(user).toEqual(USER);
    expect(auth.manageSession.isAuthenticated()).toBe(true);
    // 请求形状：GET {SERVICE_BASE}/api/v1/auth/me，带凭据（会话 Cookie 由浏览器携带）。
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://manage.example/api/v1/auth/me');
    expect(opts.method).toBe('GET');
    expect(opts.credentials).toBe('include');
    // 恢复路径同样不得把任何会话数据写进 localStorage/sessionStorage。
    expect(localStorage.getItem('manage_token')).toBeNull();
    expect(localStorage.getItem('manage_user')).toBeNull();
  });

  it('treats 401 as logged out: keeps memory clean and redirects to login', async () => {
    const auth = await loadCookieAuth();
    // 刷新后内存本就为空（HttpOnly 会话读不到）；会话存活期间的 401 由
    // api/client.ts 拦截器统一清理，restoreSession 只管启动恢复这条路径。
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ code: 1002, message: '未登录' }) })),
    );

    const user = await auth.restoreSession();

    expect(user).toBeNull();
    expect(auth.manageSession.user()).toBeNull();
    expect(auth.manageSession.isAuthenticated()).toBe(false);
    expect(window.location.hash).toBe('#/manage/login?redirect=%2Fmanage%2Fdashboard');
  });

  it('does not navigate when redirectOnFail=false (SSO callback page handles errors)', async () => {
    const auth = await loadCookieAuth();
    window.location.hash = '#/manage/sso/callback?redirect=%2Fmanage%2Finstances%2F1';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ code: 1002, message: '未登录' }) })),
    );

    const user = await auth.restoreSession({ redirectOnFail: false });

    expect(user).toBeNull();
    expect(auth.manageSession.isAuthenticated()).toBe(false);
    expect(window.location.hash).toBe('#/manage/sso/callback?redirect=%2Fmanage%2Finstances%2F1');
  });

  it('treats network failures the same as being logged out', async () => {
    const auth = await loadCookieAuth();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    const user = await auth.restoreSession();

    expect(user).toBeNull();
    expect(auth.manageSession.user()).toBeNull();
    expect(window.location.hash).toBe('#/manage/login?redirect=%2Fmanage%2Fdashboard');
  });

  it('skips the /auth/me round-trip when the user is already in memory', async () => {
    const auth = await loadCookieAuth();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    auth.manageSession.save(undefined, USER);

    const user = await auth.restoreSession();

    expect(user).toEqual(USER);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('restoreSession (storage mode: sync restore from localStorage)', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '#/manage/dashboard';
    vi.unstubAllEnvs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the localStorage user without any network round-trip', async () => {
    const auth = await loadAuthModule('storage');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    auth.manageSession.save('jwt-abc', USER);

    const user = await auth.restoreSession();

    expect(user).toEqual(USER);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/manage/dashboard');
  });

  it('redirects to login when no stored session exists', async () => {
    const auth = await loadAuthModule('storage');

    const user = await auth.restoreSession();

    expect(user).toBeNull();
    expect(window.location.hash).toBe('#/manage/login?redirect=%2Fmanage%2Fdashboard');
  });
});

describe('redirectToLogin deep link preservation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
  });

  it('carries the current deep link (with query) in the redirect parameter', async () => {
    const auth = await loadAuthModule('storage');
    window.location.hash = '#/manage/instances/1?tab=overview';
    auth.redirectToLogin();
    expect(window.location.hash).toBe(
      `#/manage/login?redirect=${encodeURIComponent('/manage/instances/1?tab=overview')}`,
    );
  });

  it('is a no-op when already on the login page', async () => {
    const auth = await loadAuthModule('storage');
    window.location.hash = '#/manage/login';
    auth.redirectToLogin();
    expect(window.location.hash).toBe('#/manage/login');
  });

  it('drops non-station hashes', async () => {
    const auth = await loadAuthModule('storage');
    window.location.hash = '#/';
    auth.redirectToLogin();
    expect(window.location.hash).toBe('#/manage/login?redirect=%2F');
  });
});

describe('resolveAuthMode', () => {
  it('falls back to storage for unknown or absent values', async () => {
    const auth = await loadAuthModule('nonsense');
    expect(auth.AUTH_MODE).toBe('storage');
    expect(auth.resolveAuthMode(undefined)).toBe('storage');
    expect(auth.resolveAuthMode('cookie')).toBe('cookie');
  });
});
