import { describe, expect, it } from 'vitest';
import renderProgressMarkdown from './renderProgressMarkdown';

describe('monitor agent progress', () => {
  it('removes executable HTML from task output', () => {
    const html = renderProgressMarkdown(
      '<img src="x" onerror="document.body.dataset.xss = `executed`">',
    );

    expect(html).toContain('<img src="x">');
    expect(html).not.toMatch(/onerror|document\.body/i);
  });

  it('preserves safe markdown formatting', () => {
    const html = renderProgressMarkdown('**safe** [link](https://example.com)');

    expect(html).toContain('<strong>safe</strong>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
