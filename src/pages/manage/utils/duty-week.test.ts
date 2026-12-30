import { describe, expect, it } from 'vitest';
import {
  dateStep, defaultWeek, elapsed, evidenceUTC, percent, validStart,
} from './duty-week';

describe('UTC duty review', () => {
  it('uses UTC Mondays across year, leap and timezone boundaries', () => {
    expect(defaultWeek(new Date('2029-01-01T00:01:00+08:00'))).toBe('2028-12-25');
    expect(defaultWeek(new Date('2029-01-01T00:01:00Z'))).toBe('2029-01-01');
    expect(dateStep('2024-03-01', -1)).toBe('2024-02-29');
    expect(dateStep('2024-02-29', 7)).toBe('2024-03-07');
    expect(dateStep('', 7)).toBe('');
    expect(validStart('2024-02-29', '2024-02-29')).toBe(true);
    ['2023-02-29', '2024-03-01', '1969-12-31', '2024-2-9', 'invalid', ''].forEach((date) => {
      expect(validStart(date, '2024-02-29')).toBe(false);
    });
  });

  it('retains explicit clears and exact UTC evidence even within the same millisecond', () => {
    const parse = (text: string) => evidenceUTC(text, '2026-07-08T09:10:11.530023002Z', Date.parse('2026-07-08T09:10:12Z'));
    expect(parse('')).toBe('');
    expect(parse('2026-07-08 09:10:11.530024')).toBe('2026-07-08T09:10:11.530024Z');
    expect(parse('2026-07-08T09:10:12Z')).toBe('2026-07-08T09:10:12Z');
    [
      ' ', '2026-07-08T09:10:11.530023Z', '2026-07-08T09:10:12.000001Z', '2026-07-08T09:10:11.9999999Z',
      '2026-07-08T09:10:12', '2026-07-08T09:10:12+08:00', '2026-07-08 09:10', '2026-07-08 09:10:60',
    ].forEach((text) => expect(parse(text)).toBeNull());
    expect(evidenceUTC('2026-02-29 20:00:00', '2026-02-01T00:00:00Z', Date.parse('2026-03-08T00:00:00Z'))).toBeNull();
  });

  it('keeps missing denominators and sub-second values visible', () => {
    expect(percent(null)).toBe('暂无样本');
    expect(percent(0)).toBe('0%');
    expect(percent(1)).toBe('100%');
    expect(percent(0.666667)).toBe('66.7%');
    expect(percent(0.000001)).toBe('<0.1%');
    expect(percent(0.999999)).toBe('>99.9%');
    expect(elapsed(null)).toBe('暂无样本');
    expect(elapsed(0)).toBe('0 秒');
    expect(elapsed(0.00001)).toBe('<0.01 秒');
    expect(elapsed(15.2999)).toBe('15.3 秒');
    expect(elapsed(61.5)).toBe('1 分 1.5 秒');
    expect(elapsed(7201)).toBe('2 小时 1 秒');
  });
});
