import type { RepositoryDistributionNode } from './types';

/** validTargetAgentID：封装本页面复用的数据转换或交互步骤。 */
export function validTargetAgentID(value: string) {
  return /^[1-9]\d*$/.test(value || '');
}

/** targetNodeIssue：封装本页面复用的数据转换或交互步骤。 */
export function targetNodeIssue(node: RepositoryDistributionNode) {
  if (!validTargetAgentID(node.agent_id)) return '注册信息异常';
  if (!node.connected) return '节点离线';
  return '';
}

/** filterInstallTargetNodes：封装本页面复用的数据转换或交互步骤。 */
export function filterInstallTargetNodes(nodes: RepositoryDistributionNode[], query: string, onlineOnly: boolean) {
  const keyword = query.trim().toLowerCase();
  return nodes
    .filter((node) => !onlineOnly || node.connected)
    .filter((node) => !keyword || `${node.ip}\n${node.agent_id}`.toLowerCase().includes(keyword))
    .sort((a, b) => {
      const availability = Number(!targetNodeIssue(b)) - Number(!targetNodeIssue(a));
      return (
        availability ||
        a.ip.localeCompare(b.ip, undefined, { numeric: true }) ||
        a.agent_id.localeCompare(b.agent_id, undefined, { numeric: true })
      );
    });
}

/** retainInstallTargetIDs：封装本页面复用的数据转换或交互步骤。 */
export function retainInstallTargetIDs(ids: string[], nodes: RepositoryDistributionNode[]) {
  const available = new Set(nodes.filter((node) => !targetNodeIssue(node)).map((node) => node.agent_id));
  return ids.filter((id) => available.has(id));
}
