import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SsoRedirect from './SsoRedirect.vue';
import SsoCallback from './SsoCallback.vue';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const routeState = vi.hoisted(() => ({ query: {} as Record<string, unknown> }));
vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => router,
}));
const restoreSession = vi.hoisted(() => vi.fn());
vi.mock('@/manage/auth', () => ({ restoreSession }));
const resetProjectScope = vi.hoisted(() => vi.fn());
vi.mock('@/manage/projectScope', () => ({ resetProjectScope }));

const TButton = defineComponent({
  name: 'TButton',
  emits: ['click'],
  setup(_, { emit, slots }) {
    return () => h('button', { onClick: () => emit('click') }, slots.default?.());
  },
});
const TIcon = defineComponent({ name: 'TIcon', setup: () => () => h('span') });

const USER = {
  id: 1,
  username: 'admin',
  display_name: 'Admin',
  is_super_admin: true,
  status: 1,
  created_at: 1767225600,
};

const stubs = { TButton, TIcon };

describe('SsoRedirect', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    router.push.mockReset();
    router.replace.mockReset();
    router.push.mockResolvedValue(undefined);
    router.replace.mockResolvedValue(undefined);
    routeState.query = {};
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders transition state and cancel returns to login preserving redirect', async () => {
    routeState.query = { redirect: '/manage/instances/1' };
    const wrapper = mount(SsoRedirect, { global: { stubs } });
    expect(wrapper.text()).toContain('正在前往统一身份登录');
    expect(wrapper.text()).toContain('即将跳转到企业统一身份认证平台');
    await wrapper.find('button').trigger('click');
    expect(router.replace).toHaveBeenCalledWith({
      path: '/manage/login',
      query: { redirect: '/manage/instances/1' },
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('SsoCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    router.push.mockReset();
    router.replace.mockReset();
    router.push.mockResolvedValue(undefined);
    router.replace.mockResolvedValue(undefined);
    restoreSession.mockReset();
    resetProjectScope.mockReset();
    routeState.query = {};
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows mapped error message and actions for sso_error', async () => {
    routeState.query = { sso_error: 'state_invalid', redirect: '/manage/instances/1' };
    const wrapper = mount(SsoCallback, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('统一身份登录未完成');
    expect(wrapper.text()).toContain('登录请求已过期或无效，请重新登录');
    expect(wrapper.text()).toContain('state_invalid');
    const buttons = wrapper.findAll('button');
    await buttons[0].trigger('click');
    expect(router.push).toHaveBeenCalledWith({
      path: '/manage/sso/redirect',
      query: { redirect: '/manage/instances/1' },
    });
    await buttons[1].trigger('click');
    expect(router.replace).toHaveBeenCalledWith({
      path: '/manage/login',
      query: { redirect: '/manage/instances/1' },
    });
  });

  it('restores session, shows success, and replaces to safe target', async () => {
    routeState.query = { redirect: '/manage/instances/1?tab=overview' };
    restoreSession.mockResolvedValue(USER);
    const wrapper = mount(SsoCallback, { global: { stubs } });
    await flushPromises();
    expect(restoreSession).toHaveBeenCalledWith({ redirectOnFail: false });
    expect(resetProjectScope).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('登录成功');
    await vi.advanceTimersByTimeAsync(400);
    expect(router.replace).toHaveBeenCalledWith('/manage/instances/1?tab=overview');
  });

  it('shows restore failure with local-login fallback', async () => {
    routeState.query = { redirect: '//evil.example/x' };
    restoreSession.mockResolvedValue(null);
    const wrapper = mount(SsoCallback, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('会话恢复失败');
    expect(router.replace).not.toHaveBeenCalled();
    const buttons = wrapper.findAll('button');
    await buttons[1].trigger('click');
    expect(router.replace).toHaveBeenCalledWith('/manage/login');
  });
});
