import { defineComponent } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ResetPassword from './reset-password.vue';

const { logoutMock, modifyPasswordMock, routerPushMock, successMock, userStoreMock } = vi.hoisted(() => {
  const logout = vi.fn().mockResolvedValue(undefined);
  return {
    logoutMock: logout,
    modifyPasswordMock: vi.fn(),
    routerPushMock: vi.fn(),
    successMock: vi.fn(),
    userStoreMock: {
      userInfo: { login_name: 'admin' },
      logout,
    },
  };
});

vi.mock('@/service/index', () => ({
  userApi: {
    ModifyUserPassword: modifyPasswordMock,
  },
}));

vi.mock('@/store/modules/user', () => ({
  getUserStore: () => userStoreMock,
}));

vi.mock('vue-router', () => ({
  useRouter: () => ({
    back: vi.fn(),
    push: routerPushMock,
  }),
}));

vi.mock('tdesign-vue-next', () => ({
  MessagePlugin: {
    error: vi.fn(),
    success: successMock,
  },
}));

const TFormStub = defineComponent({
  name: 'TForm',
  emits: ['submit'],
  template: '<form><slot /></form>',
});

describe('reset password', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('logs out before redirecting after a successful password reset', async () => {
    modifyPasswordMock.mockResolvedValue({ success: true });
    const wrapper = mount(ResetPassword, {
      global: {
        components: {
          TForm: TFormStub,
        },
        stubs: {
          BrowseIcon: true,
          BrowseOffIcon: true,
          CardInfo: { template: '<div><slot /></div>' },
          LockOnIcon: true,
          TButton: { template: '<button><slot /></button>' },
          TFormItem: { template: '<div><slot /></div>' },
          TInput: true,
          TSpace: { template: '<div><slot /></div>' },
          UserIcon: true,
        },
      },
    });

    wrapper.findComponent(TFormStub).vm.$emit('submit', { validateResult: true });
    await flushPromises();

    expect(modifyPasswordMock).toHaveBeenCalledOnce();
    expect(successMock).toHaveBeenCalledOnce();
    expect(logoutMock).toHaveBeenCalledOnce();
    expect(routerPushMock).toHaveBeenCalledWith('/login');
    expect(logoutMock.mock.invocationCallOrder[0]).toBeLessThan(routerPushMock.mock.invocationCallOrder[0]);
  });
});
