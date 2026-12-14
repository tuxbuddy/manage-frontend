// 按需诊断对话框测试（issue #11 判据 2/3）：
//   1. 模板选择器只渲染 GET /api/v1/diagnosis-templates 返回的白名单；
//   2. 创建流与后端契约一致（approved 显式审批、高危超管、时长归一）；
//   3. 创建后轮询任务状态 → 回看 evidence/制品 → 导出故障案例（ai-service）。
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import DiagnosisDialog from './DiagnosisDialog.vue';

const apiMocks = vi.hoisted(() => ({
  diagnosisApi: {
    templates: vi.fn(),
    create: vi.fn(),
    get: vi.fn(),
    cancel: vi.fn(),
    list: vi.fn(),
    exportCase: vi.fn(),
  },
  downloadFile: vi.fn(),
}));

vi.mock('@/manage/api', () => ({
  diagnosisApi: apiMocks.diagnosisApi,
  downloadFile: apiMocks.downloadFile,
  manageSession: { user: () => ({ is_super_admin: false }) },
}));

vi.mock('@/manage/notify', () => ({ notifyError: vi.fn() }));

vi.mock('tdesign-vue-next/es/message', () => ({
  MessagePlugin: { warning: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

// 形状对齐 GET /api/v1/diagnosis-templates（Go 结构体字段名，无 json tag）。
const TEMPLATES = [
  {
    Name: 'cpu_profile',
    Description: 'On-CPU 采样并产出火焰图制品',
    RiskLevel: 'medium',
    RequiredCapability: 'ebpf.oncpu',
    DefaultDurationSec: 0,
    MaxDurationSec: 0,
    ProducesArtifact: true,
  },
  {
    Name: 'net_path',
    Description: '网络路径丢包/重传专项追踪',
    RiskLevel: 'high',
    RequiredCapability: 'ebpf.net',
    DefaultDurationSec: 30,
    MaxDurationSec: 120,
    ProducesArtifact: false,
  },
];

// 形状对齐 internal/app/diagnosis/service.go 的 View。
function taskFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    project_id: 7,
    agent_id: 42,
    template: 'cpu_profile',
    status: 'pending',
    duration_sec: 60,
    summary: 'cpu_profile on agent 42 for 60s',
    actual_runtime_ms: 0,
    unload_confirmed: false,
    created_at: '2026-12-14T00:00:00Z',
    ...overrides,
  };
}

const stubs = {
  TDialog: {
    props: ['visible', 'header', 'footer', 'width'],
    emits: ['visible-change'],
    template: '<div data-test="dialog"><slot /></div>',
  },
  TForm: { template: '<form><slot /></form>' },
  TFormItem: { props: ['label', 'help'], template: '<div class="stub-form-item"><slot /></div>' },
  TSelect: {
    props: ['options', 'modelValue', 'disabled', 'filterable', 'placeholder'],
    emits: ['update:modelValue'],
    template:
      '<select data-test="tpl-select" :value="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.value)">' +
      '<option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>',
  },
  TInputNumber: {
    props: ['modelValue', 'min', 'max', 'disabled', 'steps'],
    emits: ['update:modelValue'],
    template:
      '<input data-test="duration" type="number" :value="modelValue" :min="min" :max="max" ' +
      ':disabled="disabled" @input="$emit(\'update:modelValue\', Number($event.target.value))" />',
  },
  TCheckbox: {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template:
      '<label><input data-test="approve" type="checkbox" :checked="modelValue" :disabled="disabled" ' +
      '@change="$emit(\'update:modelValue\', $event.target.checked)" /><slot /></label>',
  },
  TInput: { props: ['value', 'disabled'], template: '<input :value="value" :disabled="disabled" />' },
  TButton: {
    props: ['size', 'variant', 'theme', 'disabled', 'loading'],
    emits: ['click'],
    template:
      '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
  TAlert: { props: ['theme', 'message'], template: '<div class="stub-alert">{{ message }}</div>' },
  TTag: { props: ['theme', 'variant'], template: '<span><slot /></span>' },
  TDescriptions: { template: '<div><slot /></div>' },
  TDescriptionsItem: { props: ['label', 'span'], template: '<div><slot /></div>' },
  TSpace: { template: '<span><slot /></span>' },
};

function mountDialog() {
  return mount(DiagnosisDialog, {
    props: { visible: true, agentId: 42, projectId: 7 },
    global: { stubs },
  });
}

function findButton(wrapper: ReturnType<typeof mountDialog>, text: string) {
  return wrapper.findAll('button').find((item) => item.text().includes(text));
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.diagnosisApi.templates.mockResolvedValue({ list: TEMPLATES });
  apiMocks.diagnosisApi.create.mockResolvedValue({ task: taskFixture() });
  apiMocks.diagnosisApi.get.mockResolvedValue({ task: taskFixture() });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('模板白名单选择器', () => {
  it('选项只来自 GET /diagnosis-templates，缺省选中首个模板', async () => {
    const wrapper = mountDialog();
    await flushPromises();
    expect(apiMocks.diagnosisApi.templates).toHaveBeenCalledOnce();
    const options = wrapper.findAll('option');
    expect(options).toHaveLength(2);
    expect(options[0].text()).toContain('cpu_profile');
    expect(options[0].text()).toContain('中风险');
    expect(options[1].text()).toContain('net_path');
    expect(options[1].text()).toContain('高风险');
    expect((wrapper.find('[data-test="tpl-select"]').element as HTMLSelectElement).value).toBe('cpu_profile');
    // 时长缺省 60s（模板 DefaultDurationSec=0 → 全局缺省）
    expect((wrapper.find('[data-test="duration"]').element as HTMLInputElement).value).toBe('60');
  });

  it('模板加载失败时如实报错并禁用创建（不虚构模板）', async () => {
    apiMocks.diagnosisApi.templates.mockRejectedValue(new Error('boom'));
    const wrapper = mountDialog();
    await flushPromises();
    expect(wrapper.find('.stub-alert').text()).toContain('白名单');
    expect(findButton(wrapper, '发起诊断')!.attributes('disabled')).toBeDefined();
    expect(apiMocks.diagnosisApi.create).not.toHaveBeenCalled();
  });
});

describe('创建校验（与后端拒绝顺序同构）', () => {
  it('未勾选审批时拒绝创建（approved 必须显式 true）', async () => {
    const wrapper = mountDialog();
    await flushPromises();
    await findButton(wrapper, '发起诊断')!.trigger('click');
    expect(MessagePlugin.warning).toHaveBeenCalledWith(expect.stringContaining('审批'));
    expect(apiMocks.diagnosisApi.create).not.toHaveBeenCalled();
  });

  it('高风险模板未获超管审批时拒绝创建', async () => {
    const wrapper = mountDialog();
    await flushPromises();
    await wrapper.find('[data-test="tpl-select"]').setValue('net_path');
    const approve = wrapper.find('[data-test="approve"]');
    (approve.element as HTMLInputElement).checked = true;
    await approve.trigger('change');
    await findButton(wrapper, '发起诊断')!.trigger('click');
    expect(MessagePlugin.warning).toHaveBeenCalledWith(expect.stringContaining('超级管理员'));
    expect(apiMocks.diagnosisApi.create).not.toHaveBeenCalled();
  });
});

describe('创建 → 轮询 → 回看 → 导出案例', () => {
  it('按契约创建（agent_id/模板/时长/approved），轮询到终态后展示证据与制品并可导出', async () => {
    vi.useFakeTimers();
    const wrapper = mountDialog();
    await flushPromises();

    // 自定义时长 30s
    const duration = wrapper.find('[data-test="duration"]');
    (duration.element as HTMLInputElement).value = '30';
    await duration.trigger('input');
    const approve = wrapper.find('[data-test="approve"]');
    (approve.element as HTMLInputElement).checked = true;
    await approve.trigger('change');

    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    expect(apiMocks.diagnosisApi.create).toHaveBeenCalledWith(7, {
      agent_id: 42,
      template: 'cpu_profile',
      duration_sec: 30,
      approved: true,
    });
    // 创建响应即展示任务面板（待下发），非终态时提供取消入口
    expect(wrapper.text()).toContain('待下发');
    expect(findButton(wrapper, '取消任务')).toBeTruthy();

    // 轮询一次后任务完成：证据 + 制品 + 导出入口
    apiMocks.diagnosisApi.get.mockResolvedValue({
      task: taskFixture({
        status: 'succeeded',
        evidence: '{"top_stacks":[{"stack":"a;b","count":10}]}',
        artifact: {
          artifact_id: 3,
          sha256: 'abc',
          bytes: 2048,
          ttl_hours: 24,
          download_path: '/api/v1/artifacts/3/download',
        },
        approved_by_name: 'admin',
        operator_name: 'admin',
      }),
    });
    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();

    expect(apiMocks.diagnosisApi.get).toHaveBeenCalledWith(5);
    expect(wrapper.text()).toContain('已完成');
    expect(wrapper.text()).toContain('"count": 10');
    expect(wrapper.text()).toContain('下载保障 24h');
    expect(findButton(wrapper, '取消任务')).toBeUndefined();

    // 制品下载走带鉴权通道
    await findButton(wrapper, '下载制品')!.trigger('click');
    expect(apiMocks.downloadFile).toHaveBeenCalledWith(
      '/api/v1/artifacts/3/download',
      'diagnosis-task-5-artifact-3',
    );

    // 诊断报告 → 故障案例导出（ai-service export-case）
    apiMocks.diagnosisApi.exportCase.mockResolvedValue({ case: { id: 9 }, source: 'manage' });
    await findButton(wrapper, '导出故障案例')!.trigger('click');
    await flushPromises();
    expect(apiMocks.diagnosisApi.exportCase).toHaveBeenCalledWith(5, { project_id: 7 });
    expect(MessagePlugin.success).toHaveBeenCalledWith('故障案例已导出');
  });

  it('非终态任务可取消（cancel 端点 + 状态刷新）', async () => {
    const wrapper = mountDialog();
    await flushPromises();
    const approve = wrapper.find('[data-test="approve"]');
    (approve.element as HTMLInputElement).checked = true;
    await approve.trigger('change');
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    apiMocks.diagnosisApi.cancel.mockResolvedValue({
      task: taskFixture({ status: 'canceled' }),
    });
    await findButton(wrapper, '取消任务')!.trigger('click');
    await flushPromises();
    expect(apiMocks.diagnosisApi.cancel).toHaveBeenCalledWith(5);
    expect(wrapper.text()).toContain('已取消');
  });
});
