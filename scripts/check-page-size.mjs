/**
 * page_size 字面量扫描（issue #24）。
 *
 * manage-service 各域分页上限 100（normalizePaging / maxPageSize=100），
 * page_size 传 200/500/999 会被服务端静默截断到 100——写大值等于静默丢
 * 数据。本脚本供 src/manage/page-size-guard.test.ts 调用（node:fs 等内建
 * 模块收敛在 scripts/*.mjs，tsconfig.manage 的 types 不含 node）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const EXTENSIONS = ['.ts', '.vue'];

function walk(dir) {
  const out = [];
  readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (EXTENSIONS.some((ext) => entry.name.endsWith(ext))) out.push(full);
  });
  return out;
}

/** 去掉注释，避免说明文字里的「page_size:200」被误报。 */
function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * 扫描 rootDir 下的 roots（相对路径），返回 page_size 字面量 > 100 的清单。
 * 每条形如 `<file>: page_size: 200`（绝对路径）。
 */
export default function findPageSizeOffenders(rootDir, roots = ['src/manage', 'src/pages/manage']) {
  const offenders = [];
  roots.forEach((rel) => {
    walk(join(rootDir, rel)).forEach((file) => {
      const content = stripComments(readFileSync(file, 'utf8'));
      const re = /page_size\s*:\s*(\d+)/g;
      let match = re.exec(content);
      while (match !== null) {
        const value = Number(match[1]);
        if (value > 100) offenders.push(`${file}: page_size: ${value}`);
        match = re.exec(content);
      }
    });
  });
  return offenders;
}
