import { shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Layout from './index.vue';

const { appendTabRouterListMock, initTabRouterListMock, tabRouterStore } = vi.hoisted(() => ({
  appendTabRouterListMock: vi.fn(),
  initTabRouterListMock: vi.fn(),
  tabRouterStore: {
    tabRouterList: [{ path: '/project', title: 'Project', isHome: true }],
  },
}));

vi.mock('vue-router', async () => {
  const { reactive } = await import('vue');
  const route = reactive({
    path: '/project',
    meta: { title: 'Project', keepAlive: true },
    name: 'Project',
  });

  return { useRoute: () => route };
});

vi.mock('@/store/modules/tab-router', () => ({
  getTabRouterStore: () => ({
    ...tabRouterStore,
    appendTabRouterList: appendTabRouterListMock,
    initTabRouterList: initTabRouterListMock,
  }),
}));

vi.mock('./components/LayoutHeader.vue', () => ({
  default: { name: 'LayoutHeader', template: '<header />' },
}));

vi.mock('./components/LayoutContent.vue', () => ({
  default: { name: 'LayoutContent', template: '<main />' },
}));

vi.mock('./components/LayoutSidebar.vue', () => ({
  default: { name: 'LayoutSidebar', template: '<aside />' },
}));

describe('tab router cache restoration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('removes malformed JSON without replacing the default routes', () => {
    localStorage.setItem('tabRouterList', '{broken json');
    const defaultRoutes = [...tabRouterStore.tabRouterList];

    const wrapper = shallowMount(Layout, {
      global: {
        stubs: {
          TAside: true,
          TBackTop: true,
          TContent: true,
          THeader: true,
          TLayout: true,
        },
      },
    });

    expect(localStorage.getItem('tabRouterList')).toBeNull();
    expect(initTabRouterListMock).not.toHaveBeenCalled();
    expect(tabRouterStore.tabRouterList).toEqual(defaultRoutes);
    wrapper.unmount();
  });

  it.each([
    ['null', null],
    ['an object', { path: '/project' }],
    ['an array containing null', [null]],
    ['an array containing a route without path', [{ title: 'Project' }]],
  ])('removes cached %s without replacing the default routes', (_, cachedRoutes) => {
    localStorage.setItem('tabRouterList', JSON.stringify(cachedRoutes));
    const defaultRoutes = [...tabRouterStore.tabRouterList];

    const wrapper = shallowMount(Layout, {
      global: {
        stubs: {
          TAside: true,
          TBackTop: true,
          TContent: true,
          THeader: true,
          TLayout: true,
        },
      },
    });

    expect(localStorage.getItem('tabRouterList')).toBeNull();
    expect(initTabRouterListMock).not.toHaveBeenCalled();
    expect(tabRouterStore.tabRouterList).toEqual(defaultRoutes);
    wrapper.unmount();
  });

  it('restores an array of routes with paths', () => {
    const cachedRoutes = [{ path: '/project' }, { path: '/project/detail', custom: true }];
    localStorage.setItem('tabRouterList', JSON.stringify(cachedRoutes));

    const wrapper = shallowMount(Layout, {
      global: {
        stubs: {
          TAside: true,
          TBackTop: true,
          TContent: true,
          THeader: true,
          TLayout: true,
        },
      },
    });

    expect(initTabRouterListMock).toHaveBeenCalledWith(cachedRoutes);
    expect(localStorage.getItem('tabRouterList')).not.toBeNull();
    wrapper.unmount();
  });
});
