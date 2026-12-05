import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { Drawer } from 'tdesign-vue-next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CommandHelper from './index.vue';

vi.mock('@/service/index', () => ({
  monitorApi: {
    fetchListCmdTypes: vi.fn(async () => ({ types: [], domains: [] })),
    fetchListGlobalCmds: vi.fn(async () => ({ cmds: [], page_response: { count: 0 } })),
    fetchDescribeAction: vi.fn(async () => ({
      cmd_id: '7', ip: ['192.0.2.10'], params: [{ name: 'path', value: '/etc/os-release' }],
    })),
    fetchDescribeCmd: vi.fn(async () => ({
      id: '7', title: 'Read file', is_run: true, user: 'global', params: [{ name: 'path', type: 'string' }],
    })),
    DoActions: vi.fn(),
  },
}));
vi.mock('@/store/modules/user', () => ({ getUserStore: () => ({ userInfo: { login_name: 'test' } }) }));
vi.mock('./drawerContent.vue', () => ({
  default: {
    props: ['data'],
    template: '<div data-test="rerun-form">{{ data.params[0].default }} {{ data.rerunIp[0] }}</div>',
  },
}));
vi.mock('./logsList.vue', () => ({ default: { template: '<div>History</div>' } }));
vi.mock('./confirmForm.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./createForm.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/table-list/components/search-box.vue', () => ({ default: { template: '<div><slot /></div>' } }));

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('command history drawer with the installed TDesign', () => {
  it('keeps an immediately opened rerun form mounted after switching away from history', async () => {
    vi.useFakeTimers();
    const wrapper = mount(CommandHelper, {
      attachTo: document.body,
      global: {
        components: { TDrawer: Drawer },
        stubs: {
          TButton: { template: '<button><slot /></button>' },
          TTabs: true, TTabPanel: true, TForm: true, TFormItem: true,
          TInputAdornment: true, TSelect: true, TInput: true, TPagination: true,
          TRadioButton: true, TRadioGroup: true, TCard: true,
        },
        directives: { loading: () => {} },
        mocks: {
          $route: { path: '/monitor/commandHelper', query: { project_id: '1' } },
          $message: { error: vi.fn() },
        },
      },
    });
    await flushPromises();
    await wrapper.setData({ curTab: '2' });
    await wrapper.vm.handleRerun({ task_id: 'history' });
    await nextTick();
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(wrapper.vm.visible).toBe(true);
    expect(document.querySelector('[data-test="rerun-form"]')?.textContent).toContain('/etc/os-release');
    expect(document.querySelector('[data-test="rerun-form"]')?.textContent).toContain('192.0.2.10');
    const { monitorApi } = await import('@/service/index');
    expect(monitorApi.DoActions).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
