import { beforeEach, describe, expect, it, vi } from 'vitest';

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
});

describe('resolveAuthMode', () => {
  it('falls back to storage for unknown or absent values', async () => {
    const auth = await loadAuthModule('nonsense');
    expect(auth.AUTH_MODE).toBe('storage');
    expect(auth.resolveAuthMode(undefined)).toBe('storage');
    expect(auth.resolveAuthMode('cookie')).toBe('cookie');
  });
});
