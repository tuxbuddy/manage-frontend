/**
 * 会话列表标题：title 是首问生成的短标题（≤24 字）；
 * 存量会话没有 title 时才回退到 summary，并剥掉摘要的 Markdown/前缀。
 * summary 本身是给上下文压缩用的 9 段文本，不能直接进侧栏。
 */

const MAX_TITLE_CHARS = 24;

function cleanSummaryLine(line: string): string {
  return line
    .replace(/^(Summary\s*[:：]|摘要\s*[:：])\s*/i, '')
    .replace(/[*#`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function summaryToTitle(summary?: string): string {
  const raw = (summary || '').trim();
  if (!raw) return '';
  // 摘要首行通常只有 "Summary:" 前缀（正文从第二行开始），
  // 所以必须逐行清理后取第一条"清完还有内容"的行，不能直接取第一行。
  const cleaned = raw.split('\n').map(cleanSummaryLine).find((line) => line !== '') || '';
  if (!cleaned) return '';
  const chars = Array.from(cleaned);
  if (chars.length <= MAX_TITLE_CHARS) return cleaned;
  const head = chars
    .slice(0, MAX_TITLE_CHARS - 1)
    .join('')
    .replace(/[\s,，.。;；:：、]+$/, '');
  return `${head || chars.slice(0, MAX_TITLE_CHARS - 1).join('')}…`;
}

export function sessionDisplayTitle(
  session: { title?: string; summary?: string } | null | undefined,
): string {
  if (!session) return '新对话';
  const title = (session.title || '').trim();
  if (title) return title;
  return summaryToTitle(session.summary) || '新对话';
}
