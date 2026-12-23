import { describe, expect, it } from 'vitest';

import { capacityAlarmSeries, isOpticalCapacitySeries } from './disk-capacity';

describe('optical media capacity scope', () => {
  it.each(['/dev/sr0', '/dev/sr12', 'sr1', '/dev/scd2', '/dev/cdrom', '/dev/dvd'])(
    'recognizes Linux optical device %s', (name) => {
      expect(isOpticalCapacitySeries({ tags: { name } })).toBe(true);
    });

  it.each([{ fstype: 'iso9660' }, { fs_type: 'udf' }, { device_type: 'optical' }])(
    'recognizes explicit optical metadata %j', (tags) => {
      expect(isOpticalCapacitySeries({ tags })).toBe(true);
    });

  it.each(['/dev/nvme0n1p2', '/dev/mapper/opencloudos-root', '/dev/loop0', 'overlay', 'efivarfs', '/data/sr0'])(
    'does not guess that %s is optical', (name) => {
      expect(isOpticalCapacitySeries({ tags: { name, readonly: 'true' } })).toBe(false);
    });

  it('keeps a full data disk, excludes optical in KPI/trend and does not mutate detail data', () => {
    const raw = [
      { tags: { name: '/dev/sr0' }, data_series: ['100', '100'] },
      { tags: { name: '/dev/mapper/data' }, data_series: ['100', '99'] },
    ];
    expect(capacityAlarmSeries('disk_usage', raw)).toEqual([raw[1]]);
    expect(capacityAlarmSeries('disk_util', raw)).toBe(raw);
    expect(raw).toHaveLength(2);
    expect(capacityAlarmSeries('disk_usage', [raw[0]])).toEqual([]);
    expect(capacityAlarmSeries('disk_usage', [{ tags: {} }])).toEqual([{ tags: {} }]);
  });
});
