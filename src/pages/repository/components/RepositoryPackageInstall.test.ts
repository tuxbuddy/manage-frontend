import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Install from './RepositoryPackageInstall.vue';
import type { SoftwareRepository } from '../types';

const api = vi.hoisted(() => ({
  listRepositoryDistributionNodes: vi.fn(),
  previewRepositoryPackageInstall: vi.fn(),
  confirmRepositoryPackageInstall: vi.fn(),
}));
vi.mock('@/service', () => ({ repositoryApi: api }));
vi.mock('tdesign-vue-next', () => ({ MessagePlugin: { warning: vi.fn(), error: vi.fn(), success: vi.fn() } }));
const Group = defineComponent({
  name: 'GroupStub',
  props: ['modelValue'],
  emits: ['update:modelValue'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(_props, { slots }) {
    return () => h('div', slots.default?.());
  },
});
const Button = defineComponent({
  props: ['disabled', 'loading'],
  emits: ['click'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { emit, slots }) {
    return () =>
      h('button', { disabled: props.disabled || props.loading, onClick: () => emit('click') }, slots.default?.());
  },
});
const Checkbox = defineComponent({
  props: ['disabled', 'value'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { slots }) {
    return () => h('label', { 'data-disabled': String(Boolean(props.disabled)) }, slots.default?.());
  },
});
const wrappers: ReturnType<typeof mount>[] = [];
const nodes = [
  { agent_id: '9007199254740993123', ip: '192.0.2.1', connected: true },
  { agent_id: '12', ip: '192.0.2.1', connected: false },
  { agent_id: '0', ip: '192.0.2.2', connected: true },
];
/** setup：为当前契约测试准备数据或验证结果，保留原有断言。 */
function setup() {
  const wrapper = mount(Install, {
    props: {
      repository: { id: 'repo-a', name: 'Repository A', active_revision_id: 'immutable-a' } as SoftwareRepository,
    },
    global: {
      stubs: {
        TDialog: { template: '<div><slot /></div>' },
        TButton: Button,
        TCheckboxGroup: Group,
        TCheckbox: Checkbox,
        TAlert: { template: '<div><slot /></div>' },
        TLoading: { template: '<div><slot /></div>' },
        TTag: { template: '<span><slot /></span>' },
        TTooltip: { template: '<span><slot /></span>' },
        TInput: true,
        TSwitch: true,
        TEmpty: { props: ['title'], template: '<div>{{ title }}</div>' },
      },
    },
  });
  wrappers.push(wrapper);
  return wrapper;
}
beforeEach(() => {
  vi.resetAllMocks();
  api.listRepositoryDistributionNodes.mockResolvedValue({ nodes });
});
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()));

describe('package install selector', () => {
  it('shows each Agent and disables offline and invalid identities', async () => {
    const wrapper = setup();
    await wrapper.vm.open(['demo']);
    await flushPromises();
    expect(wrapper.text()).toContain('目标执行节点');
    expect(wrapper.text()).toContain('已选择 0 个');
    expect(wrapper.findAll('label')).toHaveLength(3);
    expect(wrapper.findAll('label[data-disabled=true]')).toHaveLength(2);
  });

  it('sends unchanged immutable preview arguments and exact Agent IDs', async () => {
    api.previewRepositoryPackageInstall.mockResolvedValue({
      preview: { preview_id: 'preview-a', preview_digest: 'digest-a', status: 'READY', targets: [] },
    });
    const wrapper = setup();
    await wrapper.vm.open(['demo']);
    wrapper.findComponent(Group).vm.$emit('update:modelValue', ['9007199254740993123']);
    await flushPromises();
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '预览安装')
      ?.trigger('click');
    await flushPromises();
    expect(api.previewRepositoryPackageInstall).toHaveBeenCalledWith({
      repository_id: 'repo-a',
      revision_id: 'immutable-a',
      package_names: ['demo'],
      target_agent_ids: ['9007199254740993123'],
      timeout_seconds: 600,
    });
  });

  it('keeps a node loading error distinct from an empty registry', async () => {
    api.listRepositoryDistributionNodes.mockRejectedValueOnce(new Error('node service unavailable'));
    const wrapper = setup();
    await wrapper.vm.open(['demo']);
    await flushPromises();
    expect(wrapper.text()).toContain('node service unavailable');
    expect(wrapper.text()).not.toContain('尚无已注册的执行节点');
    expect(
      wrapper
        .findAll('button')
        .find((button) => button.text() === '预览安装')
        ?.attributes('disabled'),
    ).toBeDefined();
  });
});
