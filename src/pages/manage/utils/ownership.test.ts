import { describe, expect, it } from 'vitest';
import type { AssetContext } from '@/manage/api/assetContext';
import { ownershipInfo, ownershipPage } from './ownership';

function item(id: number, fields: Partial<AssetContext> = {}): AssetContext {
  return { agent_id: String(id), resource_id: `host-${id}`, cluster_id: '1', state: 'linked', ...fields };
}

describe('业务归属按页统计', () => {
  it('按当前页主机去重，区分主机负责人和各应用负责人', () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const assets = {
      1: item(1),
      2: item(2, { host_owners: ['Lin'], applications: [
        { name: 'API', owners: ['Chen'] }, { name: 'Web', owners: [] },
      ] }),
      3: item(3, { host_owners: ['Lin'], applications: [{ name: 'API', owners: ['Chen'] }] }),
      4: item(4),
    };
    const result = ownershipPage(rows, assets);
    expect(result.groups.all).toEqual(rows);
    expect(result.groups.pending).toEqual(rows.slice(0, 2));
    expect(result).toMatchObject({ linked: 3, missingApps: 1, missingHosts: 1, missingAppOwners: 1 });
    expect(ownershipInfo(assets[1]).appOwners).toBe('—');
    expect(ownershipInfo(assets[2]).appOwners).toBe('Chen、待确认');
  });

  it('受限、缺失、过期和未同步记录不计入待确认，也不复用旧摘要', () => {
    const rows = [1, 2, 3, 4, 5].map(id => ({ id }));
    const assets = {
      1: item(1, { state: 'restricted', applications: [{ name: '旧记录', owners: [] }] }),
      2: item(2, { state: 'stale', host_owners: ['旧负责人'] }),
      3: item(3, { state: 'unlinked' }),
      4: item(4, { state: 'unavailable' }),
    };
    const result = ownershipPage(rows, assets);
    expect(result.groups.pending).toHaveLength(0);
    expect(result.groups.sync).toEqual([rows[1], rows[2]]);
    expect(result.groups.unavailable).toEqual([rows[0], rows[3], rows[4]]);
    expect(result).toMatchObject({ linked: 0, stale: 1, restricted: 1, unreadable: 2 });
    [assets[1], assets[2], undefined].forEach((asset) => {
      expect(ownershipInfo(asset)).toEqual({ applications: '—', owners: '—', appOwners: '—', synced: '—' });
    });
  });
});
