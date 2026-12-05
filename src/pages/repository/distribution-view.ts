import type { RepositoryDistributionNode, RepositoryDistributionTarget } from './types';

/** distributionNodeChoices：封装本页面复用的数据转换或交互步骤。 */
export function distributionNodeChoices(nodes: RepositoryDistributionNode[]) {
  const identities = new Map<string, Set<string>>();
  const connections = new Map<string, Set<boolean>>();
  nodes.forEach((node) => {
    if (!identities.has(node.ip)) identities.set(node.ip, new Set());
    if (!connections.has(node.ip)) connections.set(node.ip, new Set());
    identities.get(node.ip)?.add(node.agent_id);
    connections.get(node.ip)?.add(node.connected);
  });
  return nodes
    .map((node, index) => {
      let unavailableReason = '';
      if (!node.ip || !node.agent_id || !/^[1-9]\d*$/.test(node.agent_id)) unavailableReason = '注册信息异常';
      else if ((identities.get(node.ip)?.size || 0) > 1 || (connections.get(node.ip)?.size || 0) > 1) {
        unavailableReason = '同一 IP 存在多条注册信息，请先在 TMS 确认有效节点';
      } else if (!node.connected) unavailableReason = '节点离线';
      return { ...node, rowKey: `${node.ip}:${node.agent_id}:${index}`, unavailableReason };
    })
    .sort((a, b) => {
      const available = Number(Boolean(a.unavailableReason)) - Number(Boolean(b.unavailableReason));
      return available || a.ip.localeCompare(b.ip, 'en', { numeric: true }) || a.agent_id.localeCompare(b.agent_id);
    });
}

/** distributionTargetSummary：封装本页面复用的数据转换或交互步骤。 */
export function distributionTargetSummary(targets?: RepositoryDistributionTarget[]) {
  const values = targets || [];
  return { visible: values.slice(0, 2), hiddenCount: Math.max(0, values.length - 2), all: values };
}

/** distributionTargetExitCode：封装本页面复用的数据转换或交互步骤。 */
export function distributionTargetExitCode(target: RepositoryDistributionTarget) {
  if (!['SUCCESS', 'FAILED', 'TIMEOUT', 'CANCELED'].includes(target.status) || !target.finished_at) return '未返回';
  return String(target.exit_code);
}
