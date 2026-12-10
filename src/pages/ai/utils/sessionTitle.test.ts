import { describe, expect, it } from 'vitest';
import { sessionDisplayTitle, summaryToTitle } from './sessionTitle';

describe('会话标题', () => {
  it('优先使用 title', () => {
    expect(sessionDisplayTitle({ title: '43集群主机', summary: 'Summary: x' })).toBe('43集群主机');
  });

  it('存量无 title 时从 summary 提取首行并去 Markdown', () => {
    expect(summaryToTitle('Summary: 1. **Primary Request:** 查询主机')).toBe('1. Primary Request: 查询主机');
  });

  it('真实摘要首行只有 Summary: 前缀时跳到正文行', () => {
    const title = summaryToTitle('Summary:\n1. **Primary Request and Intent:** 查询 43 集群主机');
    expect(title.startsWith('1. Primary Request')).toBe(true);
    expect(title.endsWith('…')).toBe(true);
    expect(Array.from(title).length).toBeLessThanOrEqual(24);
  });

  it('超长截断到 24 字以内', () => {
    const title = summaryToTitle('主机主机主机主机主机主机主机主机主机主机主机主机主机主机');
    expect(Array.from(title).length).toBeLessThanOrEqual(24);
    expect(title.endsWith('…')).toBe(true);
  });

  it('空会话兜底', () => {
    expect(sessionDisplayTitle({})).toBe('新对话');
    expect(sessionDisplayTitle(null)).toBe('新对话');
  });
});
