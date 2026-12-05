// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RepositoryTaskTarget } from './types';
import { RepositoryTaskStatus } from './types';
import { taskStatusLabel } from './utils';
import targetResult from './target-result';

/** 构造目标结果夹具，不修改实际目标或原始执行记录。 */
function target(fields: Partial<RepositoryTaskTarget> = {}): RepositoryTaskTarget {
  return { status: RepositoryTaskStatus.Failed, result_json: '{"exit_code":1}', ...fields } as RepositoryTaskTarget;
}

describe('target execution summary respects terminal status', () => {
  it('does not report success when the upstream error code is empty', () => {
    const value = target({ error_message: 'exec non-zero exit: 1' });
    expect(targetResult(value)).toBe('失败：exec non-zero exit: 1');
    expect(value.result_json).toBe('{"exit_code":1}');
  });

  it('ignores misleading success summaries for failed targets and preserves original errors', () => {
    expect(targetResult(target({ result_json: '{"summary":"执行成功"}' }))).toBe('失败');
    expect(targetResult(target({ result_json: 'malformed-json' }))).toBe('失败');
  });

  it('uses the existing authoritative Chinese error response and retains unknown codes', () => {
    expect(targetResult(target({ error_code: 'PACKAGE_INSTALL_TARGET_FAILED',
      error_message: 'raw technical detail', error_zh_message: '安装事务失败',
      error_zh_recommended_action: '检查节点日志' })))
      .toBe('失败：安装事务失败（PACKAGE_INSTALL_TARGET_FAILED）；建议：检查节点日志');
    expect(targetResult(target({ error_code: 'FUTURE_ERROR', error_message: 'original failure' })))
      .toBe('失败：original failure（FUTURE_ERROR）');
  });

  it.each([RepositoryTaskStatus.Pending, RepositoryTaskStatus.Running, RepositoryTaskStatus.CancelRequested,
    RepositoryTaskStatus.Canceled, RepositoryTaskStatus.PartialSuccess, RepositoryTaskStatus.Unspecified, 999])(
    'does not infer success for non-success status %s', (status) => {
      expect(targetResult(target({ status, result_json: '{"message":"执行成功"}' })))
        .toBe(taskStatusLabel(status));
    },
  );

  it('shows success output only for an explicitly successful target', () => {
    const success = target({ status: RepositoryTaskStatus.Success, result_json: '{"summary":"Installed demo"}' });
    expect(targetResult(success)).toBe('Installed demo');
    expect(targetResult(target({ status: RepositoryTaskStatus.Success, result_json: 'null' }))).toBe('成功');
    expect(targetResult(target({ status: RepositoryTaskStatus.Success, result_json: 'raw result' })))
      .toBe('raw result');
  });
});
