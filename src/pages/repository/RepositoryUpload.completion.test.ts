// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

describe('repository detail upload completion handler (isolated handler, not full page mount)', () => {
  it('refreshes tasks and quarantine while retaining the queue and page after completion', async () => {
    const source = readFileSync('src/pages/repository/detail.vue', 'utf8');
    const { descriptor } = parse(source);
    const script = descriptor.scriptSetup!.content;
    const syntax = ts.createSourceFile('detail.ts', script, ts.ScriptTarget.Latest, true);
    const handler = syntax.statements.find(
      (node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === 'uploadCompleted',
    );
    expect(handler?.body).toBeDefined();
    expect(descriptor.template!.content).toContain('@completed="uploadCompleted"');
    expect(descriptor.template!.content).toContain(':key="repository.id" :repository="repository"');
    const loadTasks = vi.fn().mockResolvedValue(undefined);
    const loadQuarantine = vi.fn().mockResolvedValue(undefined);
    const uploadVisible = { value: true };
    const activeTab = { value: 'packages' };
    // 执行当前父组件的原始处理函数，仅注入其依赖的外部引用。
    runInNewContext(`(${handler!.getText(syntax)})()`, { loadTasks, loadQuarantine, uploadVisible, activeTab });
    await Promise.resolve();
    expect(loadTasks).toHaveBeenCalledTimes(1);
    expect(loadQuarantine).toHaveBeenCalledTimes(1);
    expect(uploadVisible.value).toBe(true);
    expect(activeTab.value).toBe('packages');
  });
});
