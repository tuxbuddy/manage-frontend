import { describe, expect, it } from 'vitest';
import {
  buildQuickRange,
  formatDateTimeInput,
  toUnixSeconds,
} from './audit-time-range';

describe('audit time range helpers', () => {
  describe('toUnixSeconds', () => {
    it('把本地日期时间字符串转成秒级 unix 时间', () => {
      const value = toUnixSeconds('2026-12-11 00:00:00');
      expect(value).toBe(String(new Date(2026, 11, 11, 0, 0, 0).getTime() / 1000));
    });

    it('只给日期时按本地当天零点处理（不按 UTC 偏移）', () => {
      const value = toUnixSeconds('2026-12-11');
      expect(value).toBe(String(new Date(2026, 11, 11, 0, 0, 0).getTime() / 1000));
    });

    it('兼容 RFC3339 带时区的时间戳', () => {
      const value = toUnixSeconds('2026-12-11T00:00:00Z');
      expect(value).toBe(String(Date.parse('2026-12-11T00:00:00Z') / 1000));
    });

    it('空值与非法值返回 undefined', () => {
      expect(toUnixSeconds('')).toBeUndefined();
      expect(toUnixSeconds(undefined)).toBeUndefined();
      expect(toUnixSeconds('不是时间')).toBeUndefined();
    });

    it('已经是秒级数字的字符串原样透传', () => {
      expect(toUnixSeconds('1796918400')).toBe('1796918400');
    });
  });

  describe('formatDateTimeInput', () => {
    it('输出组件 value-type 要求的 YYYY-MM-DD HH:mm:ss', () => {
      const date = new Date(2026, 11, 11, 9, 8, 7);
      expect(formatDateTimeInput(date)).toBe('2026-12-11 09:08:07');
    });
  });

  describe('buildQuickRange', () => {
    const now = new Date(2026, 11, 11, 15, 30, 45);

    it('最近1小时：起点为当前时间前一小时', () => {
      const range = buildQuickRange('1h', now);
      expect(range.from).toBe('2026-12-11 14:30:45');
      expect(range.to).toBe('2026-12-11 15:30:45');
    });

    it('今天：从当天零点到当天末尾', () => {
      const range = buildQuickRange('today', now);
      expect(range.from).toBe('2026-12-11 00:00:00');
      expect(range.to).toBe('2026-12-11 23:59:59');
    });

    it('近7天：含今天在内的 7 个自然日', () => {
      const range = buildQuickRange('7d', now);
      expect(range.from).toBe('2026-12-05 00:00:00');
      expect(range.to).toBe('2026-12-11 23:59:59');
    });

    it('近30天：含今天在内的 30 个自然日', () => {
      const range = buildQuickRange('30d', now);
      expect(range.from).toBe('2026-11-12 00:00:00');
      expect(range.to).toBe('2026-12-11 23:59:59');
    });

    it('快捷范围落在 [from, to] 闭区间内且 from 不晚于 to', () => {
      (['1h', 'today', '7d', '30d'] as const).forEach((kind) => {
        const { from, to } = buildQuickRange(kind, now);
        expect(from <= to).toBe(true);
        const fromSec = Number(toUnixSeconds(from));
        const toSec = Number(toUnixSeconds(to));
        expect(fromSec).toBeLessThanOrEqual(toSec);
      });
    });
  });
});
