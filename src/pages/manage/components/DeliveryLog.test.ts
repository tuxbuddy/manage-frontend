import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/manage/api/incident';
import DeliveryLog from './DeliveryLog.vue';

const deliveries = vi.hoisted(() => vi.fn());
vi.mock('@/manage/api/incident', () => ({ dutyApi: { deliveries } }));

const time = '2026-12-26T10:20:00Z';
function receipt(fields: Partial<Delivery> = {}): Delivery {
  return {
    id: 31, event: 'claim', alert_id: 7, incident_id: 22, attempts: 1, channel_name: '排班服务',
    status_only: true, group_name: '项目默认', created_at: time, updated_at: time,
    status: 'skipped', reason: 'superseded', ...fields,
  };
}
function render() {
  return mount(DeliveryLog, { props: { project: 3, alert: 7, revision: 1 } });
}

describe('故障投递记录', () => {
  beforeEach(() => { deliveries.mockReset(); });

  it('以新的关闭消息为准，过期的认领保留实际尝试数，不再预告重试', async () => {
    deliveries.mockResolvedValue({ items: [
      receipt({ id: 32, event: 'closed', status: 'sent', reason: '' }), receipt({ next_at: time }),
    ] });
    const wrapper = render();
    await flushPromises();
    expect(deliveries).toHaveBeenCalledWith(3, { alert_id: 7, before: undefined });
    const [fresh, old] = wrapper.findAll('article');
    expect(fresh.text()).toContain('人工关闭告警');
    expect(fresh.text()).toContain('已送达渠道');
    expect(old.text()).toContain('外部状态同步');
    expect(old.text()).toContain('已跳过');
    expect(old.text()).toContain('已有更新状态，停止发送旧消息');
    expect(old.text()).toContain('尝试 1 次');
    expect(old.text()).not.toMatch(/superseded|预计重试|项目默认/);
    wrapper.unmount();
  });

  it('路由检查失败先等待核对，只有已发出的失败请求才计入重试次数', async () => {
    deliveries.mockResolvedValue({ items: [
      receipt({ status: 'pending', reason: 'route_unavailable', attempts: 0, next_at: time }),
      receipt({ id: 30, status: 'retry', reason: 'channel_error', next_at: time }),
    ] });
    const wrapper = render();
    await flushPromises();
    const [blocked, retry] = wrapper.findAll('article');
    expect(blocked.text()).toContain('暂时无法核对路由');
    expect(blocked.text()).toContain('尚未发送');
    expect(blocked.text()).toContain('下次核对');
    expect(retry.text()).toContain('预计重试');
    expect(retry.text()).toContain('尝试 1 次');
    wrapper.unmount();
  });

  it('项目被取消选择时，迟到的投递历史不能回填', async () => {
    let resolve!: (result: { items: Delivery[] }) => void;
    deliveries.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const wrapper = render();
    await wrapper.setProps({ project: 0 });
    resolve({ items: [receipt()] });
    await flushPromises();
    expect(wrapper.text()).not.toContain('排班服务');
    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(deliveries).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('刷新后已无权限时清掉原数据并显示加载失败', async () => {
    deliveries.mockResolvedValueOnce({ items: [receipt()] }).mockRejectedValueOnce(new Error('403'));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.text()).toContain('排班服务');
    const refresh = wrapper.find('button');
    await refresh.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.text()).toContain('投递记录加载失败');
    wrapper.unmount();
  });
});

