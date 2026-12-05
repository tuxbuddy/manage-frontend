import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';
import { declarationHash, functionMetrics, metricViolations } from './repository-code-metrics.mjs';

/** 解析一个函数声明，供摘要与阈值边界测试复用。 */
function declaration(code) {
  const source = ts.createSourceFile('fixture.ts', code, ts.ScriptTarget.Latest, true);
  return { node: source.statements[0], source };
}

/** 获取函数的声明摘要，不移除字面量中的任何空白。 */
function fingerprint(code) {
  const { node, source } = declaration(code);
  return declarationHash(node, source);
}

test('声明摘要忽略注释和普通排版差异', () => {
  assert.equal(fingerprint('function value(){return "a b";}'),
    fingerprint('/** 中文说明。 */\nfunction value() { return "a b"; }'));
});

test('字符串内部空格变化不能被误认作未修改的上游声明', () => {
  const upstream = fingerprint('function value() { return "a b"; }');
  const changed = fingerprint('function value() { return "ab"; }');
  assert.notEqual(changed, upstream);
  assert.equal(new Set([upstream]).has(changed), false);
});

test('模板字面量和正则表达式中的空白参与声明摘要', () => {
  assert.notEqual(fingerprint('function value() { return `a b`; }'),
    fingerprint('function value() { return `ab`; }'));
  assert.notEqual(fingerprint('function value() { return /a b/; }'),
    fingerprint('function value() { return /ab/; }'));
});

test('短函数的语句与复杂度统计正确', () => {
  const { node, source } = declaration('function okay() { return 1; }');
  assert.deepEqual(functionMetrics(node, source), { lines: 1, statements: 1, complexity: 1 });
});

test('严格拒绝超过80行、80语句或复杂度达到21的函数', () => {
  const cases = [
    ['function value() {\n' + '\n'.repeat(80) + 'return 1;\n}', 'lines='],
    ['function value() {' + 'x();'.repeat(81) + '}', 'statements=81'],
    ['function value() {' + Array.from({ length: 20 }, (_, i) => `if(x${i}) return ${i};`).join('') + '}',
      'complexity=21'],
  ];
  for (const [code, expected] of cases) {
    const { node, source } = declaration(code);
    assert.ok(metricViolations(node, source, 'fixture.ts', { legacy_function_limits: {} })
      .some((message) => message.includes(expected)));
  }
});
