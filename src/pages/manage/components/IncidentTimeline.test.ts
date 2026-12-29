import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IncidentDetail } from '@/manage/api/incident';
import IncidentTimeline from './IncidentTimeline.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), warning: vi.fn() }));
vi.mock('@/manage/api/incident', () => ({ dutyApi: api }));
vi.mock('@/manage/notify', () => ({ notifyError: api.warning }));
vi.mock('@/manage/format', () => ({ formatTime: () => '10:05' }));

function batch(ids: number[], more: boolean, id = 5, project = 1): IncidentDetail {
  return {
    incident: { id, project_id: project, title: '测试' },
    events: ids.map(n => ({ id: n, note: `处置 ${n}`, action: 'note', related_id: n === 9 ? 3 : undefined })),
    more, alerts: [], candidates: [], can_manage: true,
  } as IncidentDetail;
}

function show() {
  return mount(IncidentTimeline, {
    props: { detail: batch([11, 9, 7], true) },
    global: { stubs: { ElButton: { template: '<button><slot /></button>' } } },
  });
}

describe('交接时间线增量阅读', () => {
  beforeEach(() => { api.detail.mockReset(); api.warning.mockReset(); });

  it('保留已读的更早事件，新一页覆盖交界处，不要求事件编号连续', async () => {
    api.detail.mockResolvedValueOnce(batch([5, 2], false));
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text() === '加载更早记录')!.trigger('click');
    await flushPromises();
    expect(api.detail).toHaveBeenCalledWith(1, 5, undefined, 7);
    await wrapper.setProps({ detail: batch([11, 9, 7], true) });
    expect(wrapper.text()).toContain('处置 2');
    await wrapper.setProps({ detail: batch([19, 11, 9], true) });
    expect(wrapper.findAll('article p').map(p => p.text())).toEqual([19, 11, 9, 7, 5, 2].map(n => `处置 ${n}`));
    expect(wrapper.text()).not.toContain('加载更早记录');
    wrapper.unmount();
  });

  it('读旧页期间同一故障的头部刷新不丢弃尚未返回的页面', async () => {
    let finish!: (value: IncidentDetail) => void;
    api.detail.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text() === '加载更早记录')!.trigger('click');
    await wrapper.setProps({ detail: batch([18, 11, 9], true) });
    finish(batch([3, 1], false));
    await flushPromises();
    expect(wrapper.findAll('article p').map(p => p.text())).toEqual([18, 11, 9, 7, 3, 1].map(n => `处置 ${n}`));
    wrapper.unmount();
  });

  it('新旧页没有共同记录时重新分页，避免把跳过的事件误当作已展示', async () => {
    api.detail.mockResolvedValueOnce(batch([5, 2], false));
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text() === '加载更早记录')!.trigger('click');
    await flushPromises();
    await wrapper.setProps({ detail: batch([23, 21, 19], true) });
    expect(wrapper.findAll('article p')).toHaveLength(3);
    expect(wrapper.text()).not.toContain('处置 5');
    expect(wrapper.text()).toContain('加载更早记录');
    wrapper.unmount();
  });

  it('同一故障的关联记录在刷新后继续展开，换项目则清空', async () => {
    api.detail.mockResolvedValueOnce(batch([62], false, 3));
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text().includes('故障 #3'))!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('处置 62');
    await wrapper.setProps({ detail: batch([11, 9, 7], true) });
    expect(wrapper.text()).toContain('处置 62');
    await wrapper.setProps({ detail: batch([11, 9, 7], true, 5, 4) });
    expect(wrapper.text()).not.toContain('处置 62');
    wrapper.unmount();
  });

  it('旧范围的请求迟到不拼接到新故障', async () => {
    let finish!: (value: IncidentDetail) => void;
    api.detail.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text() === '加载更早记录')!.trigger('click');
    await wrapper.setProps({ detail: batch([12], false, 6) });
    finish(batch([5, 1], false));
    await flushPromises();
    expect(wrapper.findAll('article p').map(p => p.text())).toEqual(['处置 12']);
    wrapper.unmount();
  });

  it.each([
    batch([6], false, 3), batch([6], false, 5, 3), batch([7], false), batch([5, 5], false),
  ])('拒绝跨范围、错序或重复的旧页', async response => {
    api.detail.mockResolvedValueOnce(response);
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text() === '加载更早记录')!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('article p')).toHaveLength(3);
    expect(api.warning).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('读取旧页时撤权也会停止显示原内容', async () => {
    api.detail.mockRejectedValueOnce(Object.assign(new Error('denied'), { status: 403 }));
    const wrapper = show();
    await wrapper.findAll('button').find(b => b.text() === '加载更早记录')!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.emitted('access-denied')).toHaveLength(1);
    wrapper.unmount();
  });
});

