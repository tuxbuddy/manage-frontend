/** MetricSeries：磁盘指标序列及设备名称。 */
type MetricSeries = {
  metric_name?: string;
  tags?: Record<string, string>;
};

// 历史 os_monitor 数据仅携带名称；Linux 的 sr/scd 表示光驱
// 设备，不应根据使用率、只读状态或挂载路径推断设备类型。
export function isOpticalCapacitySeries(series: MetricSeries): boolean {
  const tags = series.tags || {};
  const filesystem = (tags.fstype || tags.fs_type || tags.filesystem || '').toLowerCase();
  const deviceType = (tags.device_type || '').toLowerCase();
  const device = tags.name || tags.device || '';
  return (
    ['iso9660', 'udf'].includes(filesystem) ||
    ['optical', 'rom', 'cdrom'].includes(deviceType) ||
    /^(?:\/dev\/)?(?:sr\d+|scd\d+|cdrom\d*|dvd\d*)$/.test(device)
  );
}

/** capacityAlarmSeries：按设备类型筛选参与容量告警的磁盘指标。 */
export function capacityAlarmSeries<T extends MetricSeries>(metricName: string, series: T[]): T[] {
  return metricName === 'disk_usage' ? series.filter((item) => !isOpticalCapacitySeries(item)) : series;
}
