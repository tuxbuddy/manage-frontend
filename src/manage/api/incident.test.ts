import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get, post, del, put } from './client';
import { dutyApi } from './incident';
import { verifyApi } from './verify';

vi.mock('./client', () => ({ get: vi.fn(), post: vi.fn(), del: vi.fn(), put: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

describe('项目值班接口', () => {
  it.each([true, false])('静默明确发送全项目确认标记 %s', (all) => {
    const input = {
      reason: '维护验证', severity: '', kind: all ? '' : 'cpu_usage', group_name: '', confirm_all: all,
      starts_at: '2026-01-01T10:00:00Z', ends_at: '2026-01-01T11:00:00Z',
    };
    dutyApi.mute(12, input);
    expect(post).toHaveBeenCalledWith('/api/v1/projects/12/alert-silences', input);
  });
  it('队列读取本项目指定分页，候选摘要随列表返回', () => {
    dutyApi.list(24, 'mine', 3);
    expect(get).toHaveBeenCalledOnce();
    expect(get).toHaveBeenCalledWith('/api/v1/projects/24/incidents', { status: 'mine', page: 3, page_size: 20 });
    expect(post).not.toHaveBeenCalled();
  });

  it('按原项目、任务、轮次和证据核对样本，切换时可以取消', () => {
    const { signal } = new AbortController();
    verifyApi.compareSamples(9, 84, 3, 'ev-84-3', signal);
    expect(get).toHaveBeenCalledWith('/api/v1/projects/9/verification-tasks/84/sample-comparison',
      { attempt_id: 3, evidence_id: 'ev-84-3' }, signal);
    expect(post).not.toHaveBeenCalled();
  });

  it('刷新和复访只读，保留游标与告警编号', () => {
    dutyApi.detail(12, 9, 7, 65);
    dutyApi.investigate(7, 'trigger');
    dutyApi.deliveries(12, { alert_id: 7, before: 93 });
    verifyApi.history(7, 2);
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/projects/12/incidents/9', { alert_id: 7, before: 65 });
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/alerts/7/investigation', { window: 'trigger' });
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/projects/12/alert-deliveries', { alert_id: 7, before: 93 });
    expect(get).toHaveBeenNthCalledWith(4, '/api/v1/alerts/7/verifications', { page: 2, page_size: 10 });
    [post, put, del].forEach(method => expect(method).not.toHaveBeenCalled());
  });
  it('合并使用双方版本，重试和取消绑定原轮次，解除静默限定项目', () => {
    const action = { action: 'merge' as const, version: 2, related_id: 4, related_version: 3, note: '同一故障' };
    dutyApi.act(12, 9, action);
    expect(post).toHaveBeenCalledWith('/api/v1/projects/12/incidents/9/actions', action);
    verifyApi.retry(7, 4, '调整配额');
    verifyApi.cancel(7, 5, '目标变化');
    expect(post).toHaveBeenCalledWith('/api/v1/verification-tasks/7/retry', { attempt_id: 4, action: '调整配额' });
    expect(post).toHaveBeenCalledWith('/api/v1/verification-tasks/7/cancel', { attempt_id: 5, message: '目标变化' });
    dutyApi.unmute(12, 3);
    expect(del).toHaveBeenCalledWith('/api/v1/projects/12/alert-silences/3');
  });
});
