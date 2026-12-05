import { marked } from 'marked';
import sanitizeHtml from '../../../../utils/sanitizeHtml';

const renderProgressMarkdown = (content: string): string => {
  const renderer = new marked.Renderer();

  renderer.link = ({ href, text }) =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

  const html = marked(content, {
    renderer,
    pedantic: false,
    gfm: true,
    breaks: false,
  });

  return sanitizeHtml(html as string);
};

export default renderProgressMarkdown;
