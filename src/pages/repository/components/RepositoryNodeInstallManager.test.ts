import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Manager from './RepositoryNodeInstallManager.vue';
import { RepositoryArchitecture, RepositoryType } from '../types';

const api = vi.hoisted(() => ({
  listRepositoryDistributionNodes: vi.fn(),
  listRepositories: vi.fn(),
  listRepositoryNodeInstallSources: vi.fn(),
  listRepositoryNodeArtifacts: vi.fn(),
  listRepositoryNodeRegistrationAllowlists: vi.fn(),
  listRepositoryPackages: vi.fn(),
  configureRepositoryNodeInstallSource: vi.fn(),
}));
vi.mock('@/service', () => ({ repositoryApi: api }));
vi.mock('tdesign-vue-next', () => ({ MessagePlugin: { warning: vi.fn(), error: vi.fn(), success: vi.fn() } }));
const Container = defineComponent({
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(_props, { slots }) {
    return () => h('div', slots.default?.());
  },
});
const Item = defineComponent({
  props: ['label'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { slots }) {
    return () => h('section', { 'data-label': props.label }, slots.default?.());
  },
});
const Select = defineComponent({
  props: ['modelValue', 'options'],
  emits: ['update:modelValue', 'change'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup() {
    return () => h('select');
  },
});
const Button = defineComponent({
  emits: ['click'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(_props, { slots, emit }) {
    return () => h('button', { onClick: () => emit('click') }, slots.default?.());
  },
});
const Table = defineComponent({
  props: ['data'],
  /** setup：初始化组件测试桩，提供受控渲染与事件行为。 */
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        (props.data || []).map((row: any) =>
          h(
            'article',
            Object.values(slots).map((slot) => slot?.({ row })),
          ),
        ),
      );
  },
});
const wrappers: ReturnType<typeof mount>[] = [];
let repositories: any[];
let sources: any[];
let artifacts: any[];

/** repository：为当前契约测试准备数据或验证结果，保留原有断言。 */
function repository(id = 'repo-a', architecture = RepositoryArchitecture.X86_64) {
  return {
    id,
    project_id: '1',
    architecture,
    enabled: true,
    type: RepositoryType.Private,
    allow_upload: true,
    upstream_url: '',
    name: id,
  };
}
/** source：为当前契约测试准备数据或验证结果，保留原有断言。 */
function source(repositoryID = 'repo-a', architecture = RepositoryArchitecture.X86_64) {
  return {
    id: `source-${repositoryID}`,
    project_id: '1',
    repository_id: repositoryID,
    architecture,
    status: 'ENABLED',
  };
}
/** artifact：为当前契约测试准备数据或验证结果，保留原有断言。 */
function artifact(id = 'current', repositoryID = 'repo-a', architecture = RepositoryArchitecture.X86_64) {
  return {
    id,
    project_id: '1',
    source_repository_id: repositoryID,
    architecture,
    source_kind: 'REPOSITORY',
    status: 'PUBLISHED',
    name: '旧系统-repository-node',
    version: '0.2.1',
    release: '1',
    epoch: 0,
    sha256: `${id}-sha256`,
    immutable_url: `https://example.invalid/revisions/revision/${id}.rpm`,
  };
}
/** setup：为当前契约测试准备数据或验证结果，保留原有断言。 */
async function setup() {
  const wrapper = mount(Manager, {
    props: { visible: false, projectId: '1' },
    global: {
      stubs: {
        TDialog: Container,
        TAlert: Container,
        TLoading: Container,
        TTabs: Container,
        TTabPanel: Container,
        TForm: Container,
        TFormItem: Item,
        TSelect: Select,
        TButton: Button,
        TTable: Table,
        TTag: Container,
        TSpace: Container,
        TInput: true,
        TTextarea: true,
      },
    },
  });
  wrappers.push(wrapper);
  await wrapper.setProps({ visible: true });
  await flushPromises();
  return wrapper;
}
/** rpmSelect：为当前契约测试准备数据或验证结果，保留原有断言。 */
function rpmSelect(wrapper: ReturnType<typeof mount>) {
  return wrapper.get('[data-label="Node RPM 版本"]').findComponent(Select);
}
/** artifactIDs：为当前契约测试准备数据或验证结果，保留原有断言。 */
function artifactIDs(wrapper: ReturnType<typeof mount>) {
  return rpmSelect(wrapper)
    .props('options')
    .map((option: any) => option.value);
}
beforeEach(() => {
  vi.resetAllMocks();
  repositories = [repository(), repository('repo-b'), repository('repo-arm', RepositoryArchitecture.AArch64)];
  sources = [source(), source('repo-arm', RepositoryArchitecture.AArch64)];
  artifacts = [
    artifact(),
    artifact('historical', 'repo-b'),
    artifact('arm', 'repo-arm', RepositoryArchitecture.AArch64),
  ];
  api.listRepositoryDistributionNodes.mockResolvedValue({ nodes: [] });
  api.listRepositories.mockImplementation(async () => ({ repositories }));
  api.listRepositoryNodeInstallSources.mockImplementation(async () => ({ install_sources: sources }));
  api.listRepositoryNodeArtifacts.mockImplementation(async () => ({ artifacts }));
  api.listRepositoryNodeRegistrationAllowlists.mockResolvedValue({ allowlists: [] });
});
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()));

