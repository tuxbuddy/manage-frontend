import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertInstance } from '@/manage/api';
import IncidentPanel from './IncidentPanel.vue';

const mocks = vi.hoisted(() => ({ detail: vi.fn(), act: vi.fn() }));
vi.mock('vue-router', () => ({ useRouter: () => ({}) }));
vi.mock('@/manage/api/incident', () => ({ dutyApi: mocks }));
vi.mock('@/manage/api', () => ({ manageApi: {} }));
vi.mock('@/manage/notify', () => ({ notifyError: vi.fn() }));
vi.mock('element-plus', async original => ({
  ...await original<object>(), ElMessage: { success: vi.fn(), warning: vi.fn() },
}));

const alert = { id: 5, project_id: 2, incident_id: 9, agent_id: 12, resource_id: 'node-1' } as AlertInstance;
function snapshot(version = 1, manage = true, status = 'open') {
  return {
    incident: {
      id: 9, project_id: 2, status, owner_id: 7, group_name: 'ops', version,
      impact: `影响 ${version}`, next_step: `核对 ${version}`,
    },
    alerts: [alert], candidates: [], events: [], can_manage: manage,
  };
}
function panel() {
  return mount(IncidentPanel, {
    props: { project: 2, incidentId: 9, alert, open: true },
    global: { stubs: { IncidentTimeline: true, DeliveryLog: true } },
  });
}

