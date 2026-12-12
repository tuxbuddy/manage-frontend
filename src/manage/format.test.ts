import { describe, expect, it } from 'vitest';

import { formatBytes, formatDuration, formatTime } from './format';

describe('formatTime', () => {
  it('formats Go RFC3339 strings with seconds by default', () => {
    // 本地时区固定写法：用 UTC 时间戳构造字符串，断言只看结构
    expect(formatTime('2026-01-02T03:04:05Z')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('supports minute precision', () => {
    expect(formatTime('2026-01-02T03:04:05Z', 'm')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it('treats plain numeric strings as unix seconds', () => {
    // 1767225600 = 2026-01-01T00:00:00Z
    expect(formatTime('1767225600')).toMatch(/^2026-01-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('treats numbers as unix seconds', () => {
    expect(formatTime(1767225600)).toMatch(/^2026-01-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('returns - for empty and invalid input', () => {
    expect(formatTime(undefined)).toBe('-');
    expect(formatTime(null)).toBe('-');
    expect(formatTime('')).toBe('-');
    expect(formatTime('not-a-date')).toBe('-');
  });
});

describe('formatBytes', () => {
  it('formats B/KiB/MiB humanized sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    // 非零且 <100 的数值保留一位小数（1.0/1.5）
    expect(formatBytes(1024)).toBe('1.0 KiB');
    expect(formatBytes(1536)).toBe('1.5 KiB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MiB');
    expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe('3.0 GiB');
  });

  it('returns - for negative, NaN and undefined', () => {
    expect(formatBytes(-1)).toBe('-');
    expect(formatBytes(undefined)).toBe('-');
    expect(formatBytes('abc')).toBe('-');
  });

  it('renders null as "0 B" (Number(null) === 0 口径，保持现状)', () => {
    expect(formatBytes(null)).toBe('0 B');
  });
});

describe('formatDuration', () => {
  it('formats seconds/minutes/hours the same way as the task overview', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(60)).toBe('1m');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(formatDuration(3600)).toBe('1h');
    expect(formatDuration(3660)).toBe('1h 1m');
  });

  it('returns - for invalid input', () => {
    expect(formatDuration(undefined)).toBe('-');
    expect(formatDuration(-5)).toBe('-');
    expect(formatDuration(Number.NaN)).toBe('-');
  });
});
