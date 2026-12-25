// 由 scripts/gen-api-client.mjs 从 manage-service idl/http/repository.proto 生成，禁止手改。
// 生成产物标记：GENERATED-BY-GEN-API-CLIENT（漂移守卫与 lint/格式化豁免依赖此注释块）。
// 再生成：npm run gen:api-client（需要本地检出 manage-service，或用 MANAGE_SERVICE_DIR 指定）。
// 漂移守卫：src/manage/api/repository.idl-drift.test.ts（IDL 变更未同步再生成时，test:repository / npm test 失败）。
// 输入清单（sha256 见 manifest.ts）：api/api.proto, http/repository.proto
// 映射约定：proto3 标量 → number（含 int64/uint64，见脚本头部说明）；显式 optional → `?:`；repeated → T[]。

// eslint-disable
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
  created_at: number;
  updated_at: number;
  system_product: string;
  product_version: string;
  type: string;
  gpg_policy: string;
  sync_mode: string;
  bandwidth_limit_bytes: number;
  max_parallel_downloads: number;
  metadata_signing_key_ref: string;
  allow_upload: boolean;
  primary_storage_node_id: string;
}

export interface CreateRepositoryReq {
  project_id: string;
  name: string;
  package_format: string;
  arch: string;
  mirror_path: string;
  description: string;
  system_product: string;
  product_version: string;
  type: string;
  gpg_policy: string;
  sync_mode: string;
  bandwidth_limit_bytes: number;
  max_parallel_downloads: number;
  metadata_signing_key_ref: string;
  allow_upload?: boolean;
  primary_storage_node_id: string;
}

export interface CreateRepositoryResp {
  repository: Repository;
}

export interface ListRepositoriesReq {
  project_id: string;
  page: number;
  page_size: number;
  package_format: string;
  keyword: string;
}

export interface ListRepositoriesResp {
  list: Repository[];
  total: number;
  page: number;
  page_size: number;
}

export interface GetRepositoryReq {
  repository_id: string;
}

export interface GetRepositoryResp {
  repository: Repository;
}

export interface UpdateRepositoryReq {
  repository_id: string;
  name: string;
  description: string;
  status: string;
  system_product: string;
  product_version: string;
  type: string;
  gpg_policy: string;
  sync_mode: string;
  bandwidth_limit_bytes: number;
  max_parallel_downloads: number;
  metadata_signing_key_ref: string;
  allow_upload?: boolean;
  primary_storage_node_id: string;
}

export interface UpdateRepositoryResp {
  repository: Repository;
}

export interface UpstreamSource {
  id: number;
  repository_id: number;
  name: string;
  url: string;
  enabled: boolean;
  created_at: number;
}

export interface CreateSourceReq {
  repository_id: string;
  name: string;
  url: string;
}

export interface CreateSourceResp {
  source: UpstreamSource;
}

export interface ListSourcesReq {
  repository_id: string;
}

export interface ListSourcesResp {
  list: UpstreamSource[];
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
}

export interface TriggerCheckReq {
  repository_id: string;
}

export interface TriggerCheckResp {
  task: RepositoryTask;
}

export interface ListTasksReq {
  repository_id: string;
  page: number;
  page_size: number;
  task_type: string;
  project_id: number;
}

export interface ListTasksResp {
  list: RepositoryTask[];
  total: number;
  page: number;
  page_size: number;
  project_id: number;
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
  epoch: string;
  upstream_url: string;
}

export interface TriggerSyncReq {
  repository_id: string;
}

export interface TriggerSyncResp {
  task: RepositoryTask;
}

export interface ListPackagesReq {
  repository_id: string;
  page: number;
  page_size: number;
  keyword: string;
}

export interface ListPackagesResp {
  list: RepositoryPackage[];
  total: number;
  page: number;
  page_size: number;
}

export interface RepositoryRevision {
  id: number;
  repository_id: number;
  revision_key: string;
  status: string;
  package_format: string;
  package_count: number;
  signed: boolean;
  signing_key_id: string;
  signing_key_name: string;
  metadata_sha256: string;
  manifest_sha256: string;
  created_at: number;
}

export interface PublishRepositoryReq {
  repository_id: string;
}

export interface PublishRepositoryResp {
  task: RepositoryTask;
}

export interface ListRevisionsReq {
  repository_id: string;
  page: number;
  page_size: number;
}

export interface ListRevisionsResp {
  list: RepositoryRevision[];
  total: number;
  page: number;
  page_size: number;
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
  signed: boolean;
  gpg_key_path: string;
  gpg_key: string;
  files: NodeConfigFile[];
  commands: string[];
}

export interface GetNodeConfigReq {
  repository_id: string;
  revision: string;
}

export interface GetNodeConfigResp {
  config: NodeConfig;
}

export interface RepositoryDistribution {
  id: number;
  repository_id: number;
  revision_id: number;
  revision_key: string;
  agent_id: number;
  agent_hostname: string;
  status: string;
  message: string;
  created_at: number;
  updated_at: number;
}

export interface CreateDistributionReq {
  repository_id: string;
  agent_ids: number[];
  revision: string;
}

export interface CreateDistributionResp {
  list: RepositoryDistribution[];
}

export interface ListDistributionsReq {
  repository_id: string;
  page: number;
  page_size: number;
}

export interface ListDistributionsResp {
  list: RepositoryDistribution[];
  total: number;
  page: number;
  page_size: number;
}

export interface AgentRepositoryConfig {
  distribution_id: number;
  repository_id: number;
  repository_name: string;
  package_format: string;
  revision: string;
  status: string;
  message: string;
  config: NodeConfig;
  error: string;
}

export interface ListAgentRepositoryConfigsReq {
  agent_id: string;
}

export interface ListAgentRepositoryConfigsResp {
  list: AgentRepositoryConfig[];
}

export interface AckRepositoryConfigReq {
  agent_id: string;
  distribution_id: string;
  status: string;
  message: string;
}

export interface AckRepositoryConfigResp {
  ok: boolean;
}
