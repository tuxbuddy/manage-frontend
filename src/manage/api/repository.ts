// ==================== 软件仓库 ====================
//
// issue #1 从 api.ts 拆出：仓库 CRUD/同步/发布、上游源、任务与日志、
// 包管理、节点物料、上传控制、上游模板/过滤/预检/导入、仓库 AI 分析。
// 包安装/迁移等动作下发后复用 ops.ts 的 OpsTask；AI 分析会话复用 ai.ts 的
// LegacyAISession 契约（均为 type-only 引用，无运行时依赖）。
import { http, del, get, patch, post, put } from './client';
import type { PageData } from './types';
import type { OpsTask } from './ops';
import type { LegacyAISession } from './ai';

export interface Repository {
  id: number;
  project_id: number;
  name: string;
  package_format: string;
  arch: string;
  mirror_path: string;
  description: string;
  status: string;
  source_count: number;
  system_product?: string;
  product_version?: string;
  type?: string;
  gpg_policy?: string;
  sync_mode?: string;
  bandwidth_limit_bytes?: number;
  max_parallel_downloads?: number;
  metadata_signing_key_ref?: string;
  allow_upload?: boolean;
  primary_storage_node_id?: string;
  // 列表聚合（后端 repository_stats 提供）。
  package_count?: number;
  content_bytes?: number;
  last_sync_at?: string;
  published_revision?: string;
  created_at: number;
  updated_at: number;
}

export interface UpstreamSource {
  id: number;
  repository_id: number;
  name: string;
  url: string;
  enabled: boolean;
  created_at: number;
}

export interface RepositoryPackage {
  id: number;
  repository_id: number;
  name: string;
  version: string;
  release: string;
  arch: string;
  location: string;
  checksum_type: string;
  checksum: string;
  size: number;
  summary: string;
  // 包来源：sync（同步自上游）/ upload（手动上传）。原版仓库详情的「来源」列。
  origin?: string;
  // 入库时间（epoch 秒）；历史数据没有值，接口返回 0，界面显示 '-'。
  created_at?: number;
}

export interface RepositoryTask {
  id: number;
  repository_id: number;
  type: string;
  status: string;
  summary: string;
  total: number;
  succeeded: number;
  failed: number;
  created_at: number;
  finished_at: number;
  // 原版任务总览的「执行节点 / 失败摘要」。
  storage_node_id?: number;
  storage_node_name?: string;
  failure_summary?: string;
  // 原版任务总览的「开始时间 / 触发方式」。
  started_at?: number;
  trigger?: string;
}

export interface RepositoryRevision {
  id: number;
  repository_id: number;
  revision_key: string;
  status: string;
  package_format: string;
  package_count: number;
  signed?: boolean;
  signing_key_id?: string;
  signing_key_name?: string;
  metadata_sha256: string;
  manifest_sha256: string;
  created_at: number;
}

export interface NodeConfigFile {
  path: string;
  content: string;
  mode: string;
}

export interface NodeConfig {
  repository_id: number;
  repository_name: string;
  package_format: string;
  arch: string;
  revision: string;
  revision_url: string;
  signed?: boolean;
  gpg_key_path?: string;
  gpg_key?: string;
  files: NodeConfigFile[];
  commands: string[];
}

export interface RepositoryDistribution {
  id: number;
  repository_id: number;
  revision_id: number;
  revision_key: string;
  agent_id: number;
  agent_hostname: string;
  status: string;
  message?: string;
  created_at: number;
  updated_at: number;
}

