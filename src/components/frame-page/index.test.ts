import { shallowMount } from '@vue/test-utils';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

vi.mock('tdesign-icons-vue-next', () => ({
  RefreshIcon: { name: 'RefreshIcon', template: '<span />' },
}));

let FramePage;

describe('frame page height calculation', () => {
  beforeAll(async () => {
    document.documentElement.style.setProperty('--td-comp-size-xxxl', '64px');
    document.documentElement.style.setProperty('--td-comp-paddingTB-xxl', '16px');
    FramePage = (await import('./index.vue')).default;
  });

  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 900,
      writable: false,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 800,
    });
  });

  it('uses local heights without assigning to window.innerHeight', async () => {
    const wrapper = shallowMount(FramePage, {
      global: {
        mocks: {
          $route: { meta: { framePath: '/embedded' } },
        },
        stubs: {
          TButton: true,
          TLoading: { template: '<div><slot /></div>' },
        },
      },
    });
    (wrapper.vm as any).settingStore.showBreadcrumb = false;

    await nextTick();
    expect(() => (wrapper.vm as any).calcHeight()).not.toThrow();

    const top = 64 + 16 * 2 + 2;
    expect(window.innerHeight).toBe(900);
    expect(wrapper.find('iframe').element.style.height).toBe(`${800 - top}px`);
    expect((wrapper.vm as any).getWrapStyle).toBe(`height: ${900 - top}px`);

    wrapper.unmount();
  });
});
