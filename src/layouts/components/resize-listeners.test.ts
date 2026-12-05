import { shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SearchBox from '@/components/table-list/components/search-box.vue';
import SideNav from './SideNav.vue';

const { settingStore } = vi.hoisted(() => ({
  settingStore: {
    isSidebarCompact: false,
    showSidebarCompact: vi.fn(),
    toggleSidebarCompact: vi.fn(),
  },
}));

vi.mock('@/store/modules/setting', () => ({
  getSettingStore: () => settingStore,
}));

describe('layout resize listeners', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('keeps both resize handlers active and removes each handler with its component', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const sideNav = shallowMount(SideNav, {
      props: { menu: [] },
      global: {
        mocks: {
          $route: { path: '/instance' },
          $router: { push: vi.fn() },
        },
        stubs: {
          TButton: true,
          TMenu: true,
        },
      },
    });
    const searchBox = shallowMount(SearchBox, {
      global: {
        stubs: { TButton: true },
      },
    });

    const resizeHandlers = addSpy.mock.calls
      .filter(([event]) => event === 'resize')
      .map(([, handler]) => handler);
    expect(resizeHandlers).toHaveLength(2);
    expect(resizeHandlers[0]).not.toBe(resizeHandlers[1]);

    sideNav.unmount();
    expect(removeSpy).toHaveBeenCalledWith('resize', resizeHandlers[0]);
    expect(removeSpy).not.toHaveBeenCalledWith('resize', resizeHandlers[1]);

    searchBox.unmount();
    expect(removeSpy).toHaveBeenCalledWith('resize', resizeHandlers[1]);
  });
});
