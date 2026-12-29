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
