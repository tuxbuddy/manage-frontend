import { beforeEach, describe, expect, it, vi } from 'vitest';
import CommandHelper from './index.vue';
import DrawerContent from './drawerContent.vue';
import {
  commandErrorMessage,
  commandParameters,
  commandTargetIPs,
  loadCommandRerunTargets,
  missingCommandParameters,
  prepareCommandRerun,
  selectedCommandInstances,
  serializeCommandParameters,
} from './rerun';

const { monitorApi, projectsApi } = vi.hoisted(() => ({
  monitorApi: {
    fetchDescribeAction: vi.fn(),
    fetchDescribeCmd: vi.fn(),
    buildActionCmd: vi.fn(),
    DoActions: vi.fn(),
  },
  projectsApi: { getInstanceList: vi.fn() },
}));
vi.mock('@/service/index', () => ({ monitorApi, projectsApi }));
vi.mock('@/store/modules/user', () => ({ getUserStore: () => ({ userInfo: {} }) }));
vi.mock('@/components/code-editor/index.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/table-list/components/search-box.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./logsList.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./confirmForm.vue', () => ({ default: { template: '<div />' } }));
vi.mock('./createForm.vue', () => ({ default: { template: '<div />' } }));

beforeEach(() => vi.clearAllMocks());

/** registerCommandCases1Part1：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerCommandCases1Part1() {
  it('clones historical parameters without losing zero, false or empty values', () => {
    const source = {
      id: '25',
      is_run: true,
      params: [
        { name: 'count', default: 7 },
        { name: 'enabled', type: 'if', default: true },
        { name: 'text', default: 'old' },
      ],
    };
    const result = prepareCommandRerun(source, {
      params: JSON.stringify([
        { name: 'count', value: 0 },
        { name: 'enabled', value: false },
        { name: 'text', value: '' },
      ]),
      ip: '192.0.2.1, 192.0.2.2',
    });
    const parameters = commandParameters(result.params);
    expect(parameters.map((parameter) => parameter.value)).toEqual([0, false, '']);
    expect(source.params[0].default).toBe(7);
    expect(result.rerunIp).toEqual(['192.0.2.1', '192.0.2.2']);
    expect(missingCommandParameters(parameters.map((parameter) => ({ ...parameter, need: true })))).toEqual(['text']);
    expect(serializeCommandParameters(parameters).map((parameter) => parameter.value)).toEqual(['0', 'false', '']);
  });

  it('keeps custom shell content editable and handles a command without parameters', () => {
    expect(commandParameters([{ name: 'sh', value: 'printf ok' }])[0]).toMatchObject({
      type: 'textarea',
      value: 'printf ok',
    });
    expect(commandParameters()).toEqual([]);
    expect(commandParameters([{ name: 'x', default: null, value: 'stale' }])[0].value).toBe('');
  });

  it('rejects invalid history and respects the backend execution capability', () => {
    expect(() => prepareCommandRerun({ id: 25, is_run: true }, { params: 'invalid' })).toThrow('历史任务参数格式无效');
    expect(() => prepareCommandRerun({ id: 25, is_run: true }, { params: '{}' })).toThrow('历史任务参数格式无效');
    expect(() => prepareCommandRerun({ id: 25, is_run: false }, {})).toThrow('不支持下发执行');
    expect(() => prepareCommandRerun({ id: 25, is_run: true }, { params: [{ value: 'x' }] })).toThrow('缺少名称');
    const empty = prepareCommandRerun(
      { id: 25, is_run: true, params: [{ name: 'x', default: 'old' }] },
      { params: [{ name: 'x' }] },
    );
    expect(commandParameters(empty.params)[0].value).toBe('');
  });

  it('normalizes target addresses and uses readable API/local error messages', () => {
    expect(commandTargetIPs('192.0.2.1;192.0.2.2 | 192.0.2.1')).toEqual(['192.0.2.1', '192.0.2.2']);
    expect(commandErrorMessage({ msg: '接口失败' }, '兜底')).toBe('接口失败');
    expect(commandErrorMessage(new Error('表单失败'), '兜底')).toBe('表单失败');
    expect(commandErrorMessage({}, '兜底')).toBe('兜底');
  });
}

/** registerCommandCases1Part2：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerCommandCases1Part2() {
  it('loads explicitly requested rerun targets across pages rather than the visible table page', async () => {
    const ips = ['192.0.2.21', '192.0.2.22', '192.0.2.23'];
    const loadPage = vi
      .fn()
      .mockResolvedValueOnce({ instances: ips.slice(0, 2).map((ip) => ({ ip })), page_response: { count: '3' } })
      .mockResolvedValueOnce({ instances: [{ ip: ips[2] }], page_response: { count: '3' } });
    const result = await loadCommandRerunTargets(ips, loadPage, 2);
    expect(loadPage.mock.calls).toEqual([[1], [2]]);
    expect(result.instances.map((instance) => instance.ip)).toEqual(ips);
    expect(result.missing).toEqual([]);
  });

  it('reports absent targets and stops a repeated page without looping forever', async () => {
    const loadPage = vi.fn().mockResolvedValue({ instances: [{ ip: '192.0.2.1' }], page_response: { count: '50' } });
    const result = await loadCommandRerunTargets(['192.0.2.1', '192.0.2.2'], loadPage, 1);
    expect(loadPage).toHaveBeenCalledTimes(2);
    expect(result.missing).toEqual(['192.0.2.2']);
  });

  it('continues past a page without matching targets', async () => {
    const loadPage = vi
      .fn()
      .mockResolvedValueOnce({ instances: [{ ip: '192.0.2.1' }], page_response: { count: '2' } })
      .mockResolvedValueOnce({ instances: [{ ip: '192.0.2.21' }], page_response: { count: '2' } });
    const result = await loadCommandRerunTargets(['192.0.2.21'], loadPage, 1);
    expect(loadPage.mock.calls).toEqual([[1], [2]]);
    expect(result.missing).toEqual([]);
  });

  it('retains off-page selected rows but honors explicit deselection', () => {
    expect(
      selectedCommandInstances(['192.0.2.21'], [{ ip: '192.0.2.21', asset_id: 'old' }, { ip: '192.0.2.1' }]),
    ).toEqual([{ ip: '192.0.2.21', asset_id: 'old' }]);
    expect(selectedCommandInstances([], [{ ip: '192.0.2.21' }])).toEqual([]);
  });

  it('continues past empty pages when the reported total includes later targets', async () => {
    const loadPage = vi.fn()
      .mockResolvedValueOnce({ instances: [], page_response: { count: '3' } })
      .mockResolvedValueOnce({ instances: [], page_response: { count: '3' } })
      .mockResolvedValueOnce({ instances: [{ ip: '192.0.2.21' }], page_response: { count: '3' } });
    const result = await loadCommandRerunTargets(['192.0.2.21'], loadPage, 1);
    expect(loadPage.mock.calls).toEqual([[1], [2], [3]]);
    expect(result.missing).toEqual([]);
  });

  it('bounds empty-page recovery to the first total even when totals keep increasing', async () => {
    const loadPage = vi.fn()
      .mockResolvedValueOnce({ instances: [], page_response: { count: '2' } })
      .mockResolvedValue({ instances: [], page_response: { count: '100' } });
    const result = await loadCommandRerunTargets(['192.0.2.21'], loadPage, 1);
    expect(loadPage.mock.calls).toEqual([[1], [2]]);
    expect(result.missing).toEqual(['192.0.2.21']);
  });

  it.each([0, -1, NaN, Infinity, 1.5])('rejects invalid page size %s before requesting targets', async (pageSize) => {
    const loadPage = vi.fn();
    await expect(loadCommandRerunTargets(['192.0.2.21'], loadPage, pageSize)).rejects.toThrow('分页大小无效');
    expect(loadPage).not.toHaveBeenCalled();
  });
}

/** registerCommandCases1Part3：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerCommandCases1Part3() {
  it('does not request pages without targets and stops with a missing or invalid total', async () => {
    const loadPage = vi.fn().mockResolvedValue({ instances: [], page_response: { count: 'invalid' } });
    expect(await loadCommandRerunTargets([], loadPage, 20)).toEqual({ instances: [], missing: [] });
    expect(loadPage).not.toHaveBeenCalled();
    expect((await loadCommandRerunTargets(['192.0.2.21'], loadPage, 20)).missing).toEqual(['192.0.2.21']);
    expect(loadPage).toHaveBeenCalledTimes(1);
  });
}

describe('command rerun data', () => {
  registerCommandCases1Part1();
  registerCommandCases1Part2();
  registerCommandCases1Part3();
});

/** 构造命令重试交互的独立测试上下文。 */
function commandContext() {
  const { methods } = CommandHelper as any;
  const context: any = {
    detailData: { id: '25', is_run: true },
    initIp: null,
    previewLoading: false,
    submitLoading: false,
    rerunLoading: false,
    visible: true,
    $route: { query: { project_id: '3' }, path: '/monitor/commandHelper' },
    $refs: {
      drawerContent: { paramsList: [{ name: 'count', value: 0, need: true }], selectedRowKeys: [{ ip: '192.0.2.21' }] },
    },
    $message: { error: vi.fn(), warning: vi.fn() },
    $router: { push: vi.fn() },
    $nextTick: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
    handlerClose: vi.fn(),
  };
  context.commandForm = methods.commandForm.bind(context);
  context.prepareCommand = methods.prepareCommand.bind(context);
  return context;
}

