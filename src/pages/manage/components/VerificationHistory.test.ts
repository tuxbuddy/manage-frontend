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
function panel(mismatch = false) {
  return mount(VerificationHistory, {
    props: { alert, revision: 'one', mismatch: () => mismatch },
    global: {
      directives: { loading: () => undefined },
      stubs: { ElButton: { template: '<button><slot /></button>' }, ElPagination: true },
    },
  });
}

describe('交班记录保留取证时的样本', () => {
  beforeEach(() => history.mockReset());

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
