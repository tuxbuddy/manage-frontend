import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

import { USER_INFO } from '@/config/global';
import router from '@/router/index';
import { useUserStore, mergeProjectList } from './user';

const { getUserInfoMock, loginMock, messageErrorMock, queryProjectListMock } = vi.hoisted(() => ({
  getUserInfoMock: vi.fn(),
  loginMock: vi.fn(),
  messageErrorMock: vi.fn(),
  queryProjectListMock: vi.fn(),
}));

vi.mock('@/service/user', () => ({
  default: {
    getUserInfo: getUserInfoMock,
    login: loginMock,
  },
}));
vi.mock('@/service/project', () => ({
  default: {
    queryProjectList: queryProjectListMock,
  },
}));

vi.mock('@/router/index', () => ({
  default: {
    currentRoute: { value: { query: {} } },
    replace: vi.fn(),
  },
}));

vi.mock('tdesign-vue-next', () => ({
  MessagePlugin: {
    success: vi.fn(),
    error: messageErrorMock,
  },
}));

vi.mock('js-cookie', () => ({
  default: {
    set: vi.fn(),
  },
}));

describe('mergeProjectList', () => {
  it('includes parent_project when projects is empty', () => {
    const parent = { id: 1, name: '默认' };
    expect(mergeProjectList({ parent_project: parent, projects: [] })).toEqual([parent]);
  });

  it('deduplicates parent_project from projects', () => {
    const parent = { id: 1, name: '默认' };
    const child = { id: 2, name: '业务部' };
    expect(mergeProjectList({ parent_project: parent, projects: [parent, child] })).toEqual([parent, child]);
  });
});

describe('user store login redirect', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('redirects to dashboard when only parent_project is returned', async () => {
    loginMock.mockResolvedValue({ jwt_token: 'token', jwt_key: 'X-Token', user: { login_name: 'admin' } });
    queryProjectListMock.mockResolvedValue({ parent_project: { id: 1, name: '默认' }, projects: [] });

    const store = useUserStore();
    await store.login({ loginname: 'admin', password: 'pass' });
    await vi.advanceTimersByTimeAsync(500);

    expect(router.replace).toHaveBeenCalledWith('/overview/dashboard?project_id=1');
  });
});

describe('user store login', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('waits for the login request before resolving', async () => {
    let resolveLogin: (value: unknown) => void;
    loginMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLogin = resolve;
      }),
    );
    const store = useUserStore();

    const loginPromise = store.login({ loginname: 'admin', password: 'hashed' });
    let settled = false;
    loginPromise.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(settled).toBe(false);

    resolveLogin!({ jwt_token: 'token', jwt_key: 'X-Token', user: { login_name: 'admin' } });
    await loginPromise;

    expect(store.token).toBe('token');
    expect(store.requestHeader).toBe('X-Token');
  });

  it('propagates login failures to the caller', async () => {
    const error = { msg: 'invalid credentials' };
    loginMock.mockRejectedValue(error);
    const store = useUserStore();

    await expect(store.login({ loginname: 'admin', password: 'bad' })).rejects.toBe(error);
    expect(messageErrorMock).toHaveBeenCalledWith(error.msg);
  });
});

describe('user store userInfo state', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it('keeps userInfo as an object while persisting JSON', () => {
    const store = useUserStore();
    const userInfo = { id: 7, login_name: 'operator' };

    store.setUserInfo(userInfo);

    expect(store.userInfo).toEqual(userInfo);
    expect(typeof store.userInfo).toBe('object');
    expect(localStorage.getItem(USER_INFO)).toBe(JSON.stringify(userInfo));
  });

  it('restores a valid userInfo object from localStorage', () => {
    const userInfo = { id: 7, login_name: 'operator' };
    localStorage.setItem(USER_INFO, JSON.stringify(userInfo));

    const store = useUserStore();

    expect(store.userInfo).toEqual(userInfo);
    expect(localStorage.getItem(USER_INFO)).toBe(JSON.stringify(userInfo));
  });

  it.each([
    ['malformed JSON', '{bad-json'],
    ['null', 'null'],
    ['an array', '[]'],
    ['a string', '"operator"'],
    ['a number', '7'],
  ])('removes cached %s and falls back to an empty object', (_name, cachedValue) => {
    localStorage.setItem(USER_INFO, cachedValue);

    const store = useUserStore();

    expect(store.userInfo).toEqual({});
    expect(localStorage.getItem(USER_INFO)).toBeNull();
  });

  it('resets userInfo to an empty object', () => {
    const store = useUserStore();
    store.setUserInfo({ id: 7, login_name: 'operator' });

    store.removeUserInfo();

    expect(store.userInfo).toEqual({});
    expect(localStorage.getItem(USER_INFO)).toBeNull();
  });

  it('waits for getUserInfo and propagates failures', async () => {
    let resolveRequest: (value: unknown) => void;
    getUserInfoMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    const store = useUserStore();
    const request = store.getUserInfo();
    let settled = false;
    request.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    resolveRequest!({ user: { id: 8, login_name: 'operator' } });
    await request;
    expect(store.userInfo).toEqual({ id: 8, login_name: 'operator' });

    const error = new Error('user request failed');
    getUserInfoMock.mockRejectedValueOnce(error);
    await expect(store.getUserInfo()).rejects.toBe(error);
  });
});
