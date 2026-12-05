import { describe, expect, it } from 'vitest';
import sanitizeHtml from './sanitizeHtml';

describe('sanitizeHtml', () => {
  it('removes executable HTML and unsafe URLs', () => {
    const sanitized = sanitizeHtml(`
      <img src="x" onerror="alert(document.cookie)">
      <script>alert(document.cookie)</script>
      <iframe src="https://example.com"></iframe>
      <a href="javascript:alert(document.cookie)">unsafe</a>
    `);

    expect(sanitized).toContain('<img src="x">');
    expect(sanitized).toContain('<a>unsafe</a>');
    expect(sanitized).not.toMatch(/onerror|script|iframe|javascript:/i);
  });

  it('preserves safe formatting and links', () => {
    const sanitized = sanitizeHtml(
      '<p><strong>safe</strong> <a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a></p>',
    );

    expect(sanitized).toContain('<strong>safe</strong>');
    expect(sanitized).toContain('href="https://example.com"');
    expect(sanitized).toContain('target="_blank"');
    expect(sanitized).toContain('rel="noopener noreferrer"');
  });
});
