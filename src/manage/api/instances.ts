// ==================== 实例 / 集群 / 清单 / 实例统计 ====================
//
// issue #1 从 api.ts 拆出：主机（Agent）资产、集群、软件/插件/硬件清单、
// 插件数据与实例统计。插件动作（pluginAction）下发后返回 ops.ts 的 OpsTask。
import { del, get, patch, post } from './client';
import type { PageData } from './types';
import type { OpsTask } from './ops';

export interface Agent {
  id: number;
  agent_uuid: string;
  project_id: number;
  cluster_id: number;
  asset_id: string;
  sn: string;
  hostname: string;
  ip: string;
  mac: string;
  os_name: string;
  os_family: string;
  os_version_id: string;
  os_kernel: string;
  arch: string;
  server_sub_type: string;
  agent_installed: boolean;
  maintainer: string;
  maintainer_bak: string;
  cpu_count: number;
  memory_kb: number;
  disk_kb: number;
  business_level1: string;
  business_level2: string;
  business_level3: string;
  department: string;
  operation_product: string;
  agent_version: string;
  status: string;
  online: string;
  registered_at: number;
  last_seen_at: number;
  created_at: number;
  updated_at: number;
}

export interface Cluster {
  id: number;
  project_id: number;
  name: string;
  description: string;
  agent_count: number;
  // 原版环境列表「创建人」列。
  created_by?: number;
  creator_name?: string;
  created_at: number;
  updated_at: number;
}

export interface ProjectOverview {
  project_id: number;
  machine_count: number;
  physical_machine_count: number;
  virtual_machine_count: number;
  online_count: number;
  offline_count: number;
  agent_installed_count: number;
  agent_missing_count: number;
  blocked_count: number;
  cluster_count: number;
  repository_count: number;
  status_count: Record<string, number>;
}

export interface InventoryPackage {
  id: number;
  agent_id: number;
  name: string;
  version: string;
  release: string;
  arch: string;
  source: string;
  collected_at: number;
}

export interface InventoryPlugin {
  id: number;
  agent_id: number;
  name: string;
  version: string;
  status: string;
  description: string;
  enabled: boolean;
  cron: string;
  run_on_boot: boolean;
  running: boolean;
  pid: number;
  last_run_at?: number;
  last_exit_code?: number;
  last_message: string;
  collected_at: number;
}

export interface ProjectPlugin extends InventoryPlugin {
  project_id: number;
  hostname: string;
  ip: string;
}

export interface InventoryPatch {
  id: number;
  agent_id: number;
  kernel: string;
  name: string;
  status: string;
  size?: number;
  load_count?: number;
  dependencies?: string;
  offset?: string;
  collected_at?: number;
}

export interface InventoryView {
  agent_id: number;
  packages: InventoryPackage[];
  patches: InventoryPatch[];
  plugins: InventoryPlugin[];
  system_args: Array<{ id: number; agent_id: number; name: string; value: string }>;
  // 主机资产四类（原版主机详情页签）；老 agent 不上报时为空数组。
  users?: InventoryUser[];
  nics?: InventoryNIC[];
  disks?: InventoryDisk[];
  pci?: InventoryPCIDevice[];
}

export interface InventoryUser {
  id: number;
  agent_id: number;
  name: string;
  uid: string;
  gid: string;
  group: string;
  home: string;
  shell: string;
  last_login?: string;
  collected_at?: number;
}

export interface InventoryNIC {
  id: number;
  agent_id: number;
  name: string;
  mac: string;
  mtu: number;
  state: string;
  ips: string;
  collected_at?: number;
}

export interface InventoryDisk {
  id: number;
  agent_id: number;
  device: string;
  mount_point: string;
  filesystem: string;
  total_bytes: number;
  used_bytes: number;
  avail_bytes: number;
  collected_at?: number;
}

export interface InventoryPCIDevice {
  id: number;
  agent_id: number;
  slot: string;
  type: string;
  vendor: string;
  collected_at?: number;
}

export interface PluginDatum {
  id: number;
  agent_id: number;
  plugin: string;
  version: string;
  group_name: string;
  metric_name: string;
  num_value?: number;
  str_value?: string;
  tags: string;
  ts: number;
}

export interface PluginGroup {
  plugin: string;
  group_name: string;
  count: number;
  last_ts: string;
}

/** Agent-supplied extension blocks are untrusted, even on a successful response. */
export interface AgentRuntimeStatus {
  agent_id: number;
  project_id?: number;
  online: string;
  last_heartbeat_at: number;
  heartbeat_age_sec: number;
  persistence_stats?: unknown;
}

