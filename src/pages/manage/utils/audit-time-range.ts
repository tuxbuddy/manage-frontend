// 操作记录页「时间范围」筛选的纯函数。
//
// 面板点选 / 手工键入回填的都是本地时间字符串（组件 value-type 固定为
// "YYYY-MM-DD HH:mm:ss"），后端 audit/logs 认的是秒级 unix 时间，这里统一转换。
// 单独成文件是为了能被 vitest 直接覆盖（与 pages/manage/utils 下其它工具模块一致）。

export const AUDIT_TIME_INPUT_FORMAT = 'YYYY-MM-DD HH:mm:ss';

// 本地日期/日期时间：不含时区后缀，一律按浏览器本地时间解释。
const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 把时间范围控件回填的值转成后端认的秒级 unix 时间字符串。
 * - "2026-12-11 00:00:00" / "2026-12-11" → 按本地时间解析（不能用 Date.parse，
 *   它对纯日期串按 UTC 解释，会整体偏 8 小时）。
 * - "2026-12-11T00:00:00Z" → RFC3339，带时区，按 UTC 解析。
 * - 已经是秒级数字的字符串原样透传。
 * - 空值/非法值返回 undefined（表示「这一侧不参与过滤」）。
 */
export function toUnixSeconds(value?: string | number | null): string | undefined {
  if (value === undefined || value === null) return undefined;
  const raw = String(value).trim();
  if (!raw) return undefined;
  if (/^\d+$/.test(raw)) return raw;

  const matched = LOCAL_DATETIME_RE.exec(raw);
  if (matched) {
    const [, year, month, day, hour = '0', minute = '0', second = '0'] = matched;
    const date = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    );
    if (Number.isNaN(date.getTime())) return undefined;
    return String(Math.floor(date.getTime() / 1000));
  }

  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return undefined;
  return String(Math.floor(parsed / 1000));
}

/** 输出组件 value-type 要求的 "YYYY-MM-DD HH:mm:ss" 字符串。 */
export function formatDateTimeInput(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export type AuditQuickRange = '1h' | 'today' | '7d' | '30d';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 快捷时间范围。返回的是控件可直接回填的本地时间字符串对。
 * - 1h：最近一小时（精确到秒，保留时分秒筛选能力）
 * - today：当天 00:00:00 ~ 23:59:59
 * - 7d / 30d：含今天在内的 N 个自然日
 */
export function buildQuickRange(
  kind: AuditQuickRange,
  now: Date = new Date(),
): { from: string; to: string } {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  switch (kind) {
  case '1h':
    return {
      from: formatDateTimeInput(new Date(now.getTime() - 60 * 60 * 1000)),
      to: formatDateTimeInput(now),
    };
  case 'today':
    return { from: formatDateTimeInput(startOfDay), to: formatDateTimeInput(endOfDay) };
  case '7d':
    return {
      from: formatDateTimeInput(new Date(startOfDay.getTime() - 6 * DAY_MS)),
      to: formatDateTimeInput(endOfDay),
    };
  case '30d':
    return {
      from: formatDateTimeInput(new Date(startOfDay.getTime() - 29 * DAY_MS)),
      to: formatDateTimeInput(endOfDay),
    };
  default:
    return { from: formatDateTimeInput(startOfDay), to: formatDateTimeInput(endOfDay) };
  }
}