// Simulate a split after repeated merges. The link to the earliest incident
// lives on page two. Returning to it must not lose the already loaded page.
function relatedPage(id: number, targets: number[], more = false, first = 60): IncidentDetail {
  const detail = batch(targets.map((_, index) => first - index), more, id);
  detail.events.forEach((item, index) => {
    item.action = 'merge';
    item.related_id = targets[index] || undefined;
  });
  return detail;
}

type Mounted = ReturnType<typeof show>;
async function press(wrapper: Mounted, label: string) {
  const action = wrapper.findAll('button').find(node => node.text() === label);
  expect(action, label).toBeDefined();
  await action!.trigger('click');
  await flushPromises();
}

const trail = (wrapper: Mounted) => wrapper.get('[data-testid="related-history"]');
const rootLink = '故障 #3 的记录';
const older = '加载更早记录';
const denied = () => Object.assign(new Error('denied'), { status: 403 });

async function goToFirst() {
  api.detail.mockResolvedValueOnce(relatedPage(3, [5, 0], true))
    .mockResolvedValueOnce(relatedPage(3, [1], false, 22))
    .mockResolvedValueOnce(relatedPage(1, [3], false, 7));
  const wrapper = show();
  await press(wrapper, rootLink);
  await press(wrapper, older);
  await press(wrapper, '故障 #1 的记录');
  return wrapper;
}

