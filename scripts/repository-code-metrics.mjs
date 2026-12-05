import ts from 'typescript';
import crypto from 'node:crypto';

const printer = ts.createPrinter({ removeComments: true });

/** 使用编译器的稳定输出生成声明摘要，保留字符串和模板字面量内部的空白。 */
export function declarationHash(node, source) {
  const code = printer.printNode(ts.EmitHint.Unspecified, node, source);
  return crypto.createHash('sha256').update(code).digest('hex');
}

/** 统计函数自身的物理行数、语句和分支，不把嵌套函数混入父函数复杂度。 */
export function functionMetrics(node, source) {
  let statements = 0;
  let complexity = 1;
  /** 逐个计算本函数的语句与分支，遇到独立嵌套函数时停止深入。 */
  function visit(child) {
    if (child !== node && ts.isFunctionLike(child)) return;
    if (ts.isStatement(child) && !ts.isBlock(child) && !ts.isCaseBlock(child)) statements += 1;
    if (ts.isIfStatement(child) || ts.isForStatement(child) || ts.isForInStatement(child) ||
        ts.isForOfStatement(child) || ts.isWhileStatement(child) || ts.isDoStatement(child) ||
        ts.isCatchClause(child) || ts.isConditionalExpression(child) || ts.isCaseClause(child)) complexity += 1;
    if (ts.isBinaryExpression(child) && [ts.SyntaxKind.AmpersandAmpersandToken,
      ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(child.operatorToken.kind)) {
      complexity += 1;
    }
    ts.forEachChild(child, visit);
  }
  visit(node.body);
  const lines = source.getLineAndCharacterOfPosition(node.end).line -
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  return { lines, statements, complexity };
}

/** 仅对明确冻结的上游旧函数采用不劣化门禁，其他函数严格采用本功能阈值。 */
export function metricViolations(node, source, file, scope) {
  const name = node.name?.getText(source) || node.parent?.name?.getText(source) || '<anonymous>';
  const actual = functionMetrics(node, source);
  const limits = scope.legacy_function_limits[`${file}:${name}`] || { lines: 80, statements: 80, complexity: 20 };
  return Object.entries(actual).filter(([key, value]) => value > limits[key])
    .map(([key, value]) => `${name}: ${key}=${value}, limit=${limits[key]}`);
}
