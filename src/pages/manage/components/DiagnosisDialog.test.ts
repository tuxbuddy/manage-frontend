// 按需诊断对话框测试（issue #11 判据 2/3；manage-service#48 高危凭证流）：
//   1. 模板选择器只渲染 GET /api/v1/diagnosis-templates 返回的白名单；
//   2. 创建流与后端契约一致（approved 显式审批、高危超管、时长归一）；
//   3. 高危模板走 grant → approval_token 两步流，中低风险保持 approved=true；
//      审批拒绝 reason（params_mismatch/consumed/expired/…）原文进对话框；
//   4. 创建后轮询任务状态 → 回看 evidence/制品 → 导出故障案例（ai-service）。
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import DiagnosisDialog from './DiagnosisDialog.vue';

const apiMocks = vi.hoisted(() => ({
  diagnosisApi: {
    templates: vi.fn(),
    grantApproval: vi.fn(),
    create: vi.fn(),
    get: vi.fn(),
    cancel: vi.fn(),
    list: vi.fn(),
    exportCase: vi.fn(),
  },
  downloadFile: vi.fn(),
  // 会话角色（对话框 setup 时读一次，测试在 mount 前设置）。
  isSuperAdmin: false,
}));

vi.mock('@/manage/api', () => ({
  diagnosisApi: apiMocks.diagnosisApi,
  downloadFile: apiMocks.downloadFile,
  manageSession: { user: () => ({ is_super_admin: apiMocks.isSuperAdmin }) },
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
  apiMocks.isSuperAdmin = false;
  apiMocks.diagnosisApi.templates.mockResolvedValue({ list: TEMPLATES });
  apiMocks.diagnosisApi.grantApproval.mockResolvedValue({
    approval: {
      token: 'cred-test-token',
      action: 'diagnosis.create',
      params_hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      expires_at: '2026-12-14T00:10:00Z',
      agent_id: 42,
      template: 'net_path',
      duration_sec: 60,
      risk_level: 'high',
    },
  });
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

// 填表：选模板 → 设时长 → 勾审批确认（高危/中低风险共用）。
async function fillForm(
  wrapper: ReturnType<typeof mountDialog>,
  opts: { template?: string; duration?: number } = {},
) {
  if (opts.template) {
    await wrapper.find('[data-test="tpl-select"]').setValue(opts.template);
  }
  if (opts.duration !== undefined) {
    const duration = wrapper.find('[data-test="duration"]');
    (duration.element as HTMLInputElement).value = String(opts.duration);
    await duration.trigger('input');
  }
  const approve = wrapper.find('[data-test="approve"]');
  (approve.element as HTMLInputElement).checked = true;
  await approve.trigger('change');
}

describe('高危审批凭证流（manage-service#48：grant → approval_token）', () => {
  it('高危模板：先 grant（目标参数同构）再创建携带 approval_token，不发 approved 布尔位', async () => {
    apiMocks.isSuperAdmin = true;
    const wrapper = mountDialog();
    await flushPromises();
    await fillForm(wrapper, { template: 'net_path', duration: 30 });
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    // grant 入参与创建目标字段同构（#48：同参数才过消费处哈希校验）。
    expect(apiMocks.diagnosisApi.grantApproval).toHaveBeenCalledOnce();
    expect(apiMocks.diagnosisApi.grantApproval).toHaveBeenCalledWith(7, {
      agent_id: 42,
      template: 'net_path',
      duration_sec: 30,
    });
    expect(apiMocks.diagnosisApi.create).toHaveBeenCalledOnce();
    expect(apiMocks.diagnosisApi.create).toHaveBeenCalledWith(7, {
      agent_id: 42,
      template: 'net_path',
      duration_sec: 30,
      approval_token: 'cred-test-token',
    });
    // 调用顺序：grant 必须先于 create（凭证先签发后消费）。
    const grantOrder = apiMocks.diagnosisApi.grantApproval.mock.invocationCallOrder[0];
    const createOrder = apiMocks.diagnosisApi.create.mock.invocationCallOrder[0];
    expect(grantOrder).toBeLessThan(createOrder);
    // 创建响应即展示任务面板
    expect(wrapper.text()).toContain('待下发');
    expect(wrapper.find('.stub-alert').exists()).toBe(false);
  });

  it('中低风险模板：不走 grant，单次创建携带 approved=true（旧行为不变）', async () => {
    const wrapper = mountDialog();
    await flushPromises();
    await fillForm(wrapper, { template: 'cpu_profile', duration: 30 });
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    expect(apiMocks.diagnosisApi.grantApproval).not.toHaveBeenCalled();
    expect(apiMocks.diagnosisApi.create).toHaveBeenCalledOnce();
    expect(apiMocks.diagnosisApi.create).toHaveBeenCalledWith(7, {
      agent_id: 42,
      template: 'cpu_profile',
      duration_sec: 30,
      approved: true,
    });
    expect(wrapper.text()).toContain('待下发');
  });

  it('grant 被拒（params_mismatch）：拒绝 reason 原文进对话框，不发创建', async () => {
    apiMocks.isSuperAdmin = true;
    apiMocks.diagnosisApi.grantApproval.mockRejectedValue(
      new Error(
        'approval rejected: params_mismatch: execution params differ from the approved params hash',
      ),
    );
    const wrapper = mountDialog();
    await flushPromises();
    await fillForm(wrapper, { template: 'net_path', duration: 30 });
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    expect(apiMocks.diagnosisApi.create).not.toHaveBeenCalled();
    const alert = wrapper.find('.stub-alert');
    expect(alert.exists()).toBe(true);
    // reason 码 + 中文说明 + 后端原文，三者都在（不吞回执）。
    expect(alert.text()).toContain('params_mismatch');
    expect(alert.text()).toContain('审批凭证绑定的执行参数与本次创建不一致');
    expect(alert.text()).toContain('approval rejected: params_mismatch');
    // 重新发起时按钮恢复（不卡死 loading）。
    expect(findButton(wrapper, '发起诊断')!.attributes('disabled')).toBeUndefined();
  });

  it('创建侧消费被拒（consumed 重放）：reason 原文进对话框', async () => {
    apiMocks.isSuperAdmin = true;
    apiMocks.diagnosisApi.create.mockRejectedValue(
      new Error('approval rejected: consumed: approval credential already used'),
    );
    const wrapper = mountDialog();
    await flushPromises();
    await fillForm(wrapper, { template: 'net_path', duration: 30 });
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    // grant 已发出且成功，create 携带其 token 后被消费处拒绝。
    expect(apiMocks.diagnosisApi.grantApproval).toHaveBeenCalledOnce();
    const alert = wrapper.find('.stub-alert');
    expect(alert.exists()).toBe(true);
    expect(alert.text()).toContain('consumed');
    expect(alert.text()).toContain('审批凭证已被使用');
    expect(alert.text()).toContain('approval rejected: consumed');
  });

  it('非审批拒绝的普通错误也原文展示（不吞消息）', async () => {
    apiMocks.isSuperAdmin = true;
    apiMocks.diagnosisApi.grantApproval.mockRejectedValue(new Error('HTTP 500'));
    const wrapper = mountDialog();
    await flushPromises();
    await fillForm(wrapper, { template: 'net_path', duration: 30 });
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();

    const alert = wrapper.find('.stub-alert');
    expect(alert.exists()).toBe(true);
    expect(alert.text()).toContain('HTTP 500');
  });

  it('换模板清掉上一次拒绝回执（reason 绑定上一组参数）', async () => {
    apiMocks.isSuperAdmin = true;
    apiMocks.diagnosisApi.grantApproval.mockRejectedValue(
      new Error('approval rejected: expired: approval credential expired'),
    );
    const wrapper = mountDialog();
    await flushPromises();
    await fillForm(wrapper, { template: 'net_path', duration: 30 });
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();
    expect(wrapper.find('.stub-alert').exists()).toBe(true);

    await wrapper.find('[data-test="tpl-select"]').setValue('cpu_profile');
    await flushPromises();
    expect(wrapper.find('.stub-alert').exists()).toBe(false);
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

  it('失败任务展示节点回传的 message（拒绝原因可见，不止状态标签）', async () => {
    const wrapper = mountDialog();
    await flushPromises();
    apiMocks.diagnosisApi.create.mockResolvedValue({
      task: taskFixture({
        status: 'failed',
        message: 'ebpf sensor unavailable: ebpf sensor binary not found',
        unload_confirmed: true,
      }),
    });
    const approve = wrapper.find('[data-test="approve"]');
    (approve.element as HTMLInputElement).checked = true;
    await approve.trigger('change');
    await findButton(wrapper, '发起诊断')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('失败');
    expect(wrapper.text()).toContain('ebpf sensor unavailable: ebpf sensor binary not found');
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
