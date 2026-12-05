import { describe, expect, it } from 'vitest';
import { distributionNodeChoices, distributionTargetExitCode, distributionTargetSummary } from './distribution-view';
import type { RepositoryDistributionNode, RepositoryDistributionTarget } from './types';

/** node：为当前契约测试准备数据或验证结果，保留原有断言。 */
const node = (ip: string, agent_id: string, connected = true): RepositoryDistributionNode => ({
  ip,
  agent_id,
  connected,
  asset_status: '',
});
/** target：为当前契约测试准备数据或验证结果，保留原有断言。 */
const target = (target_ip: string, status = 'SUCCESS'): RepositoryDistributionTarget => ({
  id: target_ip,
  target_ip,
  agent_id: '1234567890123456789',
  status,
  attempt_count: 1,
  exit_code: 0,
  output: '',
  output_ref: '',
  output_truncated: false,
  error_code: '',
  error_message: '',
  finished_at: '2026-10-22T10:00:00Z',
});

describe('distribution target presentation', () => {
  it('keeps failed and historical targets without consulting live nodes', () => {
    const values = [target('192.0.2.1'), target('192.0.2.2', 'FAILED'), target('192.0.2.3', 'TIMEOUT')];
    const result = distributionTargetSummary(values);
    expect(result.visible.map((value) => value.target_ip)).toEqual(['192.0.2.1', '192.0.2.2']);
    expect(result.hiddenCount).toBe(1);
    expect(result.all).toEqual(values);
  });

  it('handles no target, one target and exactly two targets', () => {
    expect(distributionTargetSummary().visible).toEqual([]);
    expect(distributionTargetSummary([target('192.0.2.1')]).hiddenCount).toBe(0);
    expect(distributionTargetSummary([target('192.0.2.1'), target('192.0.2.2')]).hiddenCount).toBe(0);
  });

  it.each(['PENDING', 'DISPATCHING', 'RUNNING'])(
    'does not turn a default zero exit code into a finished %s result',
    (status) => {
      expect(distributionTargetExitCode(target('192.0.2.1', status))).toBe('未返回');
    },
  );

  it('shows a real terminal exit code only with completion metadata', () => {
    expect(distributionTargetExitCode(target('192.0.2.1'))).toBe('0');
    expect(distributionTargetExitCode({ ...target('192.0.2.1', 'FAILED'), exit_code: 7 })).toBe('7');
    expect(distributionTargetExitCode({ ...target('192.0.2.1'), finished_at: undefined })).toBe('未返回');
  });
});

describe('distribution IP selection safety', () => {
  it('disables every identity on an ambiguous IP without rewriting Agent identifiers', () => {
    const values = distributionNodeChoices([
      node('192.0.2.1', '9007199254740993'),
      node('192.0.2.1', '9007199254740995', false),
    ]);
    expect(values.every((value) => value.unavailableReason.includes('多条注册信息'))).toBe(true);
    expect(values.map((value) => value.agent_id)).toEqual(['9007199254740993', '9007199254740995']);
    expect(new Set(values.map((value) => value.rowKey)).size).toBe(2);
  });

  it('disables invalid registration and inconsistent connection snapshots', () => {
    expect(distributionNodeChoices([node('192.0.2.1', '0')])[0].unavailableReason).toBe('注册信息异常');
    expect(
      distributionNodeChoices([node('192.0.2.1', '1'), node('192.0.2.1', '1', false)]).every((value) =>
        Boolean(value.unavailableReason),
      ),
    ).toBe(true);
  });

  it('sorts available nodes before offline nodes without making offline entries selectable', () => {
    const values = distributionNodeChoices([node('192.0.2.1', '1', false), node('192.0.2.2', '2')]);
    expect(values[0].ip).toBe('192.0.2.2');
    expect(values[0].unavailableReason).toBe('');
    expect(values[1].unavailableReason).toBe('节点离线');
  });
});
