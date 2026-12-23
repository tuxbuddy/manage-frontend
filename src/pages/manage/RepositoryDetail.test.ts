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
  taskLogs: vi.fn(),
  beginUpload: vi.fn(),
  putChunk: vi.fn(),
  completeUpload: vi.fn(),
  abortUpload: vi.fn(),
  analyze: vi.fn(),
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
  repositoryContentApi: {
    taskLogs: mocks.taskLogs,
    beginUpload: mocks.beginUpload,
    putChunk: mocks.putChunk,
    completeUpload: mocks.completeUpload,
    abortUpload: mocks.abortUpload,
  },
  repositoryExtraApi: { listGPGKeys: mocks.listGPGKeys },
  repositoryAIApi: { analyze: mocks.analyze },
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
  default: { template: '<div />', methods: { focusAnalysis: vi.fn() } },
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

describe('仓库任务详情', () => {
  async function openDrawer() {
    mocks.get.mockResolvedValue({ repository: { id: 999, name: 'demo', status: 'READY' } });
    const wrapper = mountDetail();
    await flushPromises();
    const drawer = wrapper.vm as unknown as {
      openTaskDetail: (task: { id: number; status: string }) => Promise<void>;
      openAIAnalysis: () => Promise<void>;
      taskDrawerVisible: boolean;
      taskDetailLogs: string;
      aiAnalysis: { id: number } | null;
      aiError: string;
      aiLoading: boolean;
    };
    return { wrapper, drawer };
  }

  it('切换任务后，迟到的日志和分析结果不能覆盖当前任务', async () => {
    const logs = Promise.withResolvers<unknown>();
    const analysis = Promise.withResolvers<unknown>();
    mocks.taskLogs.mockReturnValueOnce(logs.promise).mockResolvedValueOnce({ list: [{ message: '新日志' }] });
    mocks.analyze.mockReturnValueOnce(analysis.promise).mockResolvedValueOnce({ analysis: { id: 22, session_id: 'b' } });
    const { wrapper, drawer } = await openDrawer();
    const oldLogs = drawer.openTaskDetail({ id: 1, status: 'FAILED' });
    const oldAnalysis = drawer.openAIAnalysis();
    await drawer.openTaskDetail({ id: 2, status: 'FAILED' });
    await drawer.openAIAnalysis();
    logs.resolve({ list: [{ message: '旧日志' }] });
    analysis.resolve({ analysis: { id: 11, session_id: 'a' } });
    await Promise.all([oldLogs, oldAnalysis]);
    expect(drawer.taskDetailLogs).toContain('新日志');
    expect(drawer.taskDetailLogs).not.toContain('旧日志');
    expect(drawer.aiAnalysis?.id).toBe(22);
    expect(mocks.analyze).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('关闭抽屉后丢弃迟到的错误和忙碌状态', async () => {
    mocks.taskLogs.mockResolvedValueOnce({ list: [] });
    const analysis = Promise.withResolvers<unknown>();
    mocks.analyze.mockReturnValueOnce(analysis.promise);
    const { wrapper, drawer } = await openDrawer();
    await drawer.openTaskDetail({ id: 1, status: 'FAILED' });
    const pending = drawer.openAIAnalysis();
    expect(drawer.aiLoading).toBe(true);
    drawer.taskDrawerVisible = false;
    analysis.reject(new Error('先前任务已关闭'));
    await pending;
    expect(drawer.aiLoading).toBe(false);
    expect(drawer.aiError).toBe('');
    expect(drawer.aiAnalysis).toBeNull();
    wrapper.unmount();
  });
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

describe('仓库软件包分片上传', () => {
  async function prepareUpload() {
    mocks.get.mockResolvedValue({ repository: { id: 999, name: 'demo', status: 'READY' } });
    const chunkSize = 4;
    const file = new File(['12345'], 'test.rpm');
    vi.spyOn(file, 'slice');
    mocks.beginUpload.mockResolvedValue({
      upload: { id: 12, repository_id: 999, size: file.size, chunk_size: chunkSize, total_chunks: 2 },
    });
    mocks.abortUpload.mockResolvedValue({ ok: true });
    const wrapper = mountDetail();
    await flushPromises();
    const uploader = wrapper.vm as unknown as {
      onUploadFile: (event: Event) => Promise<void>;
      uploadState: { percent: number; done: boolean; error: string };
    };
    const event = { target: { files: [file], value: 'test.rpm' } } as unknown as Event;
    return { wrapper, uploader, event, file, chunkSize };
  }

  it('首片确认后才发送第二片，全部成功才入库', async () => {
    const { wrapper, uploader, event, file, chunkSize } = await prepareUpload();
    const first = Promise.withResolvers<void>();
    mocks.putChunk.mockReturnValueOnce(first.promise).mockResolvedValueOnce(undefined);
    const pending = uploader.onUploadFile(event);
    await flushPromises();
    expect(mocks.putChunk).toHaveBeenCalledOnce();
    expect(mocks.putChunk).toHaveBeenCalledWith(999, 12, 0, expect.any(Blob));
    expect(file.slice).toHaveBeenCalledTimes(1);
    expect(mocks.completeUpload).not.toHaveBeenCalled();
    first.resolve();
    await pending;
    expect(file.slice).toHaveBeenLastCalledWith(chunkSize, file.size);
    expect(mocks.putChunk).toHaveBeenLastCalledWith(999, 12, 1, expect.any(Blob));
    expect(mocks.completeUpload).toHaveBeenCalledWith(999, 12);
    expect(mocks.abortUpload).not.toHaveBeenCalled();
    expect(uploader.uploadState).toMatchObject({ percent: 100, done: true, error: '' });
    wrapper.unmount();
  });

  it('首片失败时终止上传并清理临时文件', async () => {
    const { wrapper, uploader, event } = await prepareUpload();
    mocks.putChunk.mockRejectedValueOnce(new Error('断开连接'));
    await uploader.onUploadFile(event);
    expect(mocks.putChunk).toHaveBeenCalledOnce();
    expect(mocks.completeUpload).not.toHaveBeenCalled();
    expect(mocks.abortUpload).toHaveBeenCalledWith(999, 12);
    expect(uploader.uploadState).toMatchObject({ done: false, error: '断开连接' });
    wrapper.unmount();
  });
});
