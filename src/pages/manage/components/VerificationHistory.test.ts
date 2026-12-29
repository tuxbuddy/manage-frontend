import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertInstance } from '@/manage/api';
import VerificationHistory from './VerificationHistory.vue';

const history = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api', () => ({ verifyApi: { history } }));

const at = '2026-12-28T10:49:17.104166843Z';
const alert = { id: 2, project_id: 1, agent_id: 1001, resource_id: 'lab-1001' } as AlertInstance;
function result(generatedAt: string | undefined = at) {
  return {
    total: 1,
    list: [{
      ...alert, id: 4, attempt_id: 1, case_ref: 'alert:2', status: 'succeeded', archived: true,
      action: '降低节流', operator_name: '交班员', created_at: '2026-12-28T10:48:14Z', selectors: [],
      evidence_id: 'sample-4',
      evidence: {
        generated_at: generatedAt, metrics: [{
          selector: 'metric:container_cpu_throttled:container_id=ctr-A:avg',
          before: { count: 6, avg: 60 }, after: { count: 4, avg: 18 }, delta_pct: 70, verdict: 'pass',
        }],
      },
    }],
  };
}
function paginated(page: number, total = 21) {
  const data = result();
  data.total = total;
  Object.assign(data.list[0], { id: 100 - page, action: `交班页 ${page}` });
  return data;
}

function panel(mismatch = false) {
  return mount(VerificationHistory, {
    props: { alert, revision: 1, mismatch: () => mismatch },
    global: {
      directives: { loading: () => undefined },
      stubs: {
        ElButton: { template: '<button><slot /></button>' },
        ElPagination: {
          props: ['currentPage'],
          emits: ['current-change'],
          template: `<div>
            <span data-testid="pager">{{ currentPage }}</span>
            <button v-for="n in 3" :key="n" :data-page="n" @click="$emit('current-change', n)">{{ n }}</button>
          </div>`,
        },
      },
    },
  });
}