export const repositoryApi = {
  list: (projectId: number, params: { page?: number; page_size?: number; package_format?: string; keyword?: string }) =>
    get<PageData<Repository>>(`/api/v1/projects/${projectId}/repositories`, params as Record<string, unknown>),
  create: (projectId: number, data: { name: string; package_format: string; arch: string; mirror_path: string; description?: string }) =>
    post<{ repository: Repository }>(`/api/v1/projects/${projectId}/repositories`, data),
  // 按 id 单查：详情页直接打开/刷新时 URL 上没有 project_id，不能依赖列表接口。
  get: (id: number) => get<{ repository: Repository }>(`/api/v1/repositories/${id}`),
  update: (id: number, data: { name?: string; description?: string; status?: string }) =>
    patch<{ repository: Repository }>(`/api/v1/repositories/${id}`, data),
  listSources: (id: number) => get<{ list: UpstreamSource[] }>(`/api/v1/repositories/${id}/sources`),
  createSource: (id: number, data: { name: string; url: string }) =>
    post<{ source: UpstreamSource }>(`/api/v1/repositories/${id}/sources`, data),
  triggerCheck: (id: number) => post<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/checks`),
  triggerSync: (id: number) => post<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/sync`),
  listPackages: (id: number, params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<RepositoryPackage>>(`/api/v1/repositories/${id}/packages`, params as Record<string, unknown>),
  listTasks: (id: number, params: { page?: number; page_size?: number }) =>
    get<PageData<RepositoryTask>>(`/api/v1/repositories/${id}/tasks`, params as Record<string, unknown>),
  publish: (id: number) => post<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/publish`),
  listRevisions: (id: number, params: { page?: number; page_size?: number }) =>
    get<PageData<RepositoryRevision>>(`/api/v1/repositories/${id}/revisions`, params as Record<string, unknown>),
  getNodeConfig: (id: number, revision?: string) =>
    get<{ config: NodeConfig }>(`/api/v1/repositories/${id}/node-config`, revision ? { revision } : undefined),
  createDistribution: (id: number, data: { agent_ids: number[]; revision?: string }) =>
    post<{ list: RepositoryDistribution[] }>(`/api/v1/repositories/${id}/distributions`, data),
  listDistributions: (id: number, params: { page?: number; page_size?: number }) =>
    get<PageData<RepositoryDistribution>>(`/api/v1/repositories/${id}/distributions`, params as Record<string, unknown>),
  gcRevisions: (id: number) => post<{ removed: number }>(`/api/v1/repositories/${id}/revisions/gc`),
};

// ==================== 仓库扩展 ====================

export interface RepositoryTaskLog {
  id: number;
  level: string;
  message: string;
  created_at: number;
}

export const repositoryExtraApi = {
  // 批量创建/更新：按 mirror_path 匹配已有仓库（对应原版「批量 Repo 配置」）。
  batchApply: (projectId: number, items: Array<Record<string, unknown>>) =>
    post<{ list: Repository[]; failures: Array<{ index: number; error: string }> }>(
      `/api/v1/projects/${projectId}/repositories/batch-apply`, { items }),
  remove: (id: number) => del<{ ok: boolean }>(`/api/v1/repositories/${id}`),
  syncAsync: (id: number) => post<{ queued: boolean }>(`/api/v1/repositories/${id}/sync-async`),
  publishAsync: (id: number) => post<{ queued: boolean }>(`/api/v1/repositories/${id}/publish-async`),
  updateSource: (repositoryId: number, sourceId: number, data: Record<string, unknown>) =>
    patch<{ source: UpstreamSource }>(`/api/v1/repositories/${repositoryId}/sources/${sourceId}`, data),
  removeSource: (repositoryId: number, sourceId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/sources/${sourceId}`),
  taskDetail: (repositoryId: number, taskId: number) =>
    get<{ task: RepositoryTask; logs: RepositoryTaskLog[] }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}`),
  cancelTask: (repositoryId: number, taskId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}/cancel`),
  retryTask: (repositoryId: number, taskId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}/retry`),
  getSchedule: (id: number) => get<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule`),
  upsertSchedule: (id: number, data: { interval_sec: number; enabled: boolean }) =>
    put<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule`, data),
  pauseSchedule: (id: number) => post<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule/pause`),
  resumeSchedule: (id: number) => post<{ schedule: Record<string, unknown> }>(`/api/v1/repositories/${id}/sync-schedule/resume`),
  listGPGKeys: (id: number) => get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${id}/gpg-keys`),
  createGPGKey: (id: number, data: { name?: string; public_key: string }) =>
    post<{ key: Record<string, unknown> }>(`/api/v1/repositories/${id}/gpg-keys`, data),
  deleteGPGKey: (id: number, keyId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${id}/gpg-keys/${keyId}`),
  listQuarantine: (id: number) => get<{ list: RepositoryPackage[] }>(`/api/v1/repositories/${id}/quarantine`),
  quarantine: (id: number, packageId: number, reason?: string) =>
    post<{ ok: boolean }>(`/api/v1/repositories/${id}/packages/${packageId}/quarantine`, { reason }),
  release: (id: number, packageId: number) =>
    post<{ ok: boolean }>(`/api/v1/repositories/${id}/packages/${packageId}/release`),
  removePackage: (id: number, packageId: number) =>
    del<{ task: RepositoryTask }>(`/api/v1/repositories/${id}/packages/${packageId}`),
  inventoryExportUrl: (id: number) => `/api/v1/repositories/${id}/inventory/export?format=csv`,
  install: (id: number, data: { agent_ids: number[]; packages: string[]; action?: string }) =>
    post<{ task: OpsTask }>(`/api/v1/repositories/${id}/package-install`, data),
};