export const instanceApi = {
  runtimeStatus: (agentId: number) => get<AgentRuntimeStatus>(`/api/v1/agents/${agentId}/runtime-status`),
  get: (agentId: number) => get<{ agent: Agent }>(`/api/v1/agents/${agentId}`),
  listClusters: (projectId: number) => get<{ list: Cluster[] }>(`/api/v1/projects/${projectId}/clusters`),
  createCluster: (projectId: number, data: { name: string; description?: string }) =>
    post<{ cluster: Cluster }>(`/api/v1/projects/${projectId}/clusters`, data),
  updateCluster: (clusterId: number, data: { name?: string; description?: string }) =>
    patch<{ cluster: Cluster }>(`/api/v1/clusters/${clusterId}`, data),
  deleteCluster: (clusterId: number) => del<{ ok: boolean }>(`/api/v1/clusters/${clusterId}`),
  overview: (projectId: number) => get<ProjectOverview>(`/api/v1/projects/${projectId}/overview`),
  // 筛选维度彼此独立：status=准入状态(allowed/blocked)，online_state=设备在线状态(online/offline)，
  // server_sub_type=设备类型(physical/virtual)，asset_id=固资编号，keyword=IP/主机名/MAC。
  listInstances: (projectId: number,
    params: { page?: number; page_size?: number; status?: string; keyword?: string; cluster_id?: number; os_name?: string; os_kernel?: string; asset_id?: string; server_sub_type?: string; online_state?: string }) =>
    get<PageData<Agent>>(`/api/v1/projects/${projectId}/instances`, params as Record<string, unknown>),
  quickSearch: (keyword: string) =>
    get<{ list: Agent[] }>('/api/v1/instances/quick-search', { keyword }),
  updateAsset: (agentId: number, data: Record<string, unknown>) =>
    patch<{ agent: Agent }>(`/api/v1/agents/${agentId}/asset`, data),
  remove: (agentId: number) => del<{ ok: boolean }>(`/api/v1/agents/${agentId}`),
  batchRemove: (projectId: number, agentIds: number[]) =>
    post<{ deleted: number }>(`/api/v1/projects/${projectId}/agents/batch-delete`, { agent_ids: agentIds }),
  importAgents: (projectId: number, agents: Array<Record<string, unknown>>) =>
    post<{ created: number; list: Agent[]; failures: Array<{ index: number; error: string }> }>(
      `/api/v1/projects/${projectId}/agents/import`, { agents }),
  importClusterMappings: (projectId: number,
    data: { cluster_id: number; instances: Array<{ agent_uuid?: string; ip?: string; asset_id?: string }> }) =>
    post<{ assigned: number; failures: string[] }>(
      `/api/v1/projects/${projectId}/cluster-instance-mappings/import`, data),
  inventory: (agentId: number) => get<InventoryView>(`/api/v1/agents/${agentId}/inventory`),
  pluginGroups: (agentId: number) =>
    get<{ list: PluginGroup[] }>(`/api/v1/agents/${agentId}/plugin-groups`),
  pluginData: (agentId: number,
    params: { plugin?: string; group?: string; keyword?: string; latest?: boolean; limit?: number }) =>
    get<{ list: PluginDatum[] }>(`/api/v1/agents/${agentId}/plugin-data`, {
      ...params,
      latest: params.latest ? 1 : undefined,
    } as Record<string, unknown>),
  packages: (agentId: number, keyword?: string) =>
    get<{ list: InventoryPackage[] }>(`/api/v1/agents/${agentId}/packages`, keyword ? { keyword } : undefined),
  listIPs: (agentId: number) =>
    get<{ list: Array<{ id: number; agent_id: number; ip: string; is_primary: boolean; created_at: string }> }>(
      `/api/v1/agents/${agentId}/ips`),
  addIP: (agentId: number, data: { ip: string; is_primary?: boolean }) =>
    post<{ ip: { id: number; ip: string; is_primary: boolean } }>(`/api/v1/agents/${agentId}/ips`, data),
  removeIP: (agentId: number, mappingId: number) =>
    del<{ ok: boolean }>(`/api/v1/agents/${agentId}/ips/${mappingId}`),
  agentPlugins: (agentId: number) => get<{ list: InventoryPlugin[] }>(`/api/v1/agents/${agentId}/plugins`),
  projectPlugins: (projectId: number) =>
    get<{ list: ProjectPlugin[] }>(`/api/v1/projects/${projectId}/plugins`),
  pluginAction: (agentId: number, plugin: string, action: string, extra?: Record<string, unknown>) =>
    post<{ task: OpsTask }>(`/api/v1/agents/${agentId}/plugins/actions`, { plugin, action, ...extra }),
  exportUrl: (projectId: number) => `/api/v1/projects/${projectId}/agents/export?format=csv`,
};

// ==================== 实例统计 ====================

export interface KernelStat {
  kernel: string;
  count: number;
}

export interface BusinessCount {
  business_level1: string;
  business_level2: string;
  business_level3: string;
  count: number;
}

export const instanceStatsApi = {
  kernelStats: (projectId: number, params: { cluster_id?: number; kernel?: string }) =>
    get<{ list: KernelStat[] }>(`/api/v1/projects/${projectId}/cluster-kernel-stats`, params as Record<string, unknown>),
  businessCounts: (projectId: number, params: { level1?: string; level2?: string; level3?: string }) =>
    get<{ list: BusinessCount[] }>(`/api/v1/projects/${projectId}/business-instance-counts`, params as Record<string, unknown>),
};
