import MarkdownIt from 'markdown-it';
import sanitizeHtml from '../../../../utils/sanitizeHtml';

// Task output may contain HTML. Use one isolated renderer for progress and
// final results, then sanitize the complete output before inserting it.
const md = new MarkdownIt({ html: true, linkify: true });
md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
  tokens[idx].attrSet('target', '_blank');
  tokens[idx].attrSet('rel', 'noopener noreferrer');
  return self.renderToken(tokens, idx, options);
};

export default function renderProgressMarkdown(content: string): string {
  return sanitizeHtml(md.render(content));
}
