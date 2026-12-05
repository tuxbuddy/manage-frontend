import { shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import List from './list.vue';

const { getListKernelReleasesMock, getOSNameListMock } = vi.hoisted(() => ({
  getListKernelReleasesMock: vi.fn(),
  getOSNameListMock: vi.fn(),
}));

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue')>()),
  onMounted: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/instance', query: {} }),
  useRouter: () => ({
    currentRoute: { value: { query: {} } },
    push: vi.fn(),
    resolve: vi.fn(),
  }),
}));

vi.mock('@/service/index', () => ({
  projectsApi: {
    getListKernelReleases: getListKernelReleasesMock,
    getOSNameList: getOSNameListMock,
  },
}));

vi.mock('@/config/global', () => ({
  GLOBAL_TERMS: { CLUSTER: 'cluster', INSTANCE: 'instance' },
  INSTANCE_AGENT_STATUS_OPTIONS: {},
  INSTANCE_STATUS_OPTIONS: {},
}));

vi.mock('@/store/modules/user', () => ({
  getUserStore: () => ({ allProjectList: [] }),
}));

vi.mock('@/hooks/useDynamicTableHeight', () => ({
  useDynamicTableHeight: () => ({ tableHeight: 600 }),
}));

vi.mock('tdesign-vue-next', () => ({
  DialogPlugin: { confirm: vi.fn() },
  MessagePlugin: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('./addForm.vue', () => ({
  default: { name: 'AddForm', template: '<div />' },
}));

vi.mock('@/components/table-list/components/tool-box.vue', () => ({
  default: { name: 'ToolBox', template: '<div />' },
}));

vi.mock('@/components/table-list/components/search-box.vue', () => ({
  default: { name: 'SearchBox', template: '<div><slot /></div>' },
}));

const CascaderStub = {
  name: 'TCascader',
  props: ['load'],
  template: '<div />',
};

const SearchBoxStub = {
  name: 'SearchBox',
  template: '<div><slot /></div>',
};

const getLoaders = () => {
  const wrapper = shallowMount(List, {
    global: {
      stubs: {
        SearchBox: SearchBoxStub,
        TCascader: CascaderStub,
      },
    },
  });
  const cascaders = wrapper.findAllComponents(CascaderStub);

  return cascaders.map((cascader) => cascader.props('load'));
};

const observeSettlement = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      (value) => ({ status: 'resolved', value }),
      (error) => ({ status: 'rejected', error }),
    ),
    new Promise((resolve) => {
      setTimeout(() => resolve({ status: 'pending' }), 0);
    }),
  ]);

describe('instance version cascader loaders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['OS', 0, getOSNameListMock],
    ['kernel', 1, getListKernelReleasesMock],
  ])('resolves an empty node list when the %s API returns no versions', async (_name, loaderIndex, apiMock) => {
    apiMock.mockResolvedValue({ versions: [] });
    const loaders = getLoaders();

    await expect(observeSettlement(loaders[loaderIndex]({ value: 'version' }))).resolves.toEqual({
      status: 'resolved',
      value: [],
    });
  });

  it.each([
    ['OS', 0, getOSNameListMock],
    ['kernel', 1, getListKernelReleasesMock],
  ])('rejects when the %s API request fails', async (_name, loaderIndex, apiMock) => {
    const error = new Error('request failed');
    apiMock.mockRejectedValue(error);
    const loaders = getLoaders();

    await expect(observeSettlement(loaders[loaderIndex]({ value: 'version' }))).resolves.toEqual({
      status: 'rejected',
      error,
    });
  });
});