// ==================== 仓库 AI / 节点物料 / 上传控制 ====================

export interface RepositoryUpload {
  id: number;
  repository_id: number;
  filename: string;
  name: string;
  version: string;
  release: string;
  arch: string;
  size: number;
  chunk_size: number;
  total_chunks: number;
  status: string;
}

export interface RepositoryAIAnalysis {
  id: number;
  repository_id: number;
  session_id: number;
  question: string;
  answer: string;
  feedback: string;
  rating: number;
  created_at: string;
}

export const repositoryAIApi = {
  // 同 analyzeRepository：仓库 AI 分析耗时明显超过默认 20s，单独放宽到 180s。
  analyze: (repositoryId: number) =>
    post<{ session: LegacyAISession; answer: string; analysis?: RepositoryAIAnalysis }>(
      `/api/v1/repositories/${repositoryId}/ai-analysis`,
      {},
      { timeout: 180000 },
    ),
  context: (repositoryId: number) =>
    get<{ context: string }>(`/api/v1/repositories/${repositoryId}/ai-context`),
  analyses: (repositoryId: number) =>
    get<{ list: RepositoryAIAnalysis[] }>(`/api/v1/repositories/${repositoryId}/ai-analyses`),
  feedback: (analysisId: number, data: { feedback: string; rating: number }) =>
    post<{ analysis: RepositoryAIAnalysis }>(`/api/v1/ai-analyses/${analysisId}/feedback`, data),
};

export interface NodeArtifact {
  id: number;
  repository_id: number;
  node_id: number;
  name: string;
  version: string;
  arch: string;
  filename: string;
  size: number;
  sha256: string;
  created_at: string;
}

