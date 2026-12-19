export enum RepositoryType {
  Unspecified = 0,
  Baseline = 1,
  Update = 2,
  Private = 3,
}

export enum RepositoryArchitecture {
  Unspecified = 0,
  X86_64 = 1,
  AArch64 = 2,
  Noarch = 3,
}

export enum RepositoryGPGPolicy {
  Unspecified = 0,
  Disabled = 1,
  VerifyPackage = 2,
  Audit = 3,
  Enforce = 4,
}

export type RepositoryPackageSignatureStatus = 'UNCHECKED' | 'VALID' | 'UNSIGNED' | 'UNAUTHORIZED' | 'BAD_SIGNATURE';

export enum RepositorySyncMode {
  Unspecified = 0,
  Mirror = 1,
  Append = 2,
}

export enum RepositoryInventoryConflictStrategy {
  Unspecified = 0,
  Fail = 1,
  Skip = 2,
  Rename = 3,
}

/** RepositoryInventoryImportItem：清单导入中单个对象的动作、错误与仓库配置。 */
export type RepositoryInventoryImportItem = {
  source_repository_id: string;
  source_name: string;
  action: 'CREATE' | 'SKIP' | 'ERROR';
  message: string;
  spec?: RepositorySpec;
};

/** RepositoryInventoryImportPreview：绑定用户、摘要和版本的清单导入预览。 */
export type RepositoryInventoryImportPreview = {
  preview_id: string;
  schema_version: string;
  preview_digest: string;
  resource_version: string;
  expires_at?: ProtoTimestamp;
  status: string;
  items: RepositoryInventoryImportItem[];
  warnings: string[];
};

export enum RepositorySyncScheduleCadence {
  Unspecified = 0,
  Daily = 1,
  Weekly = 2,
}

export enum RepositorySyncScheduleStatus {
  Unspecified = 0,
  Enabled = 1,
  Paused = 2,
  AutoPaused = 3,
}

export enum RepositoryTaskStatus {
  Unspecified = 0,
  Pending = 1,
  Running = 2,
  CancelRequested = 3,
  Canceled = 4,
  Success = 5,
  Failed = 6,
  PartialSuccess = 7,
}

export enum RepositoryTaskType {
  Unspecified = 0,
  Sync = 1,
  Upload = 2,
  DeletePackage = 3,
  RebuildMetadata = 4,
  DeleteRepository = 5,
  Publish = 6,
  Validate = 7,
  Distribute = 8,
  MigrateRepository = 9,
  NodeInstall = 10,
  PackageInstall = 11,
  InventoryImport = 12,
}

export enum RepositoryStorageNodeStatus {
  Unspecified = 0,
  Unknown = 1,
  Online = 2,
  Offline = 3,
  Disabled = 4,
}

export type ProtoTimestamp =
  | string
  | {
      seconds?: string | number;
      nanos?: number;
    };

/** PageResponse：服务端分页响应。 */
export type PageResponse = {
  count?: string | number;
  page_count?: string | number;
  page_number?: string | number;
  page_size?: string | number;
};

export type RepositoryUploadStatus =
  | 'RECEIVING'
  | 'PAUSED'
  | 'READY'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'ABORTED';

/** RepositoryUploadSession：服务端上传会话与分片进度。 */
export type RepositoryUploadSession = {
  id: string;
  repository_id: string;
  task_id: string;
  file_name: string;
  expected_size: string | number;
  received_size: string | number;
  actual_sha256: string;
  status: RepositoryUploadStatus;
  error_code: string;
  error_message: string;
  expires_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
  client_fingerprint: string;
  chunk_size: number;
  total_chunks: number;
  uploaded_count: number;
};

/** RepositoryUploadChunk：已保存分片的索引、大小与摘要。 */
export type RepositoryUploadChunk = {
  chunk_index: number;
  size_bytes: number;
  sha256: string;
  created_at?: ProtoTimestamp;
};

export type RepositoryUploadQueueStatus = 'QUEUED' | 'UPLOADING' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

/** RepositoryUploadQueueItem：单文件上传队列项及客户端运行状态。 */
export type RepositoryUploadQueueItem = {
  key: string;
  fingerprint: string;
  fileName: string;
  totalBytes: number;
  uploadedBytes: number;
  status: RepositoryUploadQueueStatus;
  uploadId: string;
  taskId: string;
  sha256: string;
  errorMessage: string;
  restored: boolean;
  pauseRequested: boolean;
  cancelRequested: boolean;
  file?: File;
};

