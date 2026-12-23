import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

describe('tagsDialog — 维度选择下拉框修复 (TDD)', () => {
  const sourceFile = readFileSync(
    resolve(__dirname, '../tagsDialog.vue'),
    'utf-8'
  );

  // ═══ 修复项验证 ═══

  // TC1: popup-props 下拉面板挂载到 body
  it('TC1: t-select 绑定了 popup-props (attach: body, zIndex, maxHeight)', () => {
    expect(sourceFile).toContain('popup-props');
    expect(sourceFile).toContain("attach: 'body'");
    expect(sourceFile).toMatch(/zIndex:\s*9999/);
    expect(sourceFile).toContain('maxHeight');
  });

  // TC2: filterable 搜索过滤
  it('TC2: t-select 开启了 filterable 搜索过滤', () => {
    expect(sourceFile).toContain('filterable');
  });

  // TC3: placeholder 提示文字
  it('TC3: t-select 包含 placeholder 提示', () => {
    expect(sourceFile).toContain('placeholder');
    expect(sourceFile).toContain('可按名称搜索过滤');
  });

  // TC4: Set 去重 — performance_platform 分支
  it('TC4: performance_platform 分支使用 new Set 去重', () => {
    const idx = sourceFile.indexOf('performance_platform');
    const block = sourceFile.substring(idx, idx + 300);
    expect(block).toContain('new Set');
    expect(block).toContain('.filter(');
    expect(block).toContain('.map(');
  });

  // TC5: Set 去重 — os_monitor 默认分支
  it('TC5: os_monitor 默认分支使用 new Set 去重', () => {
    // 第二个 new Set 应在 performance_platform 块之后
    const firstSet = sourceFile.indexOf('new Set');
    const secondSet = sourceFile.indexOf('new Set', firstSet + 1);
    expect(secondSet).toBeGreaterThan(firstSet);
    const block = sourceFile.substring(secondSet - 50, secondSet + 200);
    expect(block).toContain('.filter(');
    expect(block).toContain('.map(');
  });

  // TC6: 去重后不会产生重复 tag — 逻辑验证
  it('TC6: Set 去重消除了 forEach.push 的重复写入', () => {
    // 修复前: props.data.data.forEach(item => formData.tag.push(...))
    // 修复后: formData.tag = [...new Set(...)]
    expect(sourceFile).not.toMatch(/forEach.*formData\.tag\.push/);
    expect(sourceFile).toMatch(/formData\.tag\s*=\s*\[\.\.\.new Set/);
  });

  // ═══ 回归验证 ═══

  // TC7: 「是否同步其他指标」开关
  it('TC7: 「是否同步其他指标」t-switch 逻辑未变', () => {
    expect(sourceFile).toContain('是否同步其他指标');
    expect(sourceFile).toContain('t-switch');
    expect(sourceFile).toContain('formData.sync');
    expect(sourceFile).toContain("slotProps.value ? '是' : '否'");
  });

  // TC8: 表单验证规则
  it('TC8: 维度 required 验证规则未变 (回归)', () => {
    expect(sourceFile).toContain("tag: [{ required: true, message: '维度不能为空'}]");
  });

  // TC9: emit 事件接口
  it('TC9: 组件 emit 事件签名未变 (回归)', () => {
    expect(sourceFile).toContain("defineEmits(['update:value', 'close', 'confirm'])");
  });

  // TC10: props 接口
  it('TC10: 组件 props 接口未变 (回归)', () => {
    expect(sourceFile).toContain('isShow');
    expect(sourceFile).toContain('metricData');
    expect(sourceFile).toContain('pluginName');
    expect(sourceFile).toContain('portraitApi');
  });

  // TC11: 磁盘/cpu 维度不受影响
  it('TC11: cpu_id / period / device 分支逻辑未变 (回归)', () => {
    expect(sourceFile).toContain("first.tag_name === 'cpu_id'");
    expect(sourceFile).toContain("first.tag_name === 'period'");
    expect(sourceFile).toContain('options.value.sort');
  });

  // TC12: 不引入全局样式
  it('TC12: 未引入全局样式变更', () => {
    // scoped 样式是局部隔离的
    const styleMatch = sourceFile.match(/<style/g);
    expect(styleMatch ? styleMatch.length : 0).toBeLessThanOrEqual(1);
  });
});