describe('RepositoryNodeInstallManager actual computed installation choices (API simulation)', () => {
  it('only offers published Node RPMs from this project and the enabled architecture install source', async () => {
    artifacts.push(
      { ...artifact('foreign'), project_id: '2' },
      { ...artifact('legacy'), source_kind: 'LEGACY_LOCAL' },
      { ...artifact('draft'), status: 'DRAFT' },
      { ...artifact('ordinary-package'), name: 'other-rpm' },
    );
    const wrapper = await setup();
    expect(artifactIDs(wrapper)).toEqual(['', 'current']);
    // 公开 Repository API 不返回 purpose/system_managed 字段；启用的
    // InstallSource 是经过授权的绑定，Enrollment 会再次检查系统仓保护。
    expect(repositories[0]).not.toHaveProperty('purpose');
    expect(repositories[0]).not.toHaveProperty('system_managed');
    expect(wrapper.text()).toContain('历史记录（不可选安装）');
  });

  it.each([
    'disabled-source',
    'foreign-source',
    'disabled-repository',
    'foreign-repository',
    'wrong-repository-architecture',
  ])('excludes candidates when their binding is invalid: %s', async (condition) => {
    if (condition === 'disabled-source') sources[0].status = 'DISABLED';
    if (condition === 'foreign-source') sources[0].project_id = '2';
    if (condition === 'disabled-repository') repositories[0].enabled = false;
    if (condition === 'foreign-repository') repositories[0].project_id = '2';
    if (condition === 'wrong-repository-architecture') repositories[0].architecture = RepositoryArchitecture.AArch64;
    const wrapper = await setup();
    expect(artifactIDs(wrapper)).toEqual(['']);
  });

  it('clears a historical selection when the expected architecture changes', async () => {
    const wrapper = await setup();
    rpmSelect(wrapper).vm.$emit('update:modelValue', 'current');
    await flushPromises();
    expect(rpmSelect(wrapper).props('modelValue')).toBe('current');
    wrapper
      .get('[data-label="目标架构"]')
      .findComponent(Select)
      .vm.$emit('update:modelValue', RepositoryArchitecture.AArch64);
    await flushPromises();
    expect(artifactIDs(wrapper)).toEqual(['', 'arm']);
    expect(rpmSelect(wrapper).props('modelValue')).toBe('');
  });

  it('clears a selected artifact when refreshed install source points at a different repository', async () => {
    const wrapper = await setup();
    rpmSelect(wrapper).vm.$emit('update:modelValue', 'current');
    await flushPromises();
    sources = [source('repo-b')];
    const save = wrapper.findAll('button').find((button) => button.text() === '保存安装源')!;
    await save.trigger('click');
    await flushPromises();
    expect(api.configureRepositoryNodeInstallSource).toHaveBeenCalledTimes(1);
    expect(artifactIDs(wrapper)).toEqual(['', 'historical']);
    expect(rpmSelect(wrapper).props('modelValue')).toBe('');
  });

  it('reloads project-scoped data and clears a stale selection when the open dialog changes project', async () => {
    const wrapper = await setup();
    rpmSelect(wrapper).vm.$emit('update:modelValue', 'current');
    await flushPromises();
    await wrapper.setProps({ projectId: '2' });
    await flushPromises();
    expect(api.listRepositoryNodeInstallSources).toHaveBeenLastCalledWith({ project_id: '2' });
    expect(artifactIDs(wrapper)).toEqual(['']);
    expect(rpmSelect(wrapper).props('modelValue')).toBe('');
  });
});
