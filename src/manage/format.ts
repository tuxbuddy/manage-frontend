/** 秒级 Unix 时间戳 → 本地时间字符串。 */
export function formatTime(ts?: number): string {
  if (!ts) {
    return '-';
  }
  const date = new Date(ts * 1000);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}