describe('从拆分后的时间线追溯多次合并', () => {
  beforeEach(() => { api.detail.mockReset(); api.warning.mockReset(); });

  it('只读逐层回看、拒绝循环引用，刷新和返回均保留旧页', async () => {
    const wrapper = await goToFirst();
    expect(trail(wrapper).text()).toContain('故障 #1');
    expect(trail(wrapper).text()).toContain('只读');
    expect(wrapper.text()).not.toContain(rootLink);
    await wrapper.setProps({ detail: batch([12, 11, 9], true) });
    expect(trail(wrapper).text()).toContain('故障 #1');
    api.detail.mockResolvedValueOnce(relatedPage(3, [5, 0, 0], true, 61));
    await press(wrapper, '返回故障 #3');
    expect(api.detail).toHaveBeenLastCalledWith(1, 3);
    expect(wrapper.text()).toContain('处置 22');
    expect(wrapper.text()).toContain('故障 #1 的记录');
    expect(wrapper.text()).not.toContain('故障 #5 的记录');
    expect(wrapper.text()).not.toContain(older);
    await press(wrapper, '收起记录');
    expect(wrapper.text()).toContain('处置 12');
    expect(wrapper.text()).toContain(older);
    wrapper.unmount();
  });

  it('切换到关联故障再收起后仍可看根时间线的第二页', async () => {
    const wrapper = show();
    api.detail.mockResolvedValueOnce(relatedPage(5, [4], false, 3)).mockResolvedValueOnce(relatedPage(4, [5]));
    await press(wrapper, older);
    await press(wrapper, '故障 #4 的记录');
    await wrapper.setProps({ detail: batch([12, 11, 9], true) });
    await press(wrapper, '收起记录');
    expect(wrapper.text()).toContain('故障 #4 的记录');
    expect(wrapper.text()).not.toContain(older);
    wrapper.unmount();
  });

  it('深层返回前重新核权，撤权不从缓存显示任何一层', async () => {
    const wrapper = await goToFirst();
    api.detail.mockRejectedValueOnce(denied());
    await press(wrapper, '返回故障 #3');
    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.find('[data-testid="related-history"]').exists()).toBe(false);
    expect(wrapper.emitted('access-denied')).toHaveLength(1);
    wrapper.unmount();
  });

  it('深层翻页时撤权也清空根时间线', async () => {
    const wrapper = show();
    api.detail.mockResolvedValueOnce(relatedPage(3, [5], true)).mockRejectedValueOnce(denied());
    await press(wrapper, rootLink);
    await press(wrapper, older);
    expect(api.detail).toHaveBeenLastCalledWith(1, 3, undefined, 60);
    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.emitted('access-denied')).toHaveLength(1);
    wrapper.unmount();
  });

  it('返回请求完成前收起面板，迟到的响应不会再次打开关联记录', async () => {
    const wrapper = await goToFirst();
    let receive!: (value: IncidentDetail) => void;
    api.detail.mockImplementationOnce(() => new Promise(resolve => { receive = resolve; }));
    await press(wrapper, '返回故障 #3');
    await press(wrapper, '收起记录');
    receive(relatedPage(3, [5, 0], false, 99));
    await flushPromises();
    expect(wrapper.text()).not.toContain('处置 99');
    expect(wrapper.text()).toContain('处置 11');
    wrapper.unmount();
  });

  it('关联层收起后收到同一项目的撤权通知也清空原时间线', async () => {
    const wrapper = await goToFirst();
    let reject!: (err: Error) => void;
    api.detail.mockImplementationOnce(() => new Promise((_, failure) => { reject = failure; }));
    await press(wrapper, '返回故障 #3');
    await press(wrapper, '收起记录');
    reject(denied());
    await flushPromises();
    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.emitted('access-denied')).toHaveLength(1);
    wrapper.unmount();
  });

  it('旧故障撤权结果不覆盖新项目', async () => {
    const wrapper = show();
    let reject!: (err: Error) => void;
    api.detail.mockImplementationOnce(() => new Promise((_, failure) => { reject = failure; }));
    await press(wrapper, rootLink);
    await wrapper.setProps({ detail: batch([28], false, 5, 9) });
    reject(denied());
    await flushPromises();
    expect(wrapper.emitted('access-denied')).toBeUndefined();
    expect(wrapper.text()).toContain('处置 28');
    wrapper.unmount();
  });

  it('项目切换不接收旧项目的关联详情', async () => {
    const wrapper = show();
    let receive!: (value: IncidentDetail) => void;
    api.detail.mockImplementationOnce(() => new Promise(resolve => { receive = resolve; }));
    await press(wrapper, rootLink);
    await wrapper.setProps({ detail: batch([50], false, 5, 4) });
    receive(relatedPage(3, [5]));
    await flushPromises();
    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.text()).toContain('处置 50');
    expect(wrapper.text()).not.toContain('处置 60');
    wrapper.unmount();
  });

  it.each(['project_id', 'incident_id', 'id'])('关联事件自身的 %s 与范围不符时保留原面板', async field => {
    const wrapper = show();
    const doc = relatedPage(3, [5, 0]);
    Object.assign(doc.events[1], { [field]: field === 'id' ? 60 : 7 });
    api.detail.mockResolvedValueOnce(doc);
    await press(wrapper, rootLink);
    expect(api.warning).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).not.toContain('处置 60');
    expect(wrapper.text()).toContain('处置 11');
    wrapper.unmount();
  });

  it('根时间线完全换页后，不把没有可见关联的旧内容当作当前结果', async () => {
    const wrapper = await goToFirst();
    await wrapper.setProps({ detail: batch([99, 96, 75], true) });
    expect(wrapper.find('[data-testid="related-history"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('处置 99');
    wrapper.unmount();
  });
});

describe('系统恢复原因', () => {
  it.each([['observed', '已观测到连续正常样本'], ['upstream', '上游已报告恢复']])(
    '只有系统的 resolved 事件翻译 %s，用户原话不改', async (raw, text) => {
      const detail = batch([6, 5, 4, 3], false);
      const actions = ['resolved', 'note', 'closed', 'resolved'];
      detail.events.forEach((e, i) => Object.assign(e, { note: raw, action: actions[i], actor_id: i === 0 ? 0 : 8 }));
      const wrapper = show();
      await wrapper.setProps({ detail });
      expect(wrapper.findAll('article p').map(p => p.text())).toEqual([text, raw, raw, raw]);
      wrapper.unmount();
    },
  );
});