/** registerCommandCases2Part1：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerCommandCases2Part1() {
  it('uses the loaded command ID after rerun even when the URL has no id', async () => {
    const context = commandContext();
    monitorApi.buildActionCmd.mockResolvedValueOnce({ cmd: 'printf ok' });
    await (CommandHelper as any).methods.handlerConfirm.call(context);
    expect(monitorApi.buildActionCmd).toHaveBeenCalledWith({
      cmd_id: '25',
      project_id: 3,
      params: [{ name: 'count', value: '0' }],
    });
    expect(monitorApi.DoActions).not.toHaveBeenCalled();
    expect(context.confirmData.request.ip).toEqual(['192.0.2.21']);
  });

  it('does not execute when opening a historical task', async () => {
    const context = commandContext();
    monitorApi.fetchDescribeAction.mockResolvedValueOnce({
      cmd_id: '25',
      params: '[{"name":"count","value":0}]',
      ip: '192.0.2.21',
    });
    monitorApi.fetchDescribeCmd.mockResolvedValueOnce({
      id: '25',
      is_run: true,
      user: 'admin',
      params: [{ name: 'count', default: '2' }],
    });
    await (CommandHelper as any).methods.handleRerun.call(context, { task_id: 'history' });
    expect(context.detailData.params[0].default).toBe(0);
    expect(context.curTab).toBe('3');
    expect(context.visible).toBe(true);
    expect(context.rerunLoading).toBe(false);
    expect(monitorApi.buildActionCmd).not.toHaveBeenCalled();
    expect(monitorApi.DoActions).not.toHaveBeenCalled();
  });

  it('reports validation and local exceptions instead of failing silently', async () => {
    const context = commandContext();
    context.$refs.drawerContent.selectedRowKeys = [];
    await (CommandHelper as any).methods.handlerConfirm.call(context);
    expect(context.$message.error).toHaveBeenCalled();
    expect(monitorApi.buildActionCmd).not.toHaveBeenCalled();
    context.$refs.drawerContent.selectedRowKeys = [{ ip: '192.0.2.21' }];
    monitorApi.buildActionCmd.mockRejectedValueOnce(new Error('网络断开'));
    await (CommandHelper as any).methods.handlerConfirm.call(context);
    expect(context.$message.error).toHaveBeenLastCalledWith('网络断开');
    expect(context.previewLoading).toBe(false);
  });

  it('blocks repeated preview clicks while a request is pending', async () => {
    const context = commandContext();
    let finish!: (value: { cmd: string }) => void;
    monitorApi.buildActionCmd.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = (CommandHelper as any).methods.handlerPreview.call(context);
    await (CommandHelper as any).methods.handlerPreview.call(context);
    expect(monitorApi.buildActionCmd).toHaveBeenCalledTimes(1);
    finish({ cmd: 'printf ok' });
    await first;
  });
}

/** registerCommandCases2Part2：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerCommandCases2Part2() {
  it('submits exactly the confirmed snapshot once and restores pending feedback', async () => {
    const context = commandContext();
    context.confirmData = {
      type: 'execute',
      request: { cmd_id: '25', project_id: 3, ip: ['192.0.2.21'], params: [{ name: 'count', value: '0' }] },
    };
    let finish!: (value: { task_id: string[] }) => void;
    monitorApi.DoActions.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = (CommandHelper as any).methods.onConfirm.call(context);
    await (CommandHelper as any).methods.onConfirm.call(context);
    expect(monitorApi.DoActions).toHaveBeenCalledTimes(1);
    finish({ task_id: ['100'] });
    await first;
    expect(context.submitLoading).toBe(false);
    expect(context.$router.push).toHaveBeenCalledWith(
      '/monitor/commandHelper/log?task_id=100&ip=192.0.2.21&project_id=3',
    );
  });

  it('shows an API failure and allows a later explicitly confirmed attempt', async () => {
    const context = commandContext();
    context.confirmData = { type: 'execute', request: { cmd_id: '25', project_id: 3, ip: ['192.0.2.21'], params: [] } };
    monitorApi.DoActions.mockRejectedValueOnce({ msg: '目标不可用' });
    await (CommandHelper as any).methods.onConfirm.call(context);
    expect(context.$message.error).toHaveBeenCalledWith('目标不可用');
    expect(context.submitLoading).toBe(false);
  });

  it('does not automatically reselect deselected rerun targets when browsing another page', async () => {
    const context: any = {
      queryGeneration: 0,
      tableLoading: false,
      pagination: { current: 2, pageSize: 20 },
      searchData: { ip: null },
      data: { rerunIp: ['192.0.2.21'] },
      selectedRowKeys: [],
      selectedRowKeysPlain: [],
      $route: { query: { project_id: '3' } },
      $message: { error: vi.fn() },
    };
    projectsApi.getInstanceList.mockResolvedValueOnce({
      instances: [{ ip: '192.0.2.21' }],
      page_response: { count: 21 },
    });
    await (DrawerContent as any).methods.queryData.call(context);
    expect(context.tableData).toEqual([{ ip: '192.0.2.21' }]);
    expect(context.selectedRowKeysPlain).toEqual([]);
  });
}

describe('command helper method contract', () => {
  registerCommandCases2Part1();
  registerCommandCases2Part2();
});
