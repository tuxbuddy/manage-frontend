/**
 * 整机监控指标 —— 单位换算工具
 *
 * 背景：后端 `metrics_description.unit` 存原始单位（如 KB / B），
 * `metrics_tag_info.convert_unit` 存目标显示单位（GB / MB）。
 * `footstone.MetricsMeta.ListMetricsMeta` 在返回时已经把 `convert_unit`
 * 覆盖到 `unit` 字段（前端拿到的 `unit` 直接是显示单位），但
 * `msg-etl.Metrics.ListMetricsSeries` / `ListMetricsData` 返回的
 * `data_series` 仍然是原始单位。所以前端必须自己做一次换算。
 *
 * 临时方案：在此处维护一份「metric_name → 除数」表，覆盖已知的
 * 字节系指标。新增字节系指标时只需在这里追加一行。
 *
 * 长期方案：后端 msg-etl 在 ListMetricsSeries 中按 convert_unit
 * 做服务端换算，前端直接使用即可。届时本表整体可移除。
 */
export const METRIC_UNIT_DIVISOR: Record<string, number> = {
  // 内存：KB → GB（÷ 1024 / 1024）
  mem_used: 1024 * 1024,
  mem_used_app: 1024 * 1024,
  // 网络：B → MB（÷ 1024 / 1024）
  rx_bytes: 1024 * 1024,
  tx_bytes: 1024 * 1024,
};

/** 对单个数值做换算；未配置的 metric 原样返回。 */
export function convertValue(metricName: string, raw: number | string | null | undefined): number {
  const v = Number(raw);
  if (!Number.isFinite(v)) return 0;
  const divisor = METRIC_UNIT_DIVISOR[metricName];
  return divisor ? v / divisor : v;
}

/**
 * 对一组 series（msg-etl 返回的 data 数组）原地换算 data_series。
 * 同一个 series 列表里的 metric_name 可能不同（列表里跨指标查询），
 * 因此每条 series 单独按自己的 metric_name 处理。
 */
export function convertSeriesData(items: any[]): void {
  if (!items || !Array.isArray(items)) return;
  items.forEach((it) => {
    const divisor = METRIC_UNIT_DIVISOR[it?.metric_name];
    if (!divisor || !Array.isArray(it?.data_series)) return;
    it.data_series = it.data_series.map((v: any) => {
      const n = Number(v);
      return Number.isFinite(n) ? n / divisor : 0;
    });
  });
}

/**
 * 智能格式化数值 + 单位：
 * - 字节单位（B / KB / MB / GB / TB）会自动升降级到最适合阅读的档位；
 * - 其它单位（%、ms 等）原样返回，按数量级选择小数位数。
 *
 * 输入的 value 必须是「已经按 convert_unit 换算过」之后的数值。
 */
export function formatValueWithUnit(value: number | null | undefined, unit: string): { value: string; unit: string } {
  if (value == null || Number.isNaN(Number(value))) {
    return { value: '--', unit: unit || '' };
  }
  let v = Number(value);
  let u = unit || '';

  const ladder = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let idx = ladder.indexOf(u);
  if (idx >= 0) {
    while (Math.abs(v) >= 1024 && idx < ladder.length - 1) {
      v /= 1024;
      idx += 1;
    }
    while (Math.abs(v) > 0 && Math.abs(v) < 1 && idx > 0) {
      v *= 1024;
      idx -= 1;
    }
    u = ladder[idx];
  }

  const abs = Math.abs(v);
  const digits = abs >= 100 ? 1 : 2;
  return { value: v.toFixed(digits), unit: u };
}
