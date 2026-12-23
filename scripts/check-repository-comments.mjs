import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import crypto from 'node:crypto';
import { declarationHash, metricViolations } from './repository-code-metrics.mjs';

const scope = JSON.parse(fs.readFileSync('scripts/repository-comment-scope.json', 'utf8'));

/** 收集手写 Repository 源码，跳过依赖和生成产物。 */
function collect(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? collect(file) : [file];
  });
}

/** 定位需要维护注释的具名函数和箭头函数绑定。 */
function functionName(node, source) {
  if (ts.isFunctionDeclaration(node) && node.name) return node.name.text;
  if (ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node) ||
      (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type))) return node.name.text;
  if (ts.isMethodDeclaration(node) && node.body) return node.name.getText(source);
  if (source.fileName.replaceAll('\\', '/').endsWith('src/service/repository.ts') && ts.isPropertyAssignment(node) &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
    return node.name.getText(source);
  }
  if (!ts.isVariableStatement(node) || node.declarationList.declarations.length !== 1) return '';
  const declaration = node.declarationList.declarations[0];
  if (!declaration.initializer) return '';
  if (ts.isArrowFunction(declaration.initializer) || ts.isFunctionExpression(declaration.initializer)) {
    return declaration.name.getText(source);
  }
  return '';
}

/** 检查完整文件行长，只有与冻结上游完全相同的旧超长行不属于本功能修改范围。 */
function inspectLineLengths(file, original) {
  const oldLines = new Set(scope.unchanged_long_lines[file.replaceAll('\\', '/')] || []);
  return original.split(/\r?\n/).flatMap((line, index) => {
    if ([...line].length <= 120 || oldLines.has(crypto.createHash('sha256').update(line).digest('hex'))) return [];
    return [{ file, name: `行长 ${[...line].length} 超过 120`, line: index + 1 }];
  });
}

/** 按 TypeScript 检查脚本块，并保留其在 Vue 文件中的原始行号。 */
function inspect(file, scriptBlock = null) {
  const original = fs.readFileSync(file, 'utf8');
  const match = scriptBlock;
  if (file.endsWith('.vue') && !match) {
    return [
      ...inspectLineLengths(file, original),
      ...[...original.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].flatMap((block) => inspect(file, block)),
    ];
  }
  const code = match ? match[1] : original;
  const offset = match ? original.indexOf(code, match.index) : 0;
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const findings = [];
  const baseline = new Set(scope.unchanged_declarations[file.replaceAll('\\', '/')] || []);
  /** 遍历声明，在普通 TS 和 Vue 脚本中使用相同的前置注释判定规则。 */
  function visit(node) {
    const name = functionName(node, source);
    if (ts.isFunctionLike(node) && node.body && !baseline.has(declarationHash(node, source))) {
      const violations = metricViolations(node, source, file.replaceAll('\\', '/'), scope);
      violations.forEach((violation) => {
        const line = original.slice(0, offset + node.getStart(source)).split('\n').length;
        findings.push({ file, name: violation, line });
      });
    }
    if (name && !baseline.has(declarationHash(node, source))) {
      const position = node.getStart(source);
      const comments = ts.getLeadingCommentRanges(code, node.getFullStart()) || [];
      const documented = comments.some((comment) => code.slice(comment.end, position).trim() === '');
      if (!documented) {
        findings.push({ file, name, line: original.slice(0, offset + position).split('\n').length });
      } else if (!comments.some((comment) => /[\u3400-\u9fff]/.test(code.slice(comment.pos, comment.end)))) {
        findings.push({ file, name: `${name}（需要中文说明）`, line: original.slice(0, offset + position).split('\n').length });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!scriptBlock) findings.push(...inspectLineLengths(file, original));
  return findings;
}

const files = [...new Set([
  ...Object.keys(scope.unchanged_declarations),
  ...collect('src/pages/repository'),
  'src/service/repository.ts',
  'src/pages/monitor/commandHelper/rerun.ts',
  'src/pages/osportrait/utils/disk-capacity.ts',
  'scripts/check-repository-comments.mjs',
  'scripts/typecheck-repository.mjs',
  'scripts/repository-code-metrics.mjs',
  'scripts/repository-code-metrics.test.mjs',
].map((file) => file.replaceAll('\\', '/')))]
  .filter((file) => /\.(ts|mts|vue|mjs|js|jsx)$/.test(file) && fs.existsSync(file));
const findings = files.flatMap((file) => inspect(file));
findings.forEach(({ file, line, name }) => console.error(`${file}:${line}: code quality: ${name}`));
console.log(`Repository frontend quality: files=${files.length} violations=${findings.length}`);
if (findings.length) process.exitCode = 1;