export type PersistedRepositoryUpload = Pick<
  RepositoryUploadQueueItem,
  'key' | 'fingerprint' | 'fileName' | 'totalBytes' | 'uploadedBytes' | 'status' | 'uploadId' | 'taskId' | 'sha256'
>;

/** RepositorySpec：创建或更新仓库的配置字段。 */
export type RepositorySpec = {
  project_id: string;
  system_product: string;
  product_version: string;
  name: string;
  description: string;
  type: RepositoryType;
  architecture: RepositoryArchitecture;
  upstream_url: string;
  allow_upload: boolean;
  enabled: boolean;
  gpg_policy: RepositoryGPGPolicy;
  include_packages: string[];
  exclude_packages: string[];
  primary_storage_node_id: string;
  sync_mode: RepositorySyncMode;
  bandwidth_limit_bytes: string | number;
  max_parallel_downloads: number;
  metadata_signing_key_ref: string;
};

/** RepositorySyncSchedule：同步计划及最近运行状态。 */
export type RepositorySyncSchedule = {
  id: string;
  repository_id: string;
  project_id: string | number;
  cadence: RepositorySyncScheduleCadence;
  timezone: string;
  day_of_week: number;
  hour: number;
  minute: number;
  status: RepositorySyncScheduleStatus;
  last_run_at?: ProtoTimestamp;
  next_run_at?: ProtoTimestamp;
  consecutive_failures: number;
  failure_threshold: number;
  last_error_code: string;
  last_error_message: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
  created_by: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

export type SoftwareRepository = RepositorySpec & {
  id: string;
  publish_key: string;
  storage_location: string;
  status: string;
  active_revision_id: string;
  primary_storage_node_id: string;
  publish_base_url_snapshot: string;
  package_count?: string | number;
  logical_bytes?: string | number;
  revision_count?: string | number;
  last_sync_status?: RepositoryTaskStatus;
  last_sync_at?: ProtoTimestamp;
  creator: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryUpstreamProfileSpec：可复用上游来源模板配置。 */
export type RepositoryUpstreamProfileSpec = {
  project_id: string;
  name: string;
  description: string;
  system_product: string;
  channel: string;
  url_template: string;
  /** rpm / deb；老版本服务端可能不下发，按 rpm 语义兜底。 */
  package_format?: 'rpm' | 'deb';
  supported_versions: string[];
  supported_architectures: RepositoryArchitecture[];
  default_include_packages: string[];
  default_exclude_packages: string[];
  enabled: boolean;
};

export type RepositoryUpstreamProfile = RepositoryUpstreamProfileSpec & {
  id: string;
  created_by: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
  builtin?: boolean;
};

/** RepositoryTask：仓库业务任务及进度、错误和目标结果。 */
export type RepositoryTask = {
  id: string;
  repository_id: string;
  revision_id: string;
  retry_of_task_id: string;
  root_task_id: string;
  type: RepositoryTaskType;
  status: RepositoryTaskStatus;
  attempt: number;
  max_attempts: number;
  progress_percent: number;
  current_step: string;
  error_code: string;
  error_message: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
  requested_by: string;
  worker_id: string;
  requires_mutation_lock: boolean;
  fencing_token: string;
  storage_node_id: string;
  repository_name?: string;
  storage_node_name?: string;
  preflight_id: string;
  commit_state: string;
  lease_expires_at?: ProtoTimestamp;
  last_heartbeat_at?: ProtoTimestamp;
  cancel_requested_at?: ProtoTimestamp;
  created_at?: ProtoTimestamp;
  started_at?: ProtoTimestamp;
  finished_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
  diagnosis?: RepositoryDiagnosis;
  trigger?: string;
  idempotency_key?: string;
  bandwidth_limit_bytes?: string | number;
  max_parallel_downloads?: number;
  targets?: RepositoryTaskTarget[];
  result_items?: RepositoryTaskResultItem[];
};

/** RepositoryTaskResultItem：批量任务中单个软件包的执行结果。 */
export type RepositoryTaskResultItem = {
  id: string;
  task_id: string;
  item_key: string;
  package_nevra: string;
  status: RepositoryTaskStatus;
  error_code: string;
  message: string;
  result_json: string;
  started_at?: ProtoTimestamp;
  finished_at?: ProtoTimestamp;
  created_at?: ProtoTimestamp;
};

/** RepositoryTaskStatistics：任务四态统计数量。 */
export type RepositoryTaskStatistics = {
  pending_count: string | number;
  running_count: string | number;
  failed_count: string | number;
  success_count: string | number;
};

/** RepositoryTaskTarget：多目标任务中一个节点或 Agent 的独立结果。 */
export type RepositoryTaskTarget = {
  id: string;
  task_id: string;
  target_type: string;
  target_id: string;
  storage_node_id: string;
  tms_agent_id: string | number;
  status: RepositoryTaskStatus;
  progress_percent: number;
  started_at?: ProtoTimestamp;
  finished_at?: ProtoTimestamp;
  error_code: string;
  error_message: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
  result_json: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryStorageNodeStatistics：完整筛选节点集合的容量与在线统计。 */
export type RepositoryStorageNodeStatistics = {
  total_nodes: string | number;
  online_nodes: string | number;
  total_capacity_bytes: string | number;
  used_capacity_bytes: string | number;
  critical_nodes: string | number;
};

/** RepositoryStorageNodeSpec：仓库节点控制地址、发布地址和身份配置。 */
export type RepositoryStorageNodeSpec = {
  project_id: string;
  name: string;
  description: string;
  control_base_url: string;
  publish_base_url: string;
  tls_server_name: string;
  certificate_fingerprint: string;
  enabled: boolean;
  labels: Record<string, string>;
};

export type RepositoryStorageNode = RepositoryStorageNodeSpec & {
  id: string;
  status: RepositoryStorageNodeStatus;
  filesystem_type: string;
  capacity_bytes: string | number;
  free_bytes: string | number;
  free_inodes: string | number;
  tool_versions: Record<string, string>;
  hostname?: string;
  ip_address?: string;
  architecture?: string;
  os_name?: string;
  os_version?: string;
  agent_version?: string;
  disk_used_bytes?: string | number;
  disk_usage_percent?: number;
  repository_count?: string | number;
  repository_physical_bytes?: string | number;
  last_heartbeat_at?: ProtoTimestamp;
  last_probe_at?: ProtoTimestamp;
  last_error_code: string;
  last_error_message: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
  created_by: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryNodeArtifact：可安装节点 RPM 的版本、架构及发布来源。 */
export type RepositoryNodeArtifact = {
  id: string;
  project_id: string | number;
  source_kind: string;
  source_repository_id: string;
  revision_id: string;
  package_id: string;
  name: string;
  epoch: string | number;
  version: string;
  release: string;
  architecture: RepositoryArchitecture;
  nevra: string;
  file_name: string;
  size_bytes: string | number;
  sha256: string;
  build_commit: string;
  immutable_url: string;
  status: string;
  created_at?: ProtoTimestamp;
};

/** RepositoryNodeInstallSource：项目与架构对应的 Node RPM 安装源绑定。 */
export type RepositoryNodeInstallSource = {
  id: string;
  project_id: string | number;
  repository_id: string;
  architecture: RepositoryArchitecture;
  status: string;
  created_by: string;
  updated_by: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryNodeRegistrationAllowlist：节点注册授权白名单及身份约束。 */
export type RepositoryNodeRegistrationAllowlist = {
  id: string;
  project_id: string | number;
  tms_agent_id: string;
  expected_hostname: string;
  expected_ip: string;
  expected_architecture: RepositoryArchitecture;
  status: string;
  expires_at?: ProtoTimestamp;
  created_by: string;
  updated_by: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryNodeEnrollment：节点安装注册流程与稳定节点身份。 */
export type RepositoryNodeEnrollment = {
  id: string;
  storage_node_id: string;
  project_id: string | number;
  tms_agent_id: string;
  status: number;
  install_task_id: string;
  expected_architecture: RepositoryArchitecture;
  tms_task_id: string;
  allowlist_entry_id: string;
  artifact_id: string;
  expires_at?: ProtoTimestamp;
  last_error_code: string;
  last_error_message: string;
};

/** RepositoryMetadataSigningKey：节点上报的可用元数据签名公钥信息。 */
export type RepositoryMetadataSigningKey = {
  id: string;
  storage_node_id: string;
  key_ref: string;
  fingerprint: string;
  public_key_name: string;
  public_key_url: string;
  status: string;
  key_created_at?: ProtoTimestamp;
  observed_at?: ProtoTimestamp;
};

/** RepositoryNodeRepositorySummary：节点承载仓库的内容、占用、版本和同步汇总。 */
export type RepositoryNodeRepositorySummary = {
  repository_id: string;
  name: string;
  system_product: string;
  product_version: string;
  repository_type: RepositoryType;
  architecture: RepositoryArchitecture;
  upstream_url: string;
  package_count: string | number;
  logical_bytes: string | number;
  physical_bytes: string | number;
  current_revision: string;
  publish_status: string;
  last_sync_status: RepositoryTaskStatus;
  last_sync_at?: ProtoTimestamp;
  next_sync_at?: ProtoTimestamp;
  running_task_id: string;
  last_sync_error_code: string;
  last_sync_error_message: string;
  last_sync_error_zh_message?: string;
  last_sync_error_zh_recommended_action?: string;
};

/** RepositoryPreflightRecord：节点容量与工具预检记录。 */
export type RepositoryPreflightRecord = {
  id: string;
  storage_node_id: string;
  repository_id: string;
  task_id: string;
  status: string;
  filesystem_type: string;
  capacity_bytes: string | number;
  free_bytes: string | number;
  required_free_bytes: string | number;
  free_inodes: string | number;
  required_inodes: string | number;
  estimated_package_count: string | number;
  estimated_import_bytes: string | number;
  tool_versions: Record<string, string>;
  error_code: string;
  error_message: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
  expires_at?: ProtoTimestamp;
  created_at?: ProtoTimestamp;
};

/** RepositoryTaskLog：后端保存的任务日志摘要与索引。 */
export type RepositoryTaskLog = {
  task_id: string;
  storage_node_id: string;
  sha256: string;
  compressed_bytes: string | number;
  uncompressed_bytes: string | number;
  line_count: string | number;
  summary: string;
  error_fingerprint: string;
  expires_at?: ProtoTimestamp;
  created_at?: ProtoTimestamp;
};

/** RepositoryDiagnosis：任务诊断原因、建议和证据摘要。 */
export type RepositoryDiagnosis = {
  failure_category: string;
  error_code: string;
  failed_step: string;
  likely_cause: string;
  evidence: string[];
  recommended_action: string;
  rule_id: string;
  generated_at?: ProtoTimestamp;
};

/** RepositoryDiagnosisReport：可导出的任务诊断报告。 */
export type RepositoryDiagnosisReport = {
  file_name: string;
  content_type: string;
  sha256: string;
  content: string;
};

/** RepositoryAIContext：发送给 AI 的脱敏仓库任务上下文。 */
export type RepositoryAIContext = {
  task_id: string;
  repository_id: string;
  repository_name: string;
  system_product: string;
  product_version: string;
  architecture: string;
  task_type: string;
  task_status: string;
  storage_node_id: string;
  revision_id: string;
  current_step: string;
  error_code: string;
  error_message: string;
  diagnosis?: RepositoryDiagnosis;
  log_summary: string;
  context_json: string;
  context_sha256: string;
  truncated: boolean;
};

/** RepositoryAIAnalysis：仓库任务关联的 AI 分析会话。 */
export type RepositoryAIAnalysis = {
  id: string;
  task_id: string;
  session_id: string;
  context_sha256: string;
  status: string;
  action_task_id: string;
  action_result: string;
  requested_by: string;
  created_at?: ProtoTimestamp;
  feedback_at?: ProtoTimestamp;
};

/** RepositoryPackage：当前发布软件包的版本、签名和来源信息。 */
export type RepositoryPackage = {
  id: string;
  repository_id: string;
  revision_id: string;
  name: string;
  epoch: string;
  version: string;
  release: string;
  architecture: string;
  nevra: string;
  file_name: string;
  size_bytes: string | number;
  sha256: string;
  source: string;
  signature_status: RepositoryPackageSignatureStatus;
  signer_key_id: string;
  signature_message: string;
  created_at?: ProtoTimestamp;
};

/** QuarantineItem：未进入可用源的软件包隔离记录。 */
export type QuarantineItem = {
  id: string;
  repository_id: string;
  task_id: string;
  upload_id: string;
  original_name: string;
  detected_nevra: string;
  reason_code: string;
  reason_message: string;
  reason_zh_message?: string;
  reason_zh_recommended_action?: string;
  size_bytes: string | number;
  sha256: string;
  created_at?: ProtoTimestamp;
};

/** RepositoryConfig：产品生成的客户端仓库配置及固定版本地址。 */
export type RepositoryConfig = {
  repository_id: string;
  active_revision_id: string;
  repo_id: string;
  file_name: string;
  content_type: string;
  content: string;
  baseurl: string;
  revision_url: string;
  immutable_revision: boolean;
  enabled: boolean;
  gpgcheck: boolean;
  repo_gpgcheck: boolean;
  gpgkey_urls: string[];
};

/** RepositoryGPGKey：仓库登记的 GPG 公钥与指纹。 */
export type RepositoryGPGKey = {
  id: string;
  repository_id: string;
  key_id: string;
  fingerprint: string;
  public_key_path: string;
  public_key_url: string;
  created_at?: ProtoTimestamp;
};

/** RepositoryDistributionNode：可选择的在线 TMS 分发目标。 */
export type RepositoryDistributionNode = {
  agent_id: string;
  ip: string;
  asset_status: string;
  connected: boolean;
  last_heartbeat_at?: ProtoTimestamp;
};

/** RepositoryDistributionTarget：分发任务中单个目标的执行状态。 */
export type RepositoryDistributionTarget = {
  id: string;
  target_ip: string;
  agent_id: string;
  status: string;
  attempt_count: number;
  exit_code: number;
  output: string;
  output_ref: string;
  output_truncated: boolean;
  error_code: string;
  error_message: string;
  started_at?: ProtoTimestamp;
  finished_at?: ProtoTimestamp;
};

/** RepositoryDistribution：不可变版本的分发任务与目标集合。 */
export type RepositoryDistribution = {
  id: string;
  repository_id: string;
  project_id: string;
  revision_id: string;
  repository_task_id: string;
  tms_task_id: string;
  artifact_md5: string;
  manifest_sha256: string;
  repomd_sha256: string;
  status: string;
  requested_by: string;
  timeout_seconds: number;
  error_code: string;
  error_message: string;
  targets: RepositoryDistributionTarget[];
  created_at?: ProtoTimestamp;
  started_at?: ProtoTimestamp;
  finished_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryPackageInstallPreviewTarget：单个目标独立计算的软件安装事务预览。 */
export type RepositoryPackageInstallPreviewTarget = {
  agent_id: string;
  ip: string;
  status: RepositoryTaskStatus;
  exit_code: number;
  error_code: string;
  error_message: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
  raw_output: string;
  output_truncated: boolean;
  selected_packages?: string[];
  dependency_packages?: string[];
  upgrade_packages?: string[];
  replacement_packages?: string[];
  download_bytes?: string | number;
  disk_change_bytes?: string | number;
  started_at?: ProtoTimestamp;
  finished_at?: ProtoTimestamp;
};

/** RepositoryPackageInstallPreview：绑定不可变版本与摘要的软件安装预览。 */
export type RepositoryPackageInstallPreview = {
  preview_id: string;
  preview_digest: string;
  repository_id: string;
  revision_id: string;
  repo_id: string;
  package_names: string[];
  targets: RepositoryPackageInstallPreviewTarget[];
  status: string;
  expires_at?: ProtoTimestamp;
  created_by: string;
};

/** RepositoryPackageDeletionPreview：固定版本下的软件包删除依赖影响预览。 */
export type RepositoryPackageDeletionPreview = {
  preview_id: string;
  preview_digest: string;
  repository_id: string;
  revision_id: string;
  repository_set: Array<{ repository_id: string; revision_id: string; repo_id: string; baseurl: string }>;
  nevras: string[];
  dependency_impact: Array<{
    package_nevra: string;
    requires: string;
    impact_type?: 'DIRECT' | 'TRANSITIVE';
    depth?: number;
    reason?: string;
  }>;
  command: string[];
  raw_output: string;
  status: string;
  expires_at?: ProtoTimestamp;
  created_by: string;
};

/** RepositoryPackageInstall：软件包安装业务操作及其统一任务。 */
export type RepositoryPackageInstall = {
  id: string;
  project_id: string | number;
  repository_id: string;
  revision_id: string;
  preview_id: string;
  repository_task_id: string;
  tms_task_id: string;
  status: string;
  timeout_seconds: number;
  requested_by: string;
  created_at?: ProtoTimestamp;
  updated_at?: ProtoTimestamp;
};

/** RepositoryExport：仓库导出的文件名、内容与类型。 */
export type RepositoryExport = {
  file_name: string;
  content_type: string;
  sha256: string;
  content: string;
};
