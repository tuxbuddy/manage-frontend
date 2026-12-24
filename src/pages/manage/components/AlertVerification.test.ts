// 告警详情 · 处理效果验证（manage-frontend#29 点 2/3/4/5）组件回归：
// 1. 仅浏览详情零写入：不自动创建、不自动发请求；
// 2. 显式创建 → 按 ID 轮询 → 终态渲染前后对比（样本量/变化幅度/阈值/证据编号/判定）；
// 3. 无新样本（inconclusive）与「已取消」分别呈现，失败类可重试；
// 4. 快速切换两条告警：卸载后迟到响应被丢弃，不写入状态。
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AlertVerification from './AlertVerification.vue';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  getTask: vi.fn(),
  cancelTask: vi.fn(),
  retryTask: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('@/manage/api', () => ({
  verifyApi: {
    create: mocks.create,
    get: mocks.getTask,
    cancel: mocks.cancelTask,
    retry: mocks.retryTask,
  },
  VERIFY_TERMINAL_STATUSES: new Set(['succeeded', 'failed', 'inconclusive', 'canceled']),
}));

vi.mock('@/manage/notify', () => ({ notifyError: mocks.notifyError }));
vi.mock('element-plus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ElMessage: { success: mocks.notifySuccess, warning: vi.fn(), error: vi.fn() },
}));

vi.mock('@/manage/format', () => ({ formatTime: (value: string) => value }));

function mountWith(alert: Record<string, unknown>) {
  return mount(AlertVerification, {
    props: { alert } as never,
    global: {
      directives: { loading: () => {} },
    },
  });
}

function baseAlert(extra: Record<string, unknown> = {}) {
  return { id: 11, project_id: 1, agent_id: 3, kind: 'cpu_usage', state: 'firing', ...extra };
}

function succeededTask() {
  return {
    task: {
      id: 77, project_id: 1, agent_id: 3, resource_id: '', status: 'succeeded',
      baseline_window_sec: 600, verify_window_sec: 600, verify_after_sec: 300, message: '',
      selectors: [{ source: 'metric', name: 'cpu_usage', agg: 'avg' }],
      thresholds: [{ selector: 'metric:cpu_usage:avg', direction: 'decrease', min_pct: 20 }],
      baseline_at: '2026-12-25T10:05:00Z', verify_at: '2026-12-25T10:10:00Z',
      evidence_id: 'ev_1', attempt_id: 1, operator_name: 'op', created_at: '2026-12-25T10:00:00Z',
      updated_at: '2026-12-25T10:20:00Z', finished_at: '2026-12-25T10:20:00Z',
      evidence: {
        evidence_id: 'ev_1', generated_at: '2026-12-25T10:20:00Z', verdict: 'succeeded',
        baseline_window: { from: '2026-12-25T09:55:00Z', to: '2026-12-25T10:05:00Z' },
        verify_window: { from: '2026-12-25T10:10:00Z', to: '2026-12-25T10:20:00Z' },
        metrics: [{
          selector: 'metric:cpu_usage:avg', delta_pct: 42.5, threshold: 20, direction: 'decrease',
          verdict: 'pass',
          before: { count: 60, avg: 88, min: 0, max: 0, p50: 0, p95: 0, p99: 0 },
          after: { count: 60, avg: 50.6, min: 0, max: 0, p50: 0, p95: 0, p99: 0 },
        }],
      },
    },
  };
}

describe('alert verification panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTask.mockResolvedValue(succeededTask());
    mocks.create.mockResolvedValue(succeededTask());
    mocks.cancelTask.mockResolvedValue(succeededTask());
    mocks.retryTask.mockResolvedValue(succeededTask());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('仅浏览详情零写入：不创建、不请求', async () => {
    const wrapper = mountWith(baseAlert());
    await flushPromises();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.getTask).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('创建验证');
  });

  it('表单无效（指标名为空）时创建按钮禁用', async () => {
    const wrapper = mountWith(baseAlert({ kind: '' }));
    await flushPromises();
    const btn = wrapper.findAll('button').find((b) => b.text().includes('创建验证'))!;
    expect(btn.attributes('disabled')).toBeDefined();
  });

  it('显式创建 → 渲染终态前后对比（样本量/幅度/阈值/证据编号/判定）', async () => {
    const wrapper = mountWith(baseAlert());
    await flushPromises();
    const btn = wrapper.findAll('button').find((b) => b.text().includes('创建验证'))!;
    await btn.trigger('click');
    await flushPromises();
    expect(mocks.create).toHaveBeenCalledWith(1, expect.objectContaining({
      agent_id: 3,
      case_ref: 'alert:11',
      selectors: [{ source: 'metric', name: 'cpu_usage', agg: 'avg' }],
      thresholds: [{ selector: 'metric:cpu_usage:avg', direction: 'decrease', min_pct: 20 }],
    }));
    const text = wrapper.text();
    expect(text).toContain('已改善'); // 总判定
    expect(text).toContain('ev_1'); // 证据编号
    expect(text).toContain('60 样本'); // 样本量
    expect(text).toContain('+42.5%'); // 变化幅度
    expect(text).toContain('≥20%'); // 阈值
    expect(text).toContain('不会自动关闭告警'); // 不自动关单口径
  });

  it('无新样本（inconclusive）判定为证据不足，幅度显示 -', async () => {
    const data = succeededTask();
    data.task.status = 'inconclusive';
    data.task.evidence!.verdict = 'inconclusive';
    data.task.evidence!.metrics[0].verdict = 'inconclusive';
    data.task.evidence!.metrics[0].after = { count: 0, avg: 0, min: 0, max: 0, p50: 0, p95: 0, p99: 0 };
    data.task.message = '验证窗无样本';
    mocks.create.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert());
    await flushPromises();
    await wrapper.findAll('button').find((b) => b.text().includes('创建验证'))!.trigger('click');
    await flushPromises();
    const text = wrapper.text();
    expect(text).toContain('证据不足');
    expect(text).toContain('无样本');
    expect(text).toContain('验证窗无样本');
    // 失败类可重试
    expect(wrapper.findAll('button').some((b) => b.text().includes('重新验证'))).toBe(true);
  });

  it('任务被取消：状态呈现已取消并可重新验证', async () => {
    const data = succeededTask();
    data.task.status = 'canceled';
    delete (data.task as Record<string, unknown>).evidence;
    data.task.message = '已被操作员取消';
    mocks.create.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert());
    await flushPromises();
    await wrapper.findAll('button').find((b) => b.text().includes('创建验证'))!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('已取消');
    expect(wrapper.text()).toContain('已被操作员取消');
    expect(wrapper.findAll('button').some((b) => b.text().includes('重新验证'))).toBe(true);
  });

  it('快速切换告警：卸载后迟到响应被丢弃，不写入状态', async () => {
    let resolveFirst!: (v: unknown) => void;
    mocks.create.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
    const first = mountWith(baseAlert({ id: 11 }));
    await flushPromises();
    await first.findAll('button').find((b) => b.text().includes('创建验证'))!.trigger('click');
    // 不等 create 返回直接卸载（模拟切到第二条告警）。
    first.unmount();
    resolveFirst(succeededTask());
    await flushPromises();
    // 卸载后的组件无法再断言状态——验证点是不抛错且无成功通知写入。
    expect(mocks.notifySuccess).not.toHaveBeenCalled();
  });

  it('按 ID 复访：告警带 verification_task_id 时直接取详情', async () => {
    mountWith(baseAlert({ verification_task_id: 77 }));
    await flushPromises();
    expect(mocks.getTask).toHaveBeenCalledWith(77);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
