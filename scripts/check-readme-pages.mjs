#!/usr/bin/env node
/**
 * check-readme-pages.mjs — README 页面清单与路由表一致性检查（issue #4）。
 *
 * 规则（单向，避免给路由新增页面加文档义务）：
 *   1. README / README-zh_CN.md 中提到的每个 /manage/* 路由，
 *      必须真实存在于 src/router/index.js 的路由表；
 *   2. 两个 README 中的相对链接必须指向仓库内真实存在的文件；
 *   3. README 声明的 npm scripts 必须存在于 package.json。
 *
 * 用法：node scripts/check-readme-pages.mjs（失败非零退出，供 CI 调用）
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROUTER_FILE = path.join(ROOT, 'src/router/index.js');

const errors = [];

// ---------- 1. 从路由表收集全部可达的 /manage 路径 ----------
const routerSrc = readFileSync(ROUTER_FILE, 'utf8');
const rawPaths = [...routerSrc.matchAll(/path:\s*'([^']+)'/g)].map((m) => m[1]);
const routerPaths = new Set();
for (const p of rawPaths) {
  if (p.startsWith('/:pathMatch')) continue;
  // 无前导斜杠的是 /manage 布局的 children
  routerPaths.add(p.startsWith('/') ? p : `/manage/${p.replace(/^\//, '')}`);
}

// ---------- 2. 从 README 表格行提取 /manage 路由引用 ----------
// 只看 markdown 表格行，避免把正文里的 src/manage/api.ts、../manage-service
// 之类的普通文字误当作路由引用。
const readmeFiles = ['README.md', 'README-zh_CN.md'].map((f) => path.join(ROOT, f));
const referenced = new Map(); // path -> [file]
for (const file of readmeFiles) {
  const src = readFileSync(file, 'utf8');
  const tableLines = src.split('\n').filter((line) => line.trimStart().startsWith('|'));
  for (const line of tableLines) {
    for (const m of line.matchAll(/\/manage[a-z0-9/:_\-.]*/g)) {
      let p = m[0].replace(/[.，、）*]*$/, '');
      p = p.replace(/\/+$/, '');
      if (!p || p === '/manage') continue; // 布局父路由单独记录即可
      if (!referenced.has(p)) referenced.set(p, []);
      referenced.get(p).push(path.basename(file));
    }
  }
}

for (const [p, files] of referenced) {
  if (!routerPaths.has(p)) {
    errors.push(`README 引用了路由表中不存在的路径 "${p}"（${files.join(', ')}）`);
  }
}

// ---------- 3. 相对链接存在性 ----------
for (const file of readmeFiles) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\]\((\.{1,2}\/[^)#]+|\.\/[^)#]+)\)/g)) {
    const target = path.resolve(path.dirname(file), m[1]);
    if (!existsSync(target)) {
      errors.push(`${path.basename(file)} 中相对链接指向不存在的文件：${m[1]}`);
    }
  }
}

// ---------- 4. README 声明的 npm scripts 必须存在 ----------
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
for (const file of readmeFiles) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/`npm run ([a-z0-9:.\-]+)`/g)) {
    if (!pkg.scripts[m[1]]) {
      errors.push(`${path.basename(file)} 引用了不存在的 npm script：npm run ${m[1]}`);
    }
  }
}

if (errors.length) {
  console.error('README 一致性检查失败：');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`README 一致性检查通过：${referenced.size} 个 /manage 路径、链接与 scripts 均与实现一致。`);