export const repositoryContentApi = {
  beginUpload: (repositoryId: number, data: {
    filename: string; size: number; name?: string; version?: string; release?: string; arch?: string;
    chunk_size?: number;
  }) => post<{ upload: RepositoryUpload }>(`/api/v1/repositories/${repositoryId}/uploads`, data),
  putChunk: (repositoryId: number, uploadId: number, index: number, data: Blob) =>
    http.put(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/chunks/${index}`, data, {
      headers: { 'Content-Type': 'application/octet-stream' },
    }) as unknown as Promise<{ upload: RepositoryUpload }>,
  completeUpload: (repositoryId: number, uploadId: number) =>
    post<{ package: RepositoryPackage }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/complete`),
  abortUpload: (repositoryId: number, uploadId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}`),
  pauseUpload: (repositoryId: number, uploadId: number) =>
    post<{ upload: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/pause`),
  resumeUpload: (repositoryId: number, uploadId: number) =>
    post<{ upload: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/uploads/${uploadId}/resume`),
  distribution: (repositoryId: number, distributionId: number) =>
    get<{ distribution: Record<string, unknown> }>(
      `/api/v1/repositories/${repositoryId}/distributions/${distributionId}`,
    ),
  distributionsExportUrl: (repositoryId: number) =>
    `/api/v1/repositories/${repositoryId}/distributions/export`,
  nodeArtifacts: (repositoryId: number) =>
    get<{ list: NodeArtifact[] }>(`/api/v1/repositories/${repositoryId}/node-artifacts`),
  uploadNodeArtifact: (repositoryId: number, form: FormData) =>
    http.post(`/api/v1/repositories/${repositoryId}/node-artifacts`, form) as unknown as Promise<{
      artifact: NodeArtifact;
    }>,
  deleteNodeArtifact: (repositoryId: number, artifactId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/node-artifacts/${artifactId}`),
  nodeArtifactDownloadUrl: (repositoryId: number, artifactId: number) =>
    `/api/v1/repositories/${repositoryId}/node-artifacts/${artifactId}/download`,
  previewInventory: (repositoryId: number, rows: Array<Record<string, unknown>>) =>
    post<{ total: number; matched: number; missing: Array<Record<string, unknown>>;
      updates: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/inventory/import/preview`, { rows }),
  confirmInventory: (repositoryId: number, rows: Array<Record<string, unknown>>, mode = 'missing') =>
    post<{ updated: number; missing: number }>(
      `/api/v1/repositories/${repositoryId}/inventory/import/confirm`, { rows, mode }),
  diagnosisDownloadUrl: (repositoryId: number, taskId: number) =>
    `/api/v1/repositories/${repositoryId}/tasks/${taskId}/diagnosis?download=1`,
  taskLogsUrl: (repositoryId: number, taskId: number) =>
    `/api/v1/repositories/${repositoryId}/tasks/${taskId}/logs/download`,
  taskLogs: (repositoryId: number, taskId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/tasks/${taskId}/logs`),
  uploadChunks: (repositoryId: number, uploadId: number) =>
    get<{ upload: Record<string, unknown>; list: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/uploads/${uploadId}/chunks`),
  quarantineHistory: (repositoryId: number, limit = 200) =>
    get<{ list: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/quarantine/history`, { limit }),
  signingKeys: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/signing-keys`),
  nodeTasks: (repositoryId: number, limit = 100) =>
    get<{ list: Array<Record<string, unknown>> }>(
      `/api/v1/repositories/${repositoryId}/node-tasks`, { limit }),
  validationReportUrl: (repositoryId: number) =>
    `/api/v1/repositories/${repositoryId}/validation-report?format=csv`,
};

// ==================== 仓库上游模板 / 过滤 / 预检 / 导入 ====================

export interface UpstreamProfile {
  id: number;
  project_id: number;
  name: string;
  system_product: string;
  product_version: string;
  channel: string;
  url_template: string;
  package_format: string;
  arch: string;
  include_packages: string;
  exclude_packages: string;
  description: string;
  enabled: boolean;
}

export const repositoryProfileApi = {
  list: (projectId: number) =>
    get<{ list: UpstreamProfile[] }>(`/api/v1/projects/${projectId}/upstream-profiles`),
  create: (projectId: number, data: Record<string, unknown>) =>
    post<{ profile: UpstreamProfile }>(`/api/v1/projects/${projectId}/upstream-profiles`, data),
  update: (profileId: number, data: Record<string, unknown>) =>
    patch<{ profile: UpstreamProfile }>(`/api/v1/upstream-profiles/${profileId}`, data),
  remove: (profileId: number) => del<{ ok: boolean }>(`/api/v1/upstream-profiles/${profileId}`),
  setFilters: (repositoryId: number, data: { include_packages: string; exclude_packages: string }) =>
    put<{ repository: Repository }>(`/api/v1/repositories/${repositoryId}/filters`, data),
  batchApply: (projectId: number, data: Record<string, unknown>) =>
    post<{ list: Repository[] }>(`/api/v1/projects/${projectId}/repositories/batch-apply`, data),
  preflight: (repositoryId: number, nodeId: number) =>
    post<{ record: Record<string, unknown> }>(`/api/v1/repositories/${repositoryId}/preflight`, {
      node_id: nodeId,
    }),
  migrate: (repositoryId: number, nodeId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/migrate`, { node_id: nodeId }),
  syncRemote: (repositoryId: number, nodeId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/sync-remote`, { node_id: nodeId }),
  publishRemote: (repositoryId: number, nodeId: number) =>
    post<{ task: RepositoryTask }>(`/api/v1/repositories/${repositoryId}/publish-remote`, { node_id: nodeId }),
  enrollments: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/enrollments`),
  createEnrollment: (repositoryId: number, data: Record<string, unknown>) =>
    post<{ enrollment: Record<string, unknown>; token_value: string }>(
      `/api/v1/repositories/${repositoryId}/enrollments`, data),
  installSources: (repositoryId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/repositories/${repositoryId}/install-sources`),
  createInstallSource: (repositoryId: number, data: { name: string; url: string }) =>
    post<{ source: Record<string, unknown> }>(
      `/api/v1/repositories/${repositoryId}/install-sources`, data),
  deleteInstallSource: (repositoryId: number, sourceId: number) =>
    del<{ ok: boolean }>(`/api/v1/repositories/${repositoryId}/install-sources/${sourceId}`),
  allowlists: (projectId: number) =>
    get<{ list: Array<Record<string, unknown>> }>(`/api/v1/projects/${projectId}/registration-allowlist`),
  createAllowlist: (projectId: number, data: { pattern: string; note?: string }) =>
    post<{ allowlist: Record<string, unknown> }>(
      `/api/v1/projects/${projectId}/registration-allowlist`, data),
  deleteAllowlist: (projectId: number, id: number) =>
    del<{ ok: boolean }>(`/api/v1/projects/${projectId}/registration-allowlist/${id}`),
};