describe('交班记录保留取证时的样本', () => {
  beforeEach(() => history.mockReset());

  it('同一告警的信号更新、任务进度和手动刷新都留在接班人选中的页', async () => {
    history.mockImplementation(async (_id: number, page: number) => paginated(page));
    const wrapper = panel();
    await flushPromises();
    await wrapper.get('[data-page="2"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('交班页 2');
    const attempt = wrapper.get<HTMLDetailsElement>('[data-testid="attempt"]');
    attempt.element.open = true;
    await wrapper.setProps({ alert: { ...alert, state: 'firing' } });
    await flushPromises();
    await wrapper.setProps({ revision: 2 });
    await flushPromises();
    await wrapper.get('.history-head button').trigger('click');
    await flushPromises();
    expect(history.mock.calls).toEqual([[2, 1], [2, 2], [2, 2], [2, 2], [2, 2]]);
    expect(wrapper.get('[data-testid="pager"]').text()).toBe('2');
    expect(wrapper.text()).toContain('交班页 2');
    expect(wrapper.get<HTMLDetailsElement>('[data-testid="attempt"]').element.open).toBe(true);
    wrapper.unmount();
  });

  it('切页未完成时收到信号更新，不会抢回第一页或重复请求', async () => {
    let finish!: (data: ReturnType<typeof paginated>) => void;
    history.mockResolvedValueOnce(paginated(1))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const wrapper = panel();
    await flushPromises();
    await wrapper.get('[data-page="2"]').trigger('click');
    await wrapper.setProps({ alert: { ...alert } });
    finish(paginated(2));
    await flushPromises();
    expect(history.mock.calls).toEqual([[2, 1], [2, 2]]);
    expect(wrapper.text()).toContain('交班页 2');
    wrapper.unmount();
  });

  it('较早的后台刷新晚到时不能覆盖新一页', async () => {
    let finish!: (data: ReturnType<typeof paginated>) => void;
    history.mockResolvedValueOnce(paginated(1))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce(paginated(2));
    const wrapper = panel();
    await flushPromises();
    await wrapper.setProps({ alert: { ...alert } });
    await wrapper.get('[data-page="2"]').trigger('click');
    await flushPromises();
    finish(paginated(1));
    await flushPromises();
    expect(wrapper.text()).toContain('交班页 2');
    wrapper.unmount();
  });

  it('重查时末页已经消失，回到现存最后一页', async () => {
    history.mockResolvedValueOnce(paginated(1)).mockResolvedValueOnce(paginated(3))
      .mockResolvedValueOnce({ total: 14, list: [] })
      .mockResolvedValueOnce(paginated(2, 14));
    const wrapper = panel();
    await flushPromises();
    await wrapper.get('[data-page="3"]').trigger('click');
    await flushPromises();
    await wrapper.setProps({ alert: { ...alert } });
    await flushPromises();
    expect(history.mock.calls).toEqual([[2, 1], [2, 3], [2, 3], [2, 2]]);
    expect(wrapper.text()).toContain('交班页 2');
    wrapper.unmount();
  });

  it('当前页读取失败时清空证据，恢复后重查原页，切换告警才从第一页开始', async () => {
    history.mockResolvedValueOnce(paginated(1)).mockResolvedValueOnce(paginated(2))
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce(paginated(2)).mockResolvedValueOnce({ total: 0, list: [] });
    const wrapper = panel();
    await flushPromises();
    await wrapper.get('[data-page="2"]').trigger('click');
    await flushPromises();
    await wrapper.setProps({ alert: { ...alert } });
    await flushPromises();
    expect(wrapper.find('[data-testid="attempt"]').exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toContain('历史加载失败');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(history).toHaveBeenLastCalledWith(2, 2);
    await wrapper.setProps({ alert: { ...alert, id: 56 } });
    await flushPromises();
    expect(history).toHaveBeenLastCalledWith(56, 1);
    expect(wrapper.text()).not.toContain('交班页');
    wrapper.unmount();
  });

  it('交班时对旧服务归档的分段 P95 明示统计范围', async () => {
    const data = result();
    const old = data.list[0];
    const key = 'metric:container_checkout_p95_ms:container_id=ctr-A:avg';
    Object.assign(old, { selectors: [{
      source: 'metric', name: 'container_checkout_p95_ms', agg: 'avg',
      target_label: 'container_id', target_value: 'ctr-A',
    }] });
    const row = old.evidence.metrics[0];
    row.selector = key;
    Object.assign(row.before, { max: 90 });
    Object.assign(row.after, { max: 71 });
    history.mockResolvedValue(data);
    const wrapper = panel();
    await flushPromises();
    expect(wrapper.get('[data-testid="attempt"] summary').text()).toContain('采样统计达标');
    expect(wrapper.text()).not.toContain('已改善');
    expect(wrapper.text()).toContain('4 个分段 P95 · 均值 18.00 · 最高 71.00');
    expect(wrapper.text()).toContain('整窗 P95');
    wrapper.unmount();
    const unrelated = panel(true);
    await flushPromises();
    expect(unrelated.text()).toContain('目标待核对');
    expect(unrelated.text()).not.toContain('采样统计达标');
    expect(unrelated.find('[data-testid="reported-quantile"]').exists()).toBe(false);
    unrelated.unmount();
  });

  it('显示取证时间和各自的样本数，刷新历史沿用已经归档的四条复测样本', async () => {
    history.mockResolvedValue(result());
    const wrapper = panel();
    await flushPromises();
    function checkReceipt() {
      const receipt = wrapper.get('[data-testid="attempt"]');
      expect(receipt.get('time').attributes('datetime')).toBe(at);
      expect(receipt.text()).toContain('6 样本 · 60 → 4 样本 · 18');
      expect(receipt.text()).toContain('70.0%');
      expect(receipt.text()).toContain('补传可能改变同一窗口的统计值');
      expect(receipt.text()).toContain('只读');
    }
    checkReceipt();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    checkReceipt();
    expect(history).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it('旧负基线的交接摘要隐藏误判，展开仍可核对原始证据', async () => {
    const data = result();
    const row = data.list[0].evidence.metrics[0];
    row.before.avg = -10;
    row.after.avg = -17;
    history.mockResolvedValue(data);
    const wrapper = panel();
    await flushPromises();
    const attempt = wrapper.get('[data-testid="attempt"]');
    expect(attempt.get('summary').text()).toContain('待复核');
    expect(attempt.get('summary').text()).not.toContain('已改善');
    expect(attempt.get('[role="status"]').text()).toContain('负基线');
    expect(attempt.get('.comparison').text()).toContain('-10 → 4 样本 · -17');
    expect(attempt.get('.comparison').text()).not.toContain('70.0%');
    expect(JSON.parse(attempt.get('pre').text()).evidence.metrics[0]).toEqual(row);
    wrapper.unmount();
  });

  it('旧记录没有有效时间时，不把任务创建时间冒充取证时间', async () => {
    history.mockResolvedValue(result(''));
    const wrapper = panel();
    await flushPromises();
    expect(wrapper.text()).toContain('证据生成时间未记录');
    expect(wrapper.find('time').exists()).toBe(false);
    wrapper.unmount();
  });

  it('目标不符时，不展示证据摘要和取证时间', async () => {
    history.mockResolvedValue(result());
    const wrapper = panel(true);
    await flushPromises();
    expect(wrapper.text()).toContain('目标待核对');
    expect(wrapper.text()).not.toContain('sample-4');
    expect(wrapper.find('time').exists()).toBe(false);
    wrapper.unmount();
  });

  it.each([401, 403, 503])('读取失败清除列表，仅凭明确权限状态关闭抽屉，HTTP %i', async status => {
    history.mockResolvedValueOnce(result()).mockRejectedValueOnce(Object.assign(new Error('read'), { status }));
    const wrapper = panel();
    await flushPromises();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="attempt"]').exists()).toBe(false);
    expect(wrapper.emitted('access-denied')?.length ?? 0).toBe(status === 503 ? 0 : 1);
    wrapper.unmount();
  });

  it('旧项目迟到的拒绝不能关闭新项目的记录', async () => {
    let deny!: (reason: unknown) => void;
    const next = result();
    next.list[0].project_id = 7;
    history.mockImplementationOnce(() => new Promise((_resolve, reject) => { deny = reject; }))
      .mockResolvedValueOnce(next);
    const wrapper = panel();
    await wrapper.setProps({ alert: { ...alert, project_id: 7 } });
    await flushPromises();
    deny(Object.assign(new Error('earlier request'), { status: 403 }));
    await flushPromises();
    expect(wrapper.emitted('access-denied')).toBeUndefined();
    expect(wrapper.find('[data-testid="attempt"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it('切换项目先清空旧记录，旧请求最后到达时也不能覆盖新项目', async () => {
    let finish!: (value: ReturnType<typeof result>) => void;
    let refresh!: (value: { total: number; list: never[] }) => void;
    history.mockResolvedValueOnce(result())
      .mockReturnValueOnce(new Promise((ok) => { finish = ok; }))
      .mockReturnValueOnce(new Promise((ok) => { refresh = ok; }));
    const wrapper = panel();
    await flushPromises();
    expect(wrapper.text()).toContain('交班员');
    await wrapper.get('button').trigger('click');
    await wrapper.setProps({ alert: { ...alert, project_id: 3, agent_id: 8 } });
    expect(wrapper.text()).not.toContain('交班员');
    expect(wrapper.find('[data-testid="attempt"]').exists()).toBe(false);
    refresh({ total: 0, list: [] });
    await flushPromises();
    finish(result());
    await flushPromises();
    expect(wrapper.text()).toContain('尚无复测记录');
    expect(wrapper.text()).not.toContain('sample-4');
    wrapper.unmount();
  });
});
