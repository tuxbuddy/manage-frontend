import { describe, expect, it } from 'vitest';
import type { RepositoryDistributionNode } from './types';
import { filterInstallTargetNodes, retainInstallTargetIDs, targetNodeIssue, validTargetAgentID } from './target-nodes';

/** node：为当前契约测试准备数据或验证结果，保留原有断言。 */
const node = (agent_id: string, ip: string, connected = true): RepositoryDistributionNode => ({
  agent_id,
  ip,
  connected,
  asset_status: '',
});

describe('package install node presentation', () => {
  it('keeps long Agent identities as exact strings', () => {
    const id = '18446744073709551614';
    expect(validTargetAgentID(id)).toBe(true);
    expect(retainInstallTargetIDs([id], [node(id, '192.0.2.1')])).toEqual([id]);
  });

  it.each(['', '0', '-1', 'invalid'])('disables invalid Agent identity %s', (id) => {
    expect(targetNodeIssue(node(id, '192.0.2.1'))).toBe('注册信息异常');
  });

  it('does not merge distinct Agents sharing an IP or mutate the source list', () => {
    const nodes = [node('11', '192.0.2.1', false), node('12', '192.0.2.1')];
    expect(filterInstallTargetNodes(nodes, '', false).map((item) => item.agent_id)).toEqual(['12', '11']);
    expect(nodes.map((item) => item.agent_id)).toEqual(['11', '12']);
  });

  it('searches IP and Agent identity without creating synthetic nodes', () => {
    const nodes = [node('11', '192.0.2.1', false), node('12', '192.0.2.2')];
    expect(filterInstallTargetNodes(nodes, '192.0.2.1', false)).toEqual([nodes[0]]);
    expect(filterInstallTargetNodes(nodes, '12', false)).toEqual([nodes[1]]);
    expect(filterInstallTargetNodes(nodes, '192.0.2.1', true)).toEqual([]);
    expect(filterInstallTargetNodes(nodes, 'unknown', false)).toEqual([]);
  });

  it('removes offline, missing and invalid selections after refresh', () => {
    const nodes = [node('11', '192.0.2.1', false), node('12', '192.0.2.2'), node('0', '192.0.2.3')];
    expect(retainInstallTargetIDs(['11', '12', '0', '13'], nodes)).toEqual(['12']);
  });
});
