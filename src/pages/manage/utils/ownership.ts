import type { AssetContext } from '@/manage/api/assetContext';
import { formatTime } from '@/manage/format';

export const ownershipFilters = {
  all: '本页主机',
  pending: '资料待确认',
  sync: '同步待处理',
  unavailable: '受限或不可用',
} as const;

export type OwnershipFilter = keyof typeof ownershipFilters;

/** Only count hosts on the current Manage page. A missing result is never a missing owner. */
export function ownershipPage<T extends { id: number }>(rows: T[], assets: Record<string, AssetContext>) {
  const groups: Record<OwnershipFilter, T[]> = { all: rows, pending: [], sync: [], unavailable: [] };
  let linked = 0;
  let missingApps = 0;
  let missingHosts = 0;
  let missingAppOwners = 0;
  let stale = 0;
  let restricted = 0;
  rows.forEach((row) => {
    const item = assets[row.id];
    if (item?.state === 'linked') {
      linked += 1;
      const noApp = !item.applications?.length;
      const noHostOwner = !item.host_owners?.length;
      const noAppOwner = item.applications?.some(app => !app.owners?.length);
      if (noApp) missingApps += 1;
      if (noHostOwner) missingHosts += 1;
      if (noAppOwner) missingAppOwners += 1;
      if (noApp || noHostOwner || noAppOwner) groups.pending.push(row);
    } else if (item?.state === 'unlinked' || item?.state === 'stale') {
      groups.sync.push(row);
      if (item.state === 'stale') stale += 1;
    } else {
      groups.unavailable.push(row);
      if (item?.state === 'restricted') restricted += 1;
    }
  });
  return {
    groups, linked, missingApps, missingHosts, missingAppOwners, stale, restricted,
    unreadable: groups.unavailable.length - restricted,
  };
}

export function ownershipInfo(item?: AssetContext) {
  if (item?.state !== 'linked') {
    return { applications: '—', owners: '—', appOwners: '—', synced: '—' };
  }
  const apps = item.applications || [];
  const names = [...new Set(apps.flatMap(app => app.owners || []))];
  if (apps.some(app => !app.owners?.length)) names.push('待确认');
  return {
    applications: apps.map(app => app.name).join('、') || '待确认',
    owners: item.host_owners?.join('、') || '待确认',
    appOwners: names.join('、') || '—',
    synced: item.last_successful_sync_at ? formatTime(item.last_successful_sync_at, 'm') : '—',
  };
}
