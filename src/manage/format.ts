/**
 * 时间展示：兼容后端两种形态——
 *   - Go time.Time 直接序列化的 RFC3339 字符串；
 *   - 秒级 Unix 时间戳（旧接口/前端本地构造）。
 * precision: 'm' = YYYY-MM-DD HH:mm（列表/详情），'s' = 带秒（日志/心跳）。
 */
export function formatTime(ts?: number | string | null, precision: 'm' | 's' = 's'): string {
  if (ts === undefined || ts === null || ts === '') {
    return '-';
  }
  let date: Date;
  if (typeof ts === 'string') {
    date = new Date(ts);
    if (Number.isNaN(date.getTime()) && /^\d+$/.test(ts)) {
      date = new Date(Number(ts) * 1000);
    }
  } else {
    date = new Date(ts * 1000);
  }
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (precision === 'm') {
    return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** 字节数人性化（B/KiB/MiB/GiB/TiB，与原仓库域 formatBytes 口径一致）。 */
export function formatBytes(bytes?: number | string | null): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '-';
  if (n === 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = n;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const text = value >= 100 || index === 0 ? String(Math.round(value)) : value.toFixed(1);
  return `${text} ${units[index]}`;
}

/** 任务耗时人性化（与原任务总览口径一致：s / m s / h m）。 */
export function formatDuration(seconds?: number | null): string {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n < 0) return '-';
  if (n < 60) return `${Math.round(n)}s`;
  if (n < 3600) {
    const m = Math.floor(n / 60);
    const s = Math.round(n % 60);
    return s ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(n / 3600);
  const m = Math.round((n % 3600) / 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** 摘要/校验和截断展示。 */
export function shortDigest(value?: string | null, size = 8): string {
  if (!value) return '-';
  return value.length <= size ? value : value.slice(0, size);
}