describe('交班草稿与信号后台刷新', () => {
  let wrapper: ReturnType<typeof panel>;
  const input = () => wrapper.get<HTMLInputElement>('input[aria-label="影响范围"]');
  const button = (text: string) => {
    const found = wrapper.findAll('button').find(item => item.text() === text);
    if (!found) throw new Error(`缺少操作 ${text}`);
    return found;
  };
  const setAlert = async () => {
    await wrapper.setProps({ alert: { ...alert } });
    await flushPromises();
  };
  beforeEach(async () => {
    mocks.detail.mockReset().mockResolvedValue(snapshot());
    mocks.act.mockReset().mockResolvedValue(snapshot(3).incident);
    wrapper = panel();
    await flushPromises();
    await button('更新交接').trigger('click');
    await input().setValue('草稿内容');
  });
  afterEach(() => wrapper.unmount());

  it('信号刷新时保留原输入节点，版本相同仍可确认', async () => {
    const original = input().element;
    await setAlert();
    expect(mocks.detail).toHaveBeenCalledTimes(2);
    expect(input().element).toBe(original);
    expect(input().element.value).toBe('草稿内容');
    expect(button('确认交接').attributes('disabled')).toBeUndefined();
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('别人先提交后同时显示两版内容，复核后才允许以新版本再次提交', async () => {
    mocks.detail.mockResolvedValue(snapshot(2));
    await setAlert();
    expect(input().element.value).toBe('草稿内容');
    const warning = wrapper.get('[data-testid="handoff-conflict"]');
    expect(warning.text()).toContain('影响 2');
    expect(warning.text()).toContain('核对 2');
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    await wrapper.get('.editor').trigger('submit');
    expect(mocks.act).not.toHaveBeenCalled();
    await button('已核对，沿用草稿').trigger('click');
    await flushPromises();
    expect(mocks.act).not.toHaveBeenCalled();
    await wrapper.get('.editor').trigger('submit');
    await flushPromises();
    expect(mocks.act).toHaveBeenCalledTimes(1);
    expect(mocks.act).toHaveBeenCalledWith(2, 9, {
      action: 'handoff', impact: '草稿内容', next_step: '核对 1', version: 2,
    });
  });

  it('交接两项的字符数与服务端事件长度一致，保留未提交的长文本', async () => {
    const next = wrapper.get<HTMLInputElement>('input[aria-label="下一步"]');
    await input().setValue('影'.repeat(512));
    await next.setValue('验'.repeat(509));
    expect(button('确认交接').attributes('disabled')).toBeUndefined();
    await next.setValue('验'.repeat(510));
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[data-testid="handoff-limit"]').text()).toContain('1021');
    expect(next.element.value).toHaveLength(510);
    await wrapper.get('.editor').trigger('submit');
    expect(mocks.act).not.toHaveBeenCalled();
    await input().setValue('影');
    await next.setValue('验'.repeat(513));
    expect(wrapper.get('[data-testid="handoff-limit"]').text()).toContain('512');
    await next.setValue(`  ${'𠮷'.repeat(512)}  `);
    expect(button('确认交接').attributes('disabled')).toBeUndefined();
  });

  it('处置说明按服务端 Unicode 字符数校验，超过 1024 字保留输入并阻止提交', async () => {
    await button('添加处置记录').trigger('click');
    expect(wrapper.get('[data-testid="incident-edit-target"]').text()).toBe('处置记录 · 故障 #9');
    const note = wrapper.get<HTMLTextAreaElement>('textarea[aria-label="处置说明"]');
    expect(note.attributes('maxlength')).toBeUndefined();
    const value = '𠮷'.repeat(1024);
    await note.setValue(`\u3000${value}\u0085`);
    expect(button('确认处置记录').attributes('disabled')).toBeUndefined();
    await note.setValue(`${value}尾`);
    expect(note.element.value).toBe(`${value}尾`);
    expect(wrapper.get('[data-testid="note-limit"]').text()).toContain('1024');
    expect(button('确认处置记录').attributes('disabled')).toBeDefined();
    await wrapper.get('.editor').trigger('submit');
    expect(mocks.act).not.toHaveBeenCalled();
    await setAlert();
    expect(note.element.value).toBe(`${value}尾`);
    await note.setValue('\u0085');
    expect(button('确认处置记录').attributes('disabled')).toBeDefined();
    await note.setValue('换行\n仍允许');
    expect(button('确认处置记录').attributes('disabled')).toBeUndefined();
  });

  it('交接栏保留粘贴的控制字符，阻止提交并说明如何修改', async () => {
    await input().setValue('延迟\t仍然增加');
    expect(input().element.value).toContain('\t');
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[data-testid="handoff-limit"]').text()).toContain('控制字符');
    await input().setValue('\u0085');
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    await input().setValue('\u0085已核对\t');
    expect(button('确认交接').attributes('disabled')).toBeUndefined();
  });

  it('提交时发生并发更新也保留草稿，不能自动重试或覆盖', async () => {
    mocks.detail.mockResolvedValue(snapshot(2));
    mocks.act.mockRejectedValueOnce(Object.assign(new Error('changed'), { status: 409 }));
    await wrapper.get('.editor').trigger('submit');
    await flushPromises();
    expect(input().element.value).toBe('草稿内容');
    expect(wrapper.find('[data-testid="handoff-conflict"]').exists()).toBe(true);
    expect(mocks.act).toHaveBeenCalledTimes(1);
  });

  it.each([
    [2, true, 'closed'], [2, true, 'merged'], [2, false, 'open'], [1, false, 'open'],
  ] as const)('记录变更或失去操作权时禁止提交，版本 %s 权限 %s 状态 %s', async (version, manage, status) => {
    mocks.detail.mockResolvedValue(snapshot(version, manage, status));
    await setAlert();
    expect(input().element.value).toBe('草稿内容');
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).not.toContain('沿用草稿');
    await wrapper.get('.editor').trigger('submit');
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('网络故障保留草稿并禁止写入，恢复后不要求重新打字', async () => {
    mocks.detail.mockRejectedValueOnce(Object.assign(new Error('offline'), { status: 503 }));
    await setAlert();
    expect(input().element.value).toBe('草稿内容');
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    expect(wrapper.emitted('access-denied')).toBeUndefined();
    await setAlert();
    expect(button('确认交接').attributes('disabled')).toBeUndefined();
  });

  it('刷新结果属于其他项目时保留草稿，但阻止提交', async () => {
    const wrong = snapshot();
    wrong.incident.project_id = 3;
    mocks.detail.mockResolvedValueOnce(wrong);
    await setAlert();
    expect(input().element.value).toBe('草稿内容');
    expect(button('确认交接').attributes('disabled')).toBeDefined();
    await wrapper.get('.editor').trigger('submit');
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('读取明确拒绝后不再保留记录或草稿', async () => {
    mocks.detail.mockRejectedValueOnce(Object.assign(new Error('forbidden'), { status: 403 }));
    await setAlert();
    expect(wrapper.find('.editor').exists()).toBe(false);
    expect(wrapper.emitted('access-denied')).toHaveLength(1);
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('切换告警清除原编辑内容，并忽略上一范围的延迟响应', async () => {
    let pending!: (data: ReturnType<typeof snapshot>) => void;
    mocks.detail.mockImplementationOnce(() => new Promise(resolve => { pending = resolve; }));
    await setAlert();
    await wrapper.setProps({ alert: { ...alert, id: 6 } });
    await flushPromises();
    pending(snapshot(2));
    await flushPromises();
    expect(wrapper.find('.editor').exists()).toBe(false);
    expect(wrapper.emitted('access-denied')).toBeUndefined();
  });
});
