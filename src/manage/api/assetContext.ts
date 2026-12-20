import { get, post } from './client';

export interface AssetContext {
  agent_id: string;
  resource_id: string;
  cluster_id: string;
  state: 'linked' | 'disabled' | 'stale' | 'restricted' | 'unavailable' | 'unlinked';
  project_name?: string;
  environment?: string;
  status?: string;
  last_successful_sync_at?: string;
  applications?: { name: string; owners: string[] }[];
  host_owners?: string[];
  environment_owners?: string[];
  recent_changes?: { at: string; summary: string }[];
}

export const stateText = {
  linked: '已关联',
  unlinked: '等待同步',
  restricted: '归属受限',
  stale: '同步已过期',
  unavailable: '台账暂不可用',
  disabled: '',
};

export async function readAsset(project: number, agent: number) {
  return get<AssetContext>(`/api/v1/projects/${project}/instances/${agent}/asset-context`);
}

export async function readAssets(project: number, ids: number[]) {
  const result = await post<{ list: AssetContext[] }>(`/api/v1/projects/${project}/asset-context/batch`, {
    agent_ids: ids,
  });
  return Object.fromEntries(result.list.map((item) => [item.agent_id, item])) as Record<string, AssetContext>;
}

export function ownerNames(a: AssetContext) {
  return [...new Set([...(a.host_owners || []), ...(a.applications || []).flatMap((app) => app.owners || [])])];
}

// Only attach a fresh read authorized for this turn's project. Omit people,
// notes, contact information and raw change values from the AI request.
export async function diagnosticAsset(project: number, agent: number, resource: string) {
  if (!project || !Number.isSafeInteger(agent) || agent < 1 || !resource) return;
  const data = await readAsset(project, agent).catch(() => null);
  if (!data || data.state !== 'linked' || data.resource_id !== resource) return;
  return {
    project_id: project,
    agent_id: agent,
    resource_id: data.resource_id,
    environment: data.environment,
    applications: data.applications?.slice(0, 8).map((app) => app.name.slice(0, 72)),
    observed_at: data.last_successful_sync_at,
    recent_changes: data.recent_changes,
  };
}
