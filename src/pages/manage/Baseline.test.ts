// 基线页轮询生命周期回归：
// 1. 进行中扫描在首次加载完成后补上轮询，终态后触发一次列表/记录刷新并停止；
// 2. 卸载时清理未触发的轮询定时器；
// 3. 轮询请求在卸载后才返回时不再续期，也不再触发收尾刷新。
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Baseline from './Baseline.vue';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  findings: vi.fn(),
  scans: vi.fn(),
  triggerScan: vi.fn(),
  listInstances: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock('@/manage/api', () => ({
  baselineApi: {
    summary: mocks.summary,
    findings: mocks.findings,
    scans: mocks.scans,
    triggerScan: mocks.triggerScan,
  },
  instanceApi: { listInstances: mocks.listInstances },
}));

vi.mock('@/manage/notify', () => ({ notifyError: mocks.notifyError }));

vi.mock('@/manage/format', () => ({ formatTime: (value: string) => value }));

vi.mock('@/manage/projectScope', async () => {
  const { ref } = await import('vue');
  return {
    useProjectScope: () => ({ projectId: ref(1), bindScope: vi.fn() }),
  };
});

vi.mock('@/manage/components/SearchBox.vue', () => ({
  default: { template: '<div />' },
}));

function runningSummary() {
  return {
    scan_enabled: true,
    open_total: 0,
    severity_counts: {},
    last_run: { id: 7, status: 'running', trigger: 'manual', agents_scanned: 0, agents_total: 3, message: '' },
  };
}

function completedSummary() {
  return {
    scan_enabled: true,
    open_total: 0,
    severity_counts: {},
    last_run: { id: 7, status: 'success', trigger: 'manual', agents_scanned: 3, agents_total: 3, message: '' },
  };
}

function mountBaseline() {
  return shallowMount(Baseline, {
    global: {
      directives: { loading: () => {} },
      stubs: { MTable: true, MIcon: true },
    },
  });
}

describe('baseline scan polling lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mocks.summary.mockResolvedValue(completedSummary());
    mocks.findings.mockResolvedValue({ list: [], total: 0 });
    mocks.scans.mockResolvedValue({ list: [] });
    mocks.listInstances.mockResolvedValue({ list: [] });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('starts polling after the initial summary confirms a running scan and refreshes once on completion', async () => {
    mocks.summary.mockResolvedValueOnce(runningSummary()).mockResolvedValueOnce(completedSummary());

    const wrapper = mountBaseline();
    await flushPromises();
    expect(mocks.summary).toHaveBeenCalledTimes(1);
    expect(mocks.findings).toHaveBeenCalledTimes(1);
    expect(mocks.scans).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(20000);
    await flushPromises();

    expect(mocks.summary).toHaveBeenCalledTimes(2);
    expect(mocks.findings).toHaveBeenCalledTimes(2);
    expect(mocks.scans).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(20000);
    await flushPromises();
    expect(mocks.summary).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('clears a pending poll timer when unmounted', async () => {
    mocks.summary.mockResolvedValue(runningSummary());

    const wrapper = mountBaseline();
    await flushPromises();
    expect(mocks.summary).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(20000);
    await flushPromises();

    expect(mocks.summary).toHaveBeenCalledTimes(1);
    expect(mocks.findings).toHaveBeenCalledTimes(1);
    expect(mocks.scans).toHaveBeenCalledTimes(1);
  });

  it('does not reschedule or refresh when an in-flight poll resolves after unmount', async () => {
    let resolvePoll: (value: ReturnType<typeof completedSummary>) => void = () => {};
    mocks.summary
      .mockResolvedValueOnce(runningSummary())
      .mockReturnValueOnce(new Promise((resolve) => { resolvePoll = resolve; }));

    const wrapper = mountBaseline();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(20000);
    expect(mocks.summary).toHaveBeenCalledTimes(2);

    wrapper.unmount();
    resolvePoll(completedSummary());
    await flushPromises();

    expect(mocks.findings).toHaveBeenCalledTimes(1);
    expect(mocks.scans).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20000);
    expect(mocks.summary).toHaveBeenCalledTimes(2);
  });
});
