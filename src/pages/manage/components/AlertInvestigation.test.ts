import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import type { AlertInstance } from '@/manage/api/alerts';
import type { Investigation, Plot } from '@/manage/api/incident';
import AlertInvestigation from './AlertInvestigation.vue';

const investigate = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/incident', () => ({ dutyApi: { investigate } }));

const start = 1_798_000_020;
const alert = {
  id: 2, agent_id: 1, project_id: 3, source: 'metric', state: 'firing', kind: 'container_cpu_throttled',
  target_label: 'container_id', target_value: 'cart-1',
} as AlertInstance;
function signal(key: string, value = 70, slot = 29): Plot {
  const plot: Plot = {
    metric: key, name: key, label: 'container_id', target: 'cart-1', status: 'ok', unit: '%',
    points: Array(30).fill(null),
  };
  plot.points[slot] = { unix: start + 60 * slot, value, count: 3 };
  return plot;
}
async function open(comparisons?: Plot[], current = alert) {
  const series = [signal(current.kind), signal('container_cpu_usage'), signal('cpu_usage')];
  const data: Investigation = {
    comparisons, series, judgment: '待核对', impact: '未知', next_step: '核对原容器',
    from: start, to: start + 1799, fired: start + 840, window: 'recent',
  };
  investigate.mockResolvedValueOnce(data);
  const view = mount(AlertInvestigation, { props: { alert: current, revision: 1 } });
  await flushPromises();
  return view;
}

describe('告警首屏同窗观测', () => {
  const latency = { ...signal('container_checkout_p95_ms', 185, 24), name: '请求延迟 P95', unit: 'ms' };
  const rate = { ...signal('container_checkout_rps', 4), name: '请求量', unit: '次/秒' };

  it('三条主曲线下按时间选点，缺失的延迟和吞吐都不能被别的分钟补齐', async () => {
    const view = await open([latency, rate]);
    expect(view.findAll('.signal svg')).toHaveLength(3);
    const row = view.get('[data-testid="comparison-signals"]');
    expect(row.text()).toContain('请求延迟 P95');
    expect(row.text()).toContain('缺测');
    expect(row.text()).toContain('4次/秒');
    expect(row.text()).not.toContain('185ms');
    await view.get('input[type=range]').setValue('24');
    expect(row.text()).toContain('185ms');
    expect(row.text()).toContain('缺测');
    expect(row.text()).not.toContain('4次/秒');
    view.unmount();
  });

  it('不接纳其他容器、维度或失败的查询', async () => {
    const view = await open([
      { ...latency, target: 'other' }, { ...rate, label: 'pod_uid' }, { ...rate, status: 'error' },
    ]);
    expect(view.find('[data-testid="comparison-signals"]').exists()).toBe(false);
    view.unmount();
  });

  it('同对象的真实零值可见，累计计数不能推断本次退出原因', async () => {
    const view = await open([
      { ...signal('container_mem_oom_kill_total', 0), name: '本容器 OOM 终止累计', unit: '次' },
    ], { ...alert, kind: 'container_mem_limit' });
    const row = view.get('[data-testid="comparison-signals"]');
    expect(row.text()).toContain('0次');
    expect(row.text()).toContain('累计值');
    expect(row.text()).not.toContain('缺测');
    view.unmount();
  });

  it('旧版接口没有同窗观测时保留原有证据', async () => {
    const view = await open();
    expect(view.find('[data-testid="comparison-signals"]').exists()).toBe(false);
    expect(view.findAll('.signal svg')).toHaveLength(3);
    view.unmount();
  });
});
