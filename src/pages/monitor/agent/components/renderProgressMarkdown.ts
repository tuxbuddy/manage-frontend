import { marked } from 'marked';
import sanitizeHtml from '../../../../utils/sanitizeHtml';

const renderProgressMarkdown = (content: string): string => {
  const renderer = new marked.Renderer();

  // marked 12：通过 options 传入的 Renderer 仍按位置参数调用 link(href, title, text)；
  // token 对象签名只在 marked.use({ renderer }) 注册时启用。此前按对象解构
  // 导致链接渲染成 href="undefined"。
  renderer.link = (...args: unknown[]) => {
    const token = (
      typeof args[0] === 'object' && args[0] !== null ? args[0] : { href: args[0], text: args[2] }
    ) as { href: string; text: string };
    const { href, text } = token;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  };

  const html = marked(content, {
    renderer,
    pedantic: false,
    gfm: true,
    breaks: false,
  });

  return sanitizeHtml(html as string);
};

export default renderProgressMarkdown;
