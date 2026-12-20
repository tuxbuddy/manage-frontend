<template>
  <div
    class="markdown-content"
    v-html="renderedMarkdown"
    @click="handleClick"
  ></div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ChatToast } from '@/pages/ai/utils/ChatToast';
import DOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';
import type { Env, MarkdownItOptions, Renderer, Token } from 'markdown-it';
import hljs from 'highlight.js/lib/core';
// 引入深色主题作为基础（通过CSS覆盖实现亮色主题）
import 'highlight.js/styles/atom-one-dark.css';

// 导入常用语言支持
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import java from 'highlight.js/lib/languages/java';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import php from 'highlight.js/lib/languages/php';
import ruby from 'highlight.js/lib/languages/ruby';
import swift from 'highlight.js/lib/languages/swift';
import kotlin from 'highlight.js/lib/languages/kotlin';
import sql from 'highlight.js/lib/languages/sql';
import bash from 'highlight.js/lib/languages/bash';
import shell from 'highlight.js/lib/languages/shell';
import json from 'highlight.js/lib/languages/json';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import markdown from 'highlight.js/lib/languages/markdown';
import css from 'highlight.js/lib/languages/css';
import scss from 'highlight.js/lib/languages/scss';
import less from 'highlight.js/lib/languages/less';
// plaintext 是兜底语言：未注册的语言（含无语言标注的代码块）都会回落到它，
// 不注册会让 hljs.highlight 抛 Unknown language 并每次渲染刷两条 console 错误。
import plaintext from 'highlight.js/lib/languages/plaintext';

// 注册语言
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('java', java);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('php', php);
hljs.registerLanguage('ruby', ruby);
hljs.registerLanguage('swift', swift);
hljs.registerLanguage('kotlin', kotlin);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('shell', shell);
hljs.registerLanguage('json', json);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('css', css);
hljs.registerLanguage('scss', scss);
hljs.registerLanguage('less', less);
hljs.registerLanguage('plaintext', plaintext);

const props = defineProps({
  content: {
    type: String,
    required: true,
  },
});

// 语言显示名称映射
const languageNames: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  cpp: 'C++',
  csharp: 'C#',
  go: 'Go',
  rust: 'Rust',
  php: 'PHP',
  ruby: 'Ruby',
  swift: 'Swift',
  kotlin: 'Kotlin',
  sql: 'SQL',
  bash: 'Bash',
  shell: 'Shell',
  json: 'JSON',
  xml: 'XML',
  yaml: 'YAML',
  markdown: 'Markdown',
  css: 'CSS',
  scss: 'SCSS',
  less: 'Less',
  html: 'HTML',
  vue: 'Vue',
  jsx: 'JSX',
  tsx: 'TSX',
  plaintext: 'Plain Text',
};

// 创建 Markdown 解析器
const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  breaks: true, // 支持换行
});

// 自定义代码块渲染规则（参考answer组件的实现）
const defaultFenceRenderer = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens: Token[], idx: number, options: Required<MarkdownItOptions>, env: Env | undefined, self: Renderer) => {
  const token = tokens[idx];
  let code = token.content.trim();
  const lang = token.info.trim();

  // 过滤掉 shebang 行（如 #!/bin/bash, #!/usr/bin/env python 等）
  // 只在脚本语言中过滤（bash, sh, python, perl, ruby, node 等）
  const scriptLanguages = [
    'bash',
    'sh',
    'shell',
    'python',
    'py',
    'perl',
    'ruby',
    'rb',
    'node',
    'nodejs',
  ];
  if (scriptLanguages.includes(lang.toLowerCase())) {
    // 如果第一行是 shebang，则移除它
    const lines = code.split('\n');
    if (lines.length > 0 && lines[0].trim().startsWith('#!')) {
      lines.shift(); // 移除第一行
      code = lines.join('\n').trim(); // 重新组合代码
    }
  }

  // 确定有效的语言
  const validLanguage = lang && hljs.getLanguage(lang) ? lang : 'plaintext';

  try {
    // 高亮代码
    const highlighted = hljs.highlight(code, { language: validLanguage }).value;
    const displayLang =
      languageNames[validLanguage] || validLanguage.toUpperCase();

    // 保存原始代码（包含 shebang）用于复制
    const originalCode = token.content.trim();

    // 返回完整的代码块HTML（不会被额外包裹）
    return `<div class="code-block">
  <div class="code-header">
    <span class="language">${displayLang}</span>
    <a class="copy-button" data-code="${escapeHtml(originalCode).replace(/"/g, '&quot;')}">Copy</a>
  </div>
  <pre class="pre"><code class="hljs ${validLanguage}">${highlighted}</code></pre>
</div>`;
  } catch (error) {
    console.error('代码高亮失败:', error);
    // 降级处理
    const originalCode = token.content.trim();
    return `<div class="code-block">
  <div class="code-header">
    <span class="language">Plain Text</span>
    <a class="copy-button" data-code="${escapeHtml(originalCode).replace(/"/g, '&quot;')}">Copy</a>
  </div>
  <pre class="pre"><code>${escapeHtml(code)}</code></pre>
</div>`;
  }
};

