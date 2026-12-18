import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from './Login.vue';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const routeState = vi.hoisted(() => ({ path: '/manage/login', query: {} as Record<string, unknown> }));
const manageApi = vi.hoisted(() => ({ oidcStatus: vi.fn(), login: vi.fn() }));
const manageSession = vi.hoisted(() => ({ save: vi.fn(), clear: vi.fn() }));

vi.mock('vue-router', () => ({ useRoute: () => routeState, useRouter: () => router }));
vi.mock('@/manage/api', () => ({ manageApi, manageSession }));
vi.mock('@/manage/notify', () => ({ notifyError: vi.fn() }));
vi.mock('@/manage/projectScope', () => ({ resetProjectScope: vi.fn() }));
vi.mock('tdesign-vue-next/es/message', () => ({ MessagePlugin: { success: vi.fn() } }));

const TButton = defineComponent({
  name: 'TButton',
  emits: ['click'],
  setup(_, { emit, slots }) {
    return () => h('button', { onClick: () => emit('click') }, slots.default?.());
  },
});
const TIcon = defineComponent({ name: 'TIcon', setup: () => () => h('span') });
const TForm = defineComponent({
  name: 'TForm',
  setup(_, { slots }) {
    return () => h('form', slots.default?.());
  },
});

const stubs = {
  TButton,
  TIcon,
  TForm,
  TFormItem: { template: '<div><slot /></div>' },
  TInput: true,
};

async function mountLogin(query: Record<string, unknown> = {}, enabled = true) {
  routeState.query = query;
  manageApi.oidcStatus.mockResolvedValue({ enabled });
  const wrapper = mount(Login, { global: { stubs } });
  await flushPromises();
  return wrapper;
}

describe('manage login SSO entry', () => {
  beforeEach(() => {
    router.push.mockReset();
    router.replace.mockReset();
    router.push.mockResolvedValue(undefined);
    router.replace.mockResolvedValue(undefined);
    manageApi.oidcStatus.mockReset();
    manageApi.login.mockReset();
    manageSession.save.mockReset();
    manageSession.clear.mockReset();
  });

  it('renders no SSO block when OIDC is disabled (local login unchanged)', async () => {
    const wrapper = await mountLogin({ redirect: '/manage/instances/1' }, false);
    expect(wrapper.find('.login-sso').exists()).toBe(false);
    expect(wrapper.find('.login-divider').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('统一身份登录');
    expect(wrapper.text()).toContain('登录');
    wrapper.unmount();
  });

  it('renders SSO primary button + local fallback divider when enabled and preserves redirect', async () => {
    const wrapper = await mountLogin({ redirect: '/manage/instances/1?tab=overview' }, true);
    expect(wrapper.find('.login-sso').exists()).toBe(true);
    expect(wrapper.text()).toContain('统一身份登录（SSO）');
    expect(wrapper.text()).toContain('使用企业统一身份账号登录');
    expect(wrapper.find('.login-divider').text()).toContain('或使用本地账号');

    await wrapper.find('.login-sso button').trigger('click');
    expect(router.push).toHaveBeenCalledWith({
      path: '/manage/sso/redirect',
      query: { redirect: '/manage/instances/1?tab=overview' },
    });
    wrapper.unmount();
  });

  it('keeps the legacy sso_error banner as fallback and strips it from the query', async () => {
    const wrapper = await mountLogin({ sso_error: 'state_invalid', redirect: '/manage/instances/1' }, true);
    expect(wrapper.find('.login-error').text()).toContain('登录请求已过期或无效，请重新登录');
    expect(router.replace).toHaveBeenCalledWith({
      path: '/manage/login',
      query: { redirect: '/manage/instances/1' },
    });
    wrapper.unmount();
  });
});
