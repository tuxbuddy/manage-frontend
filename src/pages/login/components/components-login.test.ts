import { createHash } from 'node:crypto';
import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from './components-login.vue';

const { login } = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock('@/store/modules/user', () => ({ getUserStore: () => ({ login }) }));

const Form = defineComponent({
  name: 'FormStub',
  emits: ['submit'],
  /** 构造只保留插槽的登录表单测试组件。 */
  setup(_props, { slots }) {
    return () => h('form', slots.default?.());
  },
});
const Button = defineComponent({
  props: ['loading', 'disabled'],
  /** 显示登录按钮的加载与禁用状态。 */
  setup(props, { slots }) {
    return () => h('button', { disabled: props.disabled, 'aria-busy': props.loading }, slots.default?.());
  },
});
/** 挂载登录组件并注入受控的表单和按钮替身。 */
function setup() {
  return mount(Login, {
    global: { stubs: { TForm: Form, TFormItem: { template: '<div><slot /></div>' }, TInput: true, TButton: Button } },
  });
}
beforeEach(() => login.mockReset());

describe('login submit feedback', () => {
  it('preserves the legacy UTF-8 digest expected by the sign-in API', async () => {
    const page = setup();
    const value = 'fixture-本地账号';
    page.findAllComponents({ name: 'TInput' })[1].vm.$emit('update:modelValue', value);
    page.findComponent(Form).vm.$emit('submit', { validateResult: true });
    await flushPromises();
    expect(login).toHaveBeenCalledWith(expect.objectContaining({
      password: createHash('sha512').update(value).digest('hex'),
    }));
    page.unmount();
  });

  it('blocks repeated clicks while a login request is pending', async () => {
    let finish!: () => void;
    login.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const page = setup();
    const form = page.findComponent(Form);
    form.vm.$emit('submit', { validateResult: true });
    form.vm.$emit('submit', { validateResult: true });
    await flushPromises();
    expect(login).toHaveBeenCalledTimes(1);
    expect(page.find('button').attributes('disabled')).toBeDefined();
    expect(page.find('button').text()).toBe('正在登录');
    finish();
    await flushPromises();
    expect(page.find('button').attributes('disabled')).toBeUndefined();
    page.unmount();
  });

  it('restores the login button after a rejected request', async () => {
    login.mockRejectedValueOnce({ msg: '账号已被锁定' });
    const page = setup();
    page.findComponent(Form).vm.$emit('submit', { validateResult: true });
    await flushPromises();
    expect(page.find('button').text()).toBe('登录');
    expect(page.find('button').attributes('disabled')).toBeUndefined();
    page.unmount();
  });

  it('does not send an invalid form', async () => {
    const page = setup();
    page.findComponent(Form).vm.$emit('submit', { validateResult: false });
    await flushPromises();
    expect(login).not.toHaveBeenCalled();
    page.unmount();
  });
});
