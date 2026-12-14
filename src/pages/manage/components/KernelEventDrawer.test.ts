// 内核事件抽屉证据下钻测试（issue #11 判据 1/3）：
//   1. payload_json 结构化视图渲染（fixture 载荷 → 键值行）；
//   2. artifact_ref 解析：纯数字走带鉴权下载，节点侧引用诚实降级为文本；
//   3. 按需诊断入口存在且携带事件 agent_id / 项目作用域（不再有 disabled 占位）。
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadFile, type BPFKernelEvent } from '@/manage/api';
import KernelEventDrawer from './KernelEventDrawer.vue';

vi.mock('@/manage/api', () => ({
  downloadFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/pages/manage/components/DiagnosisDialog.vue', () => ({
  default: {
    name: 'DiagnosisDialog',
    props: ['visible', 'agentId', 'projectId'],
    emits: ['update:visible'],
    template: '<div data-test="diag-dialog" />',
  },
}));

const downloadFileMock = vi.mocked(downloadFile);

// 形状对齐 internal/repo/db/model/bpf_telemetry.go 的 BPFKernelEvent JSON tag。
function fixtureEvent(overrides: Partial<BPFKernelEvent> = {}): BPFKernelEvent {
  return {
    id: 1,
    event_id: 'evt-abc-123',
    agent_id: 42,
    resource_id: 'res-node-1',
    kind: 'memory.oom',
    severity: 'critical',
    value: 1,
    unit: 'count',
    labels: '{"comm":"java"}',
    payload_json: '{"pid":31024,"comm":"java","stack":["a","b"]}',
    artifact_ref: '',
    source: 'bpf',
    quality: 'valid',
    plugin: 'bpf-sensor',
    version: '1.2.0',
    observed_at: '2026-12-13T02:02:11Z',
    ingested_at: '2026-12-13T02:33:40Z',
    ...overrides,
  };
}

const stubs = {
  TDrawer: { template: '<div class="stub-drawer"><slot /></div>' },
  TDescriptions: { template: '<div><slot /></div>' },
  TDescriptionsItem: { props: ['label', 'span'], template: '<div><slot /></div>' },
  TTag: { props: ['theme', 'variant', 'size'], template: '<span><slot /></span>' },
  TTooltip: {
    props: ['content', 'disabled'],
    template: '<span class="stub-tooltip" :data-content="content"><slot /></span>',
  },
  TLink: {
    props: ['theme'],
    emits: ['click'],
    template: '<a href="javascript:;" @click="$emit(\'click\')"><slot /></a>',
  },
  TButton: {
    props: ['size', 'variant', 'theme', 'disabled'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  TIcon: { template: '<i />' },
  TSpace: { template: '<span><slot /></span>',
  },
};

function mountDrawer(event: BPFKernelEvent, projectId = 7) {
  return mount(KernelEventDrawer, {
    props: { visible: true, event, projectId },
    global: { stubs },
  });
}

beforeEach(() => {
  downloadFileMock.mockClear();
});

describe('证据对象下钻（payload_json 结构化视图）', () => {
  it('对象载荷渲染为顶层键值行，并可展开原始 JSON', async () => {
    const wrapper = mountDrawer(fixtureEvent());
    const rows = wrapper.findAll('.event-drawer__evidence-row');
    expect(rows).toHaveLength(3);
    expect(wrapper.text()).toContain('pid');
    expect(wrapper.text()).toContain('31024');
    expect(wrapper.text()).toContain('comm');
    expect(wrapper.text()).toContain('["a","b"]');
    // 默认收起原始 JSON；点击后展示完整原文
    expect(wrapper.find('.event-drawer__payload').exists()).toBe(false);
    await wrapper.find('.event-drawer__raw-toggle').trigger('click');
    expect(wrapper.find('.event-drawer__payload').text()).toContain('"pid": 31024');
  });

  it('载荷非 JSON 时回落原始文本（不吞数据）', () => {
    const wrapper = mountDrawer(fixtureEvent({ payload_json: 'raw-not-json' }));
    expect(wrapper.find('.event-drawer__evidence').exists()).toBe(false);
    expect(wrapper.find('.event-drawer__payload').text()).toBe('raw-not-json');
  });

  it('事件 ID 以 tooltip 说明作为证据引用（后端无独立 evidence_id 的诚实降级）', () => {
    const wrapper = mountDrawer(fixtureEvent());
    expect(wrapper.text()).toContain('evt-abc-123');
    expect(wrapper.find('[data-content*="evidence_id"]').exists()).toBe(true);
  });
});

describe('制品引用下钻', () => {
  it('纯数字 artifact_ref 提供带鉴权下载入口', async () => {
    const wrapper = mountDrawer(fixtureEvent({ artifact_ref: '123' }));
    const link = wrapper.findAll('a').find((item) => item.text().includes('下载制品'));
    expect(link).toBeTruthy();
    await link!.trigger('click');
    expect(downloadFileMock).toHaveBeenCalledWith('/api/v1/artifacts/123/download', 'artifact-123');
  });

  it('节点侧引用标识降级为文本 + 提示，不伪造下载链接', () => {
    const wrapper = mountDrawer(fixtureEvent({ artifact_ref: 'artifact_blk_001' }));
    expect(wrapper.text()).toContain('artifact_blk_001');
    expect(wrapper.find('[data-content*="直接下载通道"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('下载制品');
    expect(downloadFileMock).not.toHaveBeenCalled();
  });

  it('无制品引用渲染为 -', () => {
    const wrapper = mountDrawer(fixtureEvent({ artifact_ref: undefined }));
    expect(wrapper.text()).not.toContain('下载制品');
  });
});

describe('按需诊断入口（issue #11 判据 3：无 disabled 占位残留）', () => {
  it('发起诊断按钮可用，对话框携带事件 agent_id 与项目作用域', async () => {
    const wrapper = mountDrawer(fixtureEvent());
    const button = wrapper.findAll('button').find((item) => item.text().includes('发起诊断'));
    expect(button).toBeTruthy();
    expect(button!.attributes('disabled')).toBeUndefined();

    await button!.trigger('click');
    await flushPromises();
    const dialog = wrapper.findComponent({ name: 'DiagnosisDialog' });
    expect(dialog.exists()).toBe(true);
    expect(dialog.props('agentId')).toBe(42);
    expect(dialog.props('projectId')).toBe(7);
    expect(dialog.props('visible')).toBe(true);
  });

  it('缺少项目作用域时按钮禁用并给出提示（诚实降级）', () => {
    const wrapper = mountDrawer(fixtureEvent(), 0);
    const button = wrapper.findAll('button').find((item) => item.text().includes('发起诊断'));
    expect(button).toBeTruthy();
    expect(button!.attributes('disabled')).toBeDefined();
  });
});