// 表格横向滚动：宽表在气泡里不再被固定布局压成一字一行，
// 由 .markdown-table-wrap 承载 overflow-x。
const defaultTableOpen = md.renderer.rules.table_open;
md.renderer.rules.table_open = (tokens: Token[], idx: number, options: Required<MarkdownItOptions>, env: Env | undefined, self: Renderer) =>
  `<div class="markdown-table-wrap">${
    defaultTableOpen
      ? defaultTableOpen(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options)
  }`;

const defaultTableClose = md.renderer.rules.table_close;
md.renderer.rules.table_close = (tokens: Token[], idx: number, options: Required<MarkdownItOptions>, env: Env | undefined, self: Renderer) =>
  `${
    defaultTableClose
      ? defaultTableClose(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options)
  }</div>`;

// 自定义链接渲染规则（让所有链接在新窗口中打开）
const defaultLinkOpenRenderer =
  md.renderer.rules.link_open ||
  function (tokens: Token[], idx: number, options: Required<MarkdownItOptions>, env: Env | undefined, self: Renderer) {
    return self.renderToken(tokens, idx, options);
  };

md.renderer.rules.link_open = (tokens: Token[], idx: number, options: Required<MarkdownItOptions>, env: Env | undefined, self: Renderer) => {
  const token = tokens[idx];

  // 添加 target="_blank" 属性
  const targetIndex = token.attrIndex('target');
  if (targetIndex < 0) {
    token.attrPush(['target', '_blank']);
  } else {
    token.attrs![targetIndex][1] = '_blank';
  }

  // 添加 rel="noopener noreferrer" 属性（安全性考虑）
  const relIndex = token.attrIndex('rel');
  if (relIndex < 0) {
    token.attrPush(['rel', 'noopener noreferrer']);
  } else {
    token.attrs![relIndex][1] = 'noopener noreferrer';
  }

  // 调用默认渲染器
  return defaultLinkOpenRenderer(tokens, idx, options, env, self);
};

// HTML转义
const escapeHtml = (text: string): string => {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return text.replace(/[&<>"']/g, (m: string) => map[m]);
};

// 渲染 Markdown
// 使用 DOMPurify 对渲染后的 HTML 进行净化，防止 markdown-it(html:true) 放行原始 HTML 导致 XSS
const renderedMarkdown = computed(() => {
  return DOMPurify.sanitize(md.render(props.content), {
    ADD_ATTR: ['target', 'rel'],
  });
});

// 处理点击事件（用于复制按钮 - 参考answer组件的实现）
const handleClick = async (event: MouseEvent) => {
  const target = event.target as HTMLElement | null;
  const copyBtn = target?.closest('.copy-button');

  if (copyBtn) {
    event.preventDefault();
    event.stopPropagation();

    const code = copyBtn.getAttribute('data-code');
    if (!code) return;

    // 解码HTML实体
    const textarea = document.createElement('textarea');
    textarea.innerHTML = code;
    const decodedCode = textarea.value;

    try {
      // 优先使用现代API
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(decodedCode);
      } else {
        // 降级方案
        const tempTextarea = document.createElement('textarea');
        tempTextarea.value = decodedCode;
        tempTextarea.style.position = 'fixed';
        tempTextarea.style.opacity = '0';
        document.body.appendChild(tempTextarea);
        tempTextarea.focus();
        tempTextarea.select();
        document.execCommand('copy');
        document.body.removeChild(tempTextarea);
      }

      // 更新按钮状态
      const originalText = copyBtn.textContent;
      copyBtn.textContent = 'Copied!';
      copyBtn.classList.add('copied');

      // 1.5秒后恢复
      setTimeout(() => {
        copyBtn.textContent = originalText;
        copyBtn.classList.remove('copied');
      }, 1500);
    } catch (error) {
      console.error('复制失败:', error);
      ChatToast.error({
        content: '复制失败，请手动复制',
        duration: 2000,
      });
    }
  }
};
</script>

<style scoped>
</style>
