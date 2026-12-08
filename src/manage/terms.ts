// 全局术语与状态常量：与原 旧系统 config/global.ts 的 GLOBAL_TERMS 对齐，
// 让新控制台沿用「实例→主机、项目→部门、集群→环境」的部署话术。
// 若某部署需要直白术语，只改这里的取值即可，页面文案全部经 TERMS 拼装。
export const TERMS = {
  INSTANCE: '主机',
  PROJECT: '部门',
  CLUSTER: '环境',
  REPOSITORY: '仓库',
} as const;

// Agent 状态（原 INSTANCE_STATUS_OPTIONS）：着色文本而非 tag。
export const AGENT_STATUS = {
  1: { text: '初始化', color: '#0052d9' },
  2: { text: '在线', color: '#008858' },
  3: { text: '离线', color: '#d54941' },
} as const;

export type AgentStatusKey = keyof typeof AGENT_STATUS;

// 由 last_seen_at 与离线阈值推导（manage-service 语义：blocked 恒为离线）。
export function agentStatusOf(agent: { online?: string; status?: string } | null | undefined): AgentStatusKey {
  if (!agent) return 3;
  if (agent.status === 'blocked') return 3;
  return agent.online === 'online' ? 2 : 3;
}

// 是否安装 Agent（原 INSTANCE_AGENT_STATUS_OPTIONS）。
export function agentInstalledTag(installed: boolean): { label: string; theme: 'success' | 'warning' } {
  return installed ? { label: '已安装', theme: 'success' } : { label: '未安装', theme: 'warning' };
}

// 设备类型（server_sub_type）：agent 上报 physical / virtual / unknown。
// 控制台统一走这里，避免各处自己写映射导致文案不一致。
export const DEVICE_TYPE = {
  physical: '物理机',
  virtual: '虚拟机',
  container: '容器',
} as const;

export function deviceTypeLabel(value?: string | null): string {
  const key = (value || '').trim().toLowerCase();
  if (!key) return '-';
  return (DEVICE_TYPE as Record<string, string>)[key] || value || '-';
}

export const ARCH_OPTIONS = [
  { label: 'noarch', value: 'noarch' },
  { label: 'src', value: 'src' },
  { label: 'x86_64', value: 'x86_64' },
  { label: 'aarch64', value: 'aarch64' },
];

// 图表 8 色板（原 DEFAULT_COLOR_OPTIONS）。
export const CHART_COLORS = [
  '#0052d9',
  '#00a870',
  '#ed7b2f',
  '#e34d59',
  '#834ec2',
  '#13c2c2',
  '#d4237a',
  '#fec600',
];
