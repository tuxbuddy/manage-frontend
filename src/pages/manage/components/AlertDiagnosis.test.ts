// 告警详情 · 关联诊断下钻（manage-frontend#29 只读一期）组件回归：
// 1. diagnosis_task_id=0 时不发请求，受抑/未受抑分别给原因；
// 2. 有关联时按 ID 精确取详情并渲染任务字段/证据（禁止猜任务 → 不存在列表兜底路径）；
// 3. 任务不存在与无权限两类失败分别给原因，服务端回执原文透传；
// 4. 卸载后迟到响应被丢弃，不写入状态。
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AlertDiagnosis from './AlertDiagnosis.vue';

const mocks = vi.hoisted(() => ({
  getTask: vi.fn(),
  downloadFile: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock('@/manage/api', () => ({
  diagnosisApi: { get: mocks.getTask },
  downloadFile: mocks.downloadFile,
}));

vi.mock('@/manage/notify', () => ({ notifyError: mocks.notifyError }));

vi.mock('@/manage/format', () => ({
  formatTime: (value: string) => value,
  formatBytes: (value: number) => `${value}B`,
}));

function mountWith(alert: Record<string, unknown>) {
  return mount(AlertDiagnosis, {
    props: { alert } as never,
    global: {
      directives: { loading: () => {} },
    },
  });
}

function baseAlert(extra: Record<string, unknown> = {}) {
  return { id: 11, project_id: 1, agent_id: 3, kind: 'cpu_usage', state: 'firing', ...extra };
}

describe('alert detail related diagnosis drill-down', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTask.mockResolvedValue({
      task: {
        id: 42, project_id: 1, agent_id: 3, resource_id: 'res-9', template: 'cpu-profile',
        status: 'succeeded', summary: '采样完成', message: '',
        evidence: JSON.stringify({ usage: 88 }), created_at: '2026-12-24T10:00:00Z',
        finished_at: '2026-12-24T10:01:00Z',
        artifact: { artifact_id: 7, bytes: 2048, ttl_hours: 72, download_path: '/api/v1/artifacts/7/download' },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('diagnosis_task_id=0 且受抑：不发请求，归因到自动诊断受抑', async () => {
    const wrapper = mountWith(baseAlert({ suppressed_reason: 'cooldown 未到期' }));
    await flushPromises();
    expect(mocks.getTask).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('自动诊断受抑');
    expect(wrapper.text()).toContain('cooldown 未到期');
  });

  it('diagnosis_task_id=0 且未受抑：归因到未联动触发', async () => {
    const wrapper = mountWith(baseAlert());
    await flushPromises();
    expect(mocks.getTask).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('diagnosis_task_id=0');
  });

  it('有关联：仅按 ID 查详情并渲染任务字段与证据', async () => {
    const wrapper = mountWith(baseAlert({ diagnosis_task_id: 42 }));
    await flushPromises();
    expect(mocks.getTask).toHaveBeenCalledTimes(1);
    expect(mocks.getTask).toHaveBeenCalledWith(42);
    const text = wrapper.text();
    expect(text).toContain('#42');
    expect(text).toContain('cpu-profile');
    expect(text).toContain('res-9');
    expect(text).toContain('采样完成');
    // 证据 pre 与制品 TTL 过期提示。
    expect(wrapper.find('pre').text()).toContain('"usage": 88');
    expect(text).toContain('下载保障 72h');
    expect(text).toContain('过期后不可下载');
  });

  it('任务不存在：给「不存在或已被清理」而非猜任务', async () => {
    mocks.getTask.mockRejectedValue(new Error('diagnosis task not found'));
    const wrapper = mountWith(baseAlert({ diagnosis_task_id: 42 }));
    await flushPromises();
    expect(wrapper.find('.el-alert').text()).toContain('不存在或已被清理');
  });

  it('无权限等其他失败：服务端回执原文透传', async () => {
    mocks.getTask.mockRejectedValue(new Error('permission denied: not project member'));
    const wrapper = mountWith(baseAlert({ diagnosis_task_id: 42 }));
    await flushPromises();
    expect(wrapper.find('.el-alert').text()).toContain('permission denied: not project member');
  });

  it('卸载后迟到响应被丢弃，不写入状态', async () => {
    let resolveTask!: (value: unknown) => void;
    mocks.getTask.mockImplementation(
      () => new Promise((resolve) => { resolveTask = resolve; }),
    );
    const wrapper = mountWith(baseAlert({ diagnosis_task_id: 42 }));
    wrapper.unmount();
    resolveTask({
      task: { id: 42, template: 'late', status: 'succeeded', created_at: '', agent_id: 3 },
    });
    await flushPromises();
    expect(wrapper.find('.el-descriptions').exists()).toBe(false);
    expect(mocks.getTask).toHaveBeenCalledTimes(1);
  });
});
