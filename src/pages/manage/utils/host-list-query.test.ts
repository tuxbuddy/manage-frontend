import { describe, expect, it } from 'vitest';

import { buildInstanceQuery } from './host-list-query';

describe('buildInstanceQuery', () => {
  it('把设备类型放进独立维度，不混进 keyword', () => {
    const query = buildInstanceQuery({ type: 'physical' });
    expect(query.server_sub_type).toBe('physical');
    expect(query.keyword).toBeUndefined();
  });

  it('把在线状态放进 online_state，不占用准入状态 status', () => {
    const online = buildInstanceQuery({ status: 'online' });
    expect(online.online_state).toBe('online');
    expect(online.status).toBeUndefined();

    const offline = buildInstanceQuery({ status: 'offline' });
    expect(offline.online_state).toBe('offline');
    expect(offline.status).toBeUndefined();
  });

  it('已封禁走准入状态 status', () => {
    const query = buildInstanceQuery({ status: 'blocked' });
    expect(query.status).toBe('blocked');
    expect(query.online_state).toBeUndefined();
  });

  it('固资编号走 asset_id，与 keyword 分开', () => {
    const query = buildInstanceQuery({ keyword: '10.0.0.1', assetId: 'ZC-0001' });
    expect(query.keyword).toBe('10.0.0.1');
    expect(query.asset_id).toBe('ZC-0001');
  });

  it('空值不下发，environment 0 之类的假值被丢弃', () => {
    const query = buildInstanceQuery({ clusterId: 0, keyword: '   ', assetId: '', type: '' });
    expect(query.cluster_id).toBeUndefined();
    expect(query.keyword).toBeUndefined();
    expect(query.asset_id).toBeUndefined();
    expect(query.server_sub_type).toBeUndefined();
    expect(query.status).toBeUndefined();
    expect(query.online_state).toBeUndefined();
  });

  it('统计卡维度可以叠加', () => {
    const query = buildInstanceQuery({ type: 'physical', status: 'offline', clusterId: 3 });
    expect(query.server_sub_type).toBe('physical');
    expect(query.online_state).toBe('offline');
    expect(query.cluster_id).toBe(3);
  });
});
