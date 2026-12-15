// 仓库详情页回归：访问已删除/不存在的仓库时只展示空状态，
// 不再向软件包/任务/版本/分发/GPG 子资源接口发请求，也不会重复弹出多次 repository not found。
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RepositoryDetail from './RepositoryDetail.vue';

const mocks = vi.hoisted(() => ({
  route: { query: {} as Record<string, string>, params: { id: '999' } },
  get: vi.fn(),
  list: vi.fn(),
  listAgents: vi.fn(),
  listPackages: vi.fn(),
  listTasks: vi.fn(),
  listRevisions: vi.fn(),
  listDistributions: vi.fn(),
  listGPGKeys: vi.fn(),
  messageError: vi.fn(),
  push: vi.fn(),
}));

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('@/manage/api', () => ({
  downloadFile: vi.fn(),
  manageApi: { listAgents: mocks.listAgents },
  repositoryApi: {
    get: mocks.get,
    list: mocks.list,
    listPackages: mocks.listPackages,
    listTasks: mocks.listTasks,
    listRevisions: mocks.listRevisions,
    listDistributions: mocks.listDistributions,
  },
  repositoryContentApi: {},
  repositoryExtraApi: { listGPGKeys: mocks.listGPGKeys },
  repositoryAIApi: {},
}));

vi.mock('tdesign-vue-next/es/message', () => ({
  MessagePlugin: { error: mocks.messageError, success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

vi.mock('tdesign-vue-next/es/dialog', () => ({
  DialogPlugin: { confirm: vi.fn() },
}));

vi.mock('@/manage/components/SearchBox.vue', () => ({
  default: { template: '<div><slot /></div>' },
}));

vi.mock('@/pages/repository/components/RepositoryAIAnalysisPanel.vue', () => ({
  default: { template: '<div />' },
}));

const slot = { template: '<div><slot /></div>' };
const stubs = {
  TAlert: slot,
  TButton: {
    emits: ['click'],
    template: '<button @click="$emit(\'click\')"><slot /></button>',
  },
  TCollapse: slot,
  TCollapsePanel: slot,
  TDescriptions: slot,
  TDescriptionsItem: slot,
  TDialog: slot,
  TDrawer: slot,
  TDrawer__stub: slot,
  TDropdown: slot,
  TEmpty: {
    props: ['title'],
    template: '<div class="stub-empty">{{ title }}<slot /></div>',
  },
  TForm: slot,
  TFormItem: slot,
  TIcon: slot,
  TInput: slot,
  TInputNumber: slot,
  TLink: slot,
  TLoading: slot,
  TOption: slot,
  TPagination: slot,
  TProgress: slot,
  TRadioButton: slot,
  TRadioGroup: slot,
  TSelect: slot,
  TSpace: slot,
  TSwitch: slot,
  TTabPanel: slot,
  TTable: slot,
  TTabs: slot,
  TTag: slot,
  TTextarea: slot,
};

function mountDetail() {
  return mount(RepositoryDetail, { global: { stubs } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.route.query = {};
  mocks.listAgents.mockResolvedValue({ list: [] });
  mocks.list.mockResolvedValue({ list: [] });
  mocks.listPackages.mockResolvedValue({ list: [], total: 0 });
  mocks.listTasks.mockResolvedValue({ list: [], total: 0 });
  mocks.listRevisions.mockResolvedValue({ list: [], total: 0 });
  mocks.listDistributions.mockResolvedValue({ list: [], total: 0 });
  mocks.listGPGKeys.mockResolvedValue({ list: [] });
});

describe('仓库详情页：仓库不存在', () => {
  it('只查仓库本身并展示空状态，不再请求子资源或弹出重复错误提示', async () => {
    mocks.get.mockRejectedValue(new Error('repository not found'));
    const wrapper = mountDetail();
    await flushPromises();

    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(mocks.get).toHaveBeenCalledWith(999);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.listPackages).not.toHaveBeenCalled();
    expect(mocks.listTasks).not.toHaveBeenCalled();
    expect(mocks.listRevisions).not.toHaveBeenCalled();
    expect(mocks.listDistributions).not.toHaveBeenCalled();
    expect(mocks.listGPGKeys).not.toHaveBeenCalled();
    expect(mocks.messageError).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('仓库不存在或已被删除');
    expect(wrapper.text()).not.toContain('repository not found');
    wrapper.unmount();
  });

  it('带 project_id 时列表回退也未命中：同样展示空状态且不请求子资源', async () => {
    mocks.route.query = { project_id: '1' };
    mocks.get.mockRejectedValue(new Error('repository not found'));
    const wrapper = mountDetail();
    await flushPromises();

    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(mocks.listPackages).not.toHaveBeenCalled();
    expect(mocks.listTasks).not.toHaveBeenCalled();
    expect(mocks.listDistributions).not.toHaveBeenCalled();
    expect(mocks.listGPGKeys).not.toHaveBeenCalled();
    expect(mocks.messageError).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('仓库不存在或已被删除');
    wrapper.unmount();
  });

  it('仓库存在时仍正常加载子资源并渲染详情', async () => {
    mocks.get.mockResolvedValue({
      repository: { id: 999, name: 'demo-repo', package_format: 'rpm', arch: 'x86_64', status: 'READY' },
    });
    const wrapper = mountDetail();
    await flushPromises();

    expect(mocks.listPackages).toHaveBeenCalledTimes(1);
    expect(mocks.listTasks).toHaveBeenCalledTimes(1);
    expect(mocks.listRevisions).toHaveBeenCalledTimes(1);
    expect(mocks.listDistributions).toHaveBeenCalledTimes(1);
    expect(mocks.listGPGKeys).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('demo-repo');
    expect(wrapper.text()).not.toContain('仓库不存在或已被删除');
    wrapper.unmount();
  });
});
