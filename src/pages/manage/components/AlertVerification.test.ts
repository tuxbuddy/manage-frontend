// 告警详情 · 处理效果验证（manage-frontend#29 点 2/3/4/5）组件回归：
// 1. 仅浏览详情零写入：不自动创建、不自动发请求（指标目录候选为只读 GET）；
// 2. 显式创建 → 按 ID 轮询 → 终态渲染前后对比（样本量/变化幅度/阈值/证据编号/判定）；
// 3. 无新样本（inconclusive）与「已取消」分别呈现，失败类可重试；
// 4. 快速切换两条告警：卸载后迟到响应被丢弃，不写入状态、轮询停止、互不串台；
// 5. 会话内复访缓存：创建后抽屉重开按 ID 复访（utils/alert-verification）。
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AlertVerification from './AlertVerification.vue';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  getTask: vi.fn(),
  history: vi.fn(),
  cancelTask: vi.fn(),
  retryTask: vi.fn(),
  metricNames: vi.fn(),
  bpfKinds: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('@/manage/api', () => ({
  verifyApi: {
    create: mocks.create,
    get: mocks.getTask,
    history: mocks.history,
    cancel: mocks.cancelTask,
    retry: mocks.retryTask,
  },
  metricApi: { names: mocks.metricNames },
  bpfApi: { kinds: mocks.bpfKinds },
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
    mocks.history.mockResolvedValue({ list: [], total: 0 });
    mocks.getTask.mockResolvedValue(succeededTask());
    mocks.create.mockResolvedValue(succeededTask());
    mocks.cancelTask.mockResolvedValue(succeededTask());
    mocks.retryTask.mockResolvedValue(succeededTask());
    // 指标目录候选（只读 GET）：metric 面给少量候选，bpf 面给 kind 行。
    mocks.metricNames.mockResolvedValue({ list: ['cpu_usage', 'memory_usage', 'load1'] });
    mocks.bpfKinds.mockResolvedValue({ list: [{ kind: 'syscall_latency' }] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('旧版负基线只展示原始样本，不把旧判定和改善幅度当成交接建议', async () => {
    const data = succeededTask();
    Object.assign(data.task.evidence.metrics[0], {
      before: { count: 8, avg: -10 }, after: { count: 6, avg: -3 }, delta_pct: 70,
    });
    mocks.getTask.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert({ verification_task_id: 77 }));
    await flushPromises();
    expect(wrapper.get('[data-testid="verification-warning"]').text()).toContain('负基线');
    const results = wrapper.get('[data-testid="verification-results"]');
    expect(results.text()).toContain('待复核');
    expect(results.text()).toContain('-10.00');
    expect(results.text()).toContain('-3.00');
    expect(results.text()).not.toContain('+70.0%');
    expect(wrapper.text()).not.toContain('已改善');
    expect(wrapper.text()).toContain('新建独立验证');
    expect(mocks.create).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('新版带符号基线展示绝对值口径、方向和实际判定', async () => {
    const data = succeededTask();
    Object.assign(data.task.evidence.metrics[0], {
      before: { count: 8, avg: -10 }, after: { count: 6, avg: -17 }, delta_pct: 70, delta_basis: 'absolute_baseline',
    });
    mocks.getTask.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert({ verification_task_id: 77 }));
    await flushPromises();
    expect(wrapper.text()).toContain('负基线按绝对值计算');
    expect(wrapper.text()).toContain('已改善');
    expect(wrapper.text()).toContain('+70.0%');
    expect(wrapper.text()).toContain('下降 ≥20%');
    expect(wrapper.text()).not.toContain('待复核');
    wrapper.unmount();
  });

  it('仅浏览详情零写入：不创建、不请求（指标目录候选为只读 GET）', async () => {
    const wrapper = mountWith(baseAlert({ id: 1 }));
    await flushPromises();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.getTask).not.toHaveBeenCalled();
    expect(mocks.metricNames).toHaveBeenCalledWith(1); // 候选目录只读拉取
    expect(wrapper.text()).toContain('创建验证');
  });

  it('回访已有任务只请求一次历史，切换到新建表单不会重载', async () => {
    const wrapper = mountWith(baseAlert({ id: 521, verification_task_id: 77 }));
    await flushPromises();
    expect(mocks.getTask).toHaveBeenCalledTimes(1);
    expect(mocks.history.mock.calls).toEqual([[521, 1]]);
    await wrapper.findAll('button').find(b => b.text().includes('新建独立验证'))!.trigger('click');
    await flushPromises();
    expect(mocks.history.mock.calls).toEqual([[521, 1]]);
    wrapper.unmount();
  });

  it('会话失去项目访问权即清空当前任务并通知抽屉', async () => {
    const wrapper = mountWith(baseAlert({ id: 522, verification_task_id: 77 }));
    await flushPromises();
    expect(wrapper.text()).toContain('ev_1');
    mocks.history.mockRejectedValueOnce(Object.assign(new Error('denied'), { status: 403 }));
    await wrapper.get('[data-testid="verification-history"] button').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('access-denied')).toHaveLength(1);
    expect(wrapper.text()).not.toContain('ev_1');
    wrapper.unmount();
  });

  it('轮询同一状态不产生多余历史读取，转入终态后拉取新证据', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let wrapper: VueWrapper | undefined;
    try {
      const running = succeededTask();
      delete (running.task as Record<string, unknown>).evidence;
      running.task.status = 'running';
      running.task.evidence_id = '';
      mocks.getTask.mockResolvedValueOnce(running).mockResolvedValueOnce(running).mockResolvedValueOnce(succeededTask());
      wrapper = mountWith(baseAlert({ id: 523, verification_task_id: 77 }));
      await flushPromises();
      await vi.advanceTimersByTimeAsync(5000);
      await flushPromises();
      expect(mocks.history.mock.calls).toEqual([[523, 1]]);
      await vi.advanceTimersByTimeAsync(5000);
      await flushPromises();
      expect(mocks.history.mock.calls).toEqual([[523, 1], [523, 1]]);
      expect(wrapper.text()).toContain('ev_1');
    } finally {
      wrapper?.unmount();
      vi.useRealTimers();
    }
  });

  it('表单无效（指标名为空）时创建按钮禁用', async () => {
    const wrapper = mountWith(baseAlert({ id: 2, kind: '' }));
    await flushPromises();
    const btn = wrapper.findAll('button').find((b) => b.text().includes('创建验证'))!;
    expect(btn.attributes('disabled')).toBeDefined();
  });

  it('显式创建 → 渲染终态前后对比（样本量/幅度/阈值/证据编号/判定）', async () => {
    const wrapper = mountWith(baseAlert({ id: 11 }));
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
    expect(wrapper.get('[data-testid="verification-snapshot-time"] time').attributes('datetime')).toBe('2026-12-25T10:20:00Z');
    expect(text).toContain('补传可能改变同一窗口的统计值');
    expect(text).toContain('60 样本'); // 样本量
    expect(text).toContain('+42.5%'); // 变化幅度
    expect(text).toContain('≥20%'); // 阈值
    expect(text).toContain('不会自动关闭告警'); // 不自动关单口径
    // 验证通过零副作用：除自身按钮点击外不向外 emit 任何事件
    // （关告警/修复命令都在父层，组件不代发）。
    expect(Object.keys(wrapper.emitted()).filter((name) => name !== 'click')).toEqual([]);
  });

  it('无新样本（inconclusive）判定为证据不足，幅度显示 -', async () => {
    const data = succeededTask();
    data.task.status = 'inconclusive';
    data.task.evidence!.verdict = 'inconclusive';
    data.task.evidence!.metrics[0].verdict = 'inconclusive';
    data.task.evidence!.metrics[0].after = { count: 0, avg: 0, min: 0, max: 0, p50: 0, p95: 0, p99: 0 };
    data.task.message = '验证窗无样本';
    mocks.create.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert({ id: 12 }));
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
    const wrapper = mountWith(baseAlert({ id: 13 }));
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
    const first = mountWith(baseAlert({ id: 14 }));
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
    mountWith(baseAlert({ id: 21, verification_task_id: 77 }));
    await flushPromises();
    expect(mocks.getTask).toHaveBeenCalledWith(77);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('指标候选来自接口目录（/metrics/names），不在前端硬编码清单', async () => {
    const wrapper = mountWith(baseAlert({ id: 22 }));
    await flushPromises();
    expect(mocks.metricNames).toHaveBeenCalledWith(1);
    // 预填值（alert.kind）在候选下拉中可见。
    expect(wrapper.text()).toContain('cpu_usage');
  });

  it('会话内复访缓存：创建后抽屉重开按 ID 复访，不再二次创建', async () => {
    const first = mountWith(baseAlert({ id: 31 }));
    await flushPromises();
    await first.findAll('button').find((b) => b.text().includes('创建验证'))!.trigger('click');
    await flushPromises();
    expect(first.text()).toContain('已改善');
    first.unmount();

    // 重开同一条告警（无 verification_task_id 字段）：会话缓存召回 #77。
    mocks.getTask.mockClear();
    const reopened = mountWith(baseAlert({ id: 31 }));
    await flushPromises();
    expect(mocks.getTask).toHaveBeenCalledWith(77);
    expect(mocks.create).toHaveBeenCalledTimes(1); // 未二次创建
    expect(reopened.text()).toContain('已改善');
    reopened.unmount();
  });

  it('复访非终态任务恢复轮询，卸载后停止；双告警共存互不串台', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // ETA 相对 Date.now() 计算：钉住当前时刻，避免用例随真实日期滑过验证窗后
    // 从「约 N 分钟后出结果」变成「即将出结果」而假失败。
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-25T10:11:00Z').getTime());
    let b: VueWrapper | null = null;
    try {
      const running = succeededTask();
      delete (running.task as Record<string, unknown>).evidence;
      running.task.status = 'running';
      running.task.baseline_at = '2026-12-25T10:05:00Z';
      running.task.verify_at = '2026-12-25T10:10:00Z';
      mocks.getTask.mockResolvedValue(running);

      // A 复访 running 任务（轮询恢复）；B 无任务（停在表单）。
      const a = mountWith(baseAlert({ id: 41, verification_task_id: 77 }));
      b = mountWith(baseAlert({ id: 42, kind: 'memory_usage' }));
      await flushPromises();
      expect(mocks.getTask).toHaveBeenCalledTimes(1); // 只有 A 复访
      expect(a!.text()).toContain('验证采样中');
      expect(a!.text()).toContain('分钟后出结果'); // ETA = verify_at + verify_window
      expect(b!.text()).toContain('创建验证');
      expect(b!.text()).not.toContain('#77'); // 不串台

      await vi.advanceTimersByTimeAsync(5000);
      await flushPromises();
      expect(mocks.getTask).toHaveBeenCalledTimes(2); // A 轮询了一次，B 无轮询

      // 卸载 A（切告警/退抽屉）：轮询停止，B 视图不受影响。
      a!.unmount();
      await vi.advanceTimersByTimeAsync(20_000);
      await flushPromises();
      expect(mocks.getTask).toHaveBeenCalledTimes(2);
      expect(b!.text()).not.toContain('#77');
    } finally {
      vi.useRealTimers();
      b?.unmount();
    }
  });
  it('复测精确传递告警目标，阈值引用同一对象，复访结果显示范围', async () => {
    const target = { target_label: 'container_id', target_value: 'ctr-A' };
    const key = 'metric:container_cpu_throttled:container_id=ctr-A:avg';
    const selector = { source: 'metric', name: 'container_cpu_throttled', agg: 'avg', ...target };
    const data = succeededTask();
    data.task.selectors = [selector];
    data.task.evidence.metrics[0].selector = key;
    Object.assign(data.task.evidence.metrics[0], target);
    mocks.create.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert({ id: 501, kind: selector.name, source: 'metric', ...target }));
    await flushPromises();
    expect(wrapper.text()).toContain('容器 ID · ctr-A');
    await wrapper.findAll('button').find(b => b.text().includes('创建验证'))!.trigger('click');
    await flushPromises();
    expect(mocks.create).toHaveBeenCalledWith(1, expect.objectContaining({
      case_ref: 'alert:501',
      selectors: [selector],
      thresholds: [{ selector: key, direction: 'decrease', min_pct: 20 }],
    }));
    expect(wrapper.text()).toContain('容器 ID · ctr-A');
    expect(wrapper.text()).toContain('已改善');
    wrapper.unmount();
  });

  it.each([{}, { target_label: 'container_id', target_value: '' }])('容器身份缺失时禁止节点均值代替复测 %o', async target => {
    const wrapper = mountWith(baseAlert({ id: 502, kind: 'container_cpu_throttled', source: 'metric', ...target }));
    await flushPromises();
    expect(wrapper.text()).toContain('缺少对象身份');
    expect(wrapper.findAll('button').find(b => b.text().includes('创建验证'))!.attributes('disabled')).toBeDefined();
    expect(mocks.create).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('复访时不能把别的对象的改善结论显示到当前告警', async () => {
    const wrapper = mountWith(baseAlert({ id: 503, kind: 'container_cpu_throttled', source: 'metric',
      target_label: 'container_id', target_value: 'ctr-A', verification_task_id: 77 }));
    await flushPromises();
    expect(wrapper.text()).toContain('范围不一致');
    expect(wrapper.text()).not.toContain('已改善');
    wrapper.unmount();
  });

  it.each(['case', 'evidence', 'key'])('复访拒绝错误关联的结论 %s', async mismatch => {
    const data = succeededTask();
    const target = { target_label: 'container_id', target_value: 'ctr-A' };
    const name = 'container_cpu_throttled';
    data.task.selectors = [{ source: 'metric', name, agg: 'avg', ...target }];
    Object.assign(data.task, { case_ref: mismatch === 'case' ? 'alert:508' : 'alert:509' });
    Object.assign(data.task.evidence.metrics[0], {
      ...target, target_value: mismatch === 'evidence' ? 'ctr-B' : 'ctr-A',
      selector: mismatch === 'key' ? 'metric:container_cpu_throttled:avg' : 'metric:container_cpu_throttled:container_id=ctr-A:avg',
    });
    mocks.getTask.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert({ id: 509, kind: name, source: 'metric', ...target, verification_task_id: 77 }));
    await flushPromises();
    expect(wrapper.text()).toContain('范围不一致');
    expect(wrapper.text()).not.toContain('已改善');
    wrapper.unmount();
  });

  it('分段 P99 的均值下降时，创建和复访都限定结论，并保留最高值', async () => {
    const target = { target_label: 'name', target_value: 'ledger' };
    const key = 'metric:db_write_p99_ms:name=ledger:avg';
    const selector = { source: 'metric', name: 'db_write_p99_ms', agg: 'avg', ...target };
    const data = succeededTask();
    data.task.selectors = [selector];
    data.task.thresholds[0].selector = key;
    const row = data.task.evidence.metrics[0];
    Object.assign(row, target, { selector: key, delta_pct: 56.92559 });
    Object.assign(row.before, { count: 15, avg: 107.10531, max: 209.6345 });
    Object.assign(row.after, { count: 15, avg: 46.13498, max: 278.4455 });
    Object.assign(data.task, { reported_quantiles: { [key]: 'p99' } });
    mocks.create.mockResolvedValue(data);
    mocks.getTask.mockResolvedValue(data);
    const alert = baseAlert({ id: 8001, source: 'metric', kind: selector.name, ...target });
    const wrapper = mountWith(alert);
    await flushPromises();
    expect(wrapper.get('[data-testid="reported-quantile"]').text()).toContain('分段 P99');
    expect(mocks.create).not.toHaveBeenCalled();
    await wrapper.findAll('button').find(b => b.text().includes('创建验证'))!.trigger('click');
    await flushPromises();
    expect(mocks.create).toHaveBeenCalledWith(1, expect.objectContaining({ selectors: [selector] }));
    const resumed = mountWith({ ...alert, verification_task_id: 77 });
    await flushPromises();
    [wrapper, resumed].forEach((panel) => {
      const table = panel.get('[data-testid="verification-results"]');
      expect(table.text()).toContain('15 个分段 P99 · 均值 107.11 · 最高 209.63');
      expect(table.text()).toContain('15 个分段 P99 · 均值 46.13 · 最高 278.45');
      expect(panel.text()).toContain('采样统计达标');
      expect(panel.text()).not.toContain('已改善');
      expect(panel.text()).toContain('整窗 P99 需用同一对象的原始观测');
      panel.unmount();
    });
  });

  it('按实际阈值聚合展示分位数，不能把均值当作 P99', async () => {
    const data = succeededTask();
    data.task.selectors[0].agg = 'p99';
    data.task.evidence.metrics[0].selector = 'metric:cpu_usage:p99';
    data.task.evidence.metrics[0].before.p99 = 93;
    mocks.getTask.mockResolvedValue(data);
    const wrapper = mountWith(baseAlert({ id: 504, verification_task_id: 77 }));
    await flushPromises();
    expect(wrapper.text()).toContain('p99 93.00');
    expect(wrapper.text()).not.toContain('均值 88');
    wrapper.unmount();
  });
});
