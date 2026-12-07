/**
 * 时间展示：兼容后端两种形态——
 *   - Go time.Time 直接序列化的 RFC3339 字符串；
 *   - 秒级 Unix 时间戳（旧接口/前端本地构造）。
 */
export function formatTime(ts?: number | string | null): string {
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
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}