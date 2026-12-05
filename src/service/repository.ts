import { fetchApi } from '@/utils/http';

const PREFIX = '/trpc.ocmanager.repository.RepositoryService';

/** call：封装本页面复用的数据转换或交互步骤。 */
function call(method: string, params: Record<string, unknown> = {}) {
  return fetchApi({
    url: `${PREFIX}/${method}`,
    method: 'post',
    params,
  });
}

/** callLong：封装本页面复用的数据转换或交互步骤。 */
function callLong(method: string, params: Record<string, unknown> = {}) {
  return fetchApi({
    url: `${PREFIX}/${method}`,
    method: 'post',
    params,
    timeout: 31 * 60 * 1000,
  });
}

/** download：封装本页面复用的数据转换或交互步骤。 */
function download(method: string, params: Record<string, unknown>) {
  return fetchApi({
    url: `${PREFIX}/${method}`,
    method: 'post',
    params,
    other: { showLoading: false, isBlob: true },
    timeout: 10 * 60 * 1000,
  });
}

export default {
  /** createRepository：创建仓库，调用真实 Repository 服务接口。 */
  createRepository: (params) => call('CreateRepository', params),
  /** updateRepository：更新仓库，调用真实 Repository 服务接口。 */
  updateRepository: (params) => call('UpdateRepository', params),
  /** describeRepository：查询详情：仓库，调用真实 Repository 服务接口。 */
  describeRepository: (params) => call('DescribeRepository', params),
  /** listRepositories：分页查询：Repositories，调用真实 Repository 服务接口。 */
  listRepositories: (params) => call('ListRepositories', params),
  /** deleteRepository：删除仓库，调用真实 Repository 服务接口。 */
  deleteRepository: (params) => call('DeleteRepository', params),
  /** batchApplyRepositories：批量应用Repositories，调用真实 Repository 服务接口。 */
  batchApplyRepositories: (params) => call('BatchApplyRepositories', params),
  /** createRepositoryUpstreamProfile：创建上游来源，调用真实 Repository 服务接口。 */
  createRepositoryUpstreamProfile: (params) => call('CreateRepositoryUpstreamProfile', params),
  /** updateRepositoryUpstreamProfile：更新上游来源，调用真实 Repository 服务接口。 */
  updateRepositoryUpstreamProfile: (params) => call('UpdateRepositoryUpstreamProfile', params),
  /** describeRepositoryUpstreamProfile：查询详情：上游来源，调用真实 Repository 服务接口。 */
  describeRepositoryUpstreamProfile: (params) => call('DescribeRepositoryUpstreamProfile', params),
  /** listRepositoryUpstreamProfiles：分页查询：上游来源，调用真实 Repository 服务接口。 */
  listRepositoryUpstreamProfiles: (params) => call('ListRepositoryUpstreamProfiles', params),
  /** deleteRepositoryUpstreamProfile：删除上游来源，调用真实 Repository 服务接口。 */
  deleteRepositoryUpstreamProfile: (params) => call('DeleteRepositoryUpstreamProfile', params),
  /** createRepositoryStorageNode：创建存储节点，调用真实 Repository 服务接口。 */
  createRepositoryStorageNode: (params) => call('CreateRepositoryStorageNode', params),
  /** updateRepositoryStorageNode：更新存储节点，调用真实 Repository 服务接口。 */
  updateRepositoryStorageNode: (params) => call('UpdateRepositoryStorageNode', params),
  /** describeRepositoryStorageNode：查询详情：存储节点，调用真实 Repository 服务接口。 */
  describeRepositoryStorageNode: (params) => call('DescribeRepositoryStorageNode', params),
  /** listRepositoryStorageNodes：分页查询：存储节点，调用真实 Repository 服务接口。 */
  listRepositoryStorageNodes: (params) => call('ListRepositoryStorageNodes', params),
  /** deleteRepositoryStorageNode：删除存储节点，调用真实 Repository 服务接口。 */
  deleteRepositoryStorageNode: (params) => call('DeleteRepositoryStorageNode', params),
  /** probeRepositoryStorageNode：探测存储节点，调用真实 Repository 服务接口。 */
  probeRepositoryStorageNode: (params) => call('ProbeRepositoryStorageNode', params),
  /** createRepositoryNodeEnrollment：创建节点注册流程，调用真实 Repository 服务接口。 */
  createRepositoryNodeEnrollment: (params) => callLong('CreateRepositoryNodeEnrollment', params),
  /** registerRepositoryNodeArtifact：登记节点 RPM 产物，调用真实 Repository 服务接口。 */
  registerRepositoryNodeArtifact: (params) => call('RegisterRepositoryNodeArtifact', params),
  /** listRepositoryNodeArtifacts：分页查询：节点 RPM 产物，调用真实 Repository 服务接口。 */
  listRepositoryNodeArtifacts: (params) => call('ListRepositoryNodeArtifacts', params),
  /** configureRepositoryNodeInstallSource：配置节点安装源，调用真实 Repository 服务接口。 */
  configureRepositoryNodeInstallSource: (params) => call('ConfigureRepositoryNodeInstallSource', params),
  /** listRepositoryNodeInstallSources：分页查询：节点安装源，调用真实 Repository 服务接口。 */
  listRepositoryNodeInstallSources: (params) => call('ListRepositoryNodeInstallSources', params),
  /** upsertRepositoryNodeRegistrationAllowlist：保存节点注册白名单，调用真实 Repository 服务接口。 */
  upsertRepositoryNodeRegistrationAllowlist: (params) => call('UpsertRepositoryNodeRegistrationAllowlist', params),
  /** listRepositoryNodeRegistrationAllowlists：分页查询：节点注册白名单，调用真实 Repository 服务接口。 */
  listRepositoryNodeRegistrationAllowlists: (params) => call('ListRepositoryNodeRegistrationAllowlists', params),
  /** listRepositoryPreflightRecords：分页查询：预检记录，调用真实 Repository 服务接口。 */
  listRepositoryPreflightRecords: (params) => call('ListRepositoryPreflightRecords', params),
  /** syncRepository：同步仓库，调用真实 Repository 服务接口。 */
  syncRepository: (params) => call('SyncRepository', params),
  /** upsertRepositorySyncSchedule：保存同步计划，调用真实 Repository 服务接口。 */
  upsertRepositorySyncSchedule: (params) => call('UpsertRepositorySyncSchedule', params),
  /** describeRepositorySyncSchedule：查询详情：同步计划，调用真实 Repository 服务接口。 */
  describeRepositorySyncSchedule: (params) => call('DescribeRepositorySyncSchedule', params),
  /** pauseRepositorySyncSchedule：暂停同步计划，调用真实 Repository 服务接口。 */
  pauseRepositorySyncSchedule: (params) => call('PauseRepositorySyncSchedule', params),
  /** resumeRepositorySyncSchedule：恢复同步计划，调用真实 Repository 服务接口。 */
  resumeRepositorySyncSchedule: (params) => call('ResumeRepositorySyncSchedule', params),
  /** generateRepositoryConfig：生成客户端配置，调用真实 Repository 服务接口。 */
  generateRepositoryConfig: (params) => call('GenerateRepositoryConfig', params),
  /** registerRepositoryGPGKey：登记GPG 公钥，调用真实 Repository 服务接口。 */
  registerRepositoryGPGKey: (params) => call('RegisterRepositoryGPGKey', params),
  /** listRepositoryGPGKeys：分页查询：GPG 公钥，调用真实 Repository 服务接口。 */
  listRepositoryGPGKeys: (params) => call('ListRepositoryGPGKeys', params),
  /** deleteRepositoryGPGKey：删除GPG 公钥，调用真实 Repository 服务接口。 */
  deleteRepositoryGPGKey: (params) => call('DeleteRepositoryGPGKey', params),
  /** describeRepositoryTask：查询详情：任务，调用真实 Repository 服务接口。 */
  describeRepositoryTask: (params) => call('DescribeRepositoryTask', params),
  /** describeRepositoryTaskLog：查询详情：任务日志，调用真实 Repository 服务接口。 */
  describeRepositoryTaskLog: (params) => call('DescribeRepositoryTaskLog', params),
  /** downloadRepositoryTaskLog：下载任务日志，调用真实 Repository 服务接口。 */
  downloadRepositoryTaskLog: (params) => download('DownloadRepositoryTaskLog', params),
  /** buildRepositoryAIContext：构建AI 上下文，调用真实 Repository 服务接口。 */
  buildRepositoryAIContext: (params) => call('BuildRepositoryAIContext', params),
  /** createRepositoryAIAnalysis：创建AI 分析，调用真实 Repository 服务接口。 */
  createRepositoryAIAnalysis: (params) => call('CreateRepositoryAIAnalysis', params),
  /** describeRepositoryAIAnalysis：查询详情：AI 分析，调用真实 Repository 服务接口。 */
  describeRepositoryAIAnalysis: (params) => call('DescribeRepositoryAIAnalysis', params),
  /** appendRepositoryAIFeedback：追加AI 反馈，调用真实 Repository 服务接口。 */
  appendRepositoryAIFeedback: (params) => call('AppendRepositoryAIFeedback', params),
  /** listRepositoryTasks：分页查询：任务，调用真实 Repository 服务接口。 */
  listRepositoryTasks: (params) => call('ListRepositoryTasks', params),
  /** cancelRepositoryTask：取消任务，调用真实 Repository 服务接口。 */
  cancelRepositoryTask: (params) => call('CancelRepositoryTask', params),
  /** retryRepositoryTask：显式创建仓库重试任务并跟踪其执行反馈。 */
  retryRepositoryTask: (params) => call('RetryRepositoryTask', params),
  /** exportRepositoryTaskDiagnosis：导出任务诊断，调用真实 Repository 服务接口。 */
  exportRepositoryTaskDiagnosis: (params) => call('ExportRepositoryTaskDiagnosis', params),
  /** beginRepositoryUpload：开始上传会话，调用真实 Repository 服务接口。 */
  beginRepositoryUpload: (params) => call('BeginRepositoryUpload', params),
  /** appendRepositoryUploadChunk：追加上传分片，调用真实 Repository 服务接口。 */
  appendRepositoryUploadChunk: (params) => call('AppendRepositoryUploadChunk', params),
  /** putRepositoryUploadChunk：保存上传分片，调用真实 Repository 服务接口。 */
  putRepositoryUploadChunk: (params) => call('PutRepositoryUploadChunk', params),
  /** describeRepositoryUploadChunks：查询详情：上传分片列表，调用真实 Repository 服务接口。 */
  describeRepositoryUploadChunks: (params) => call('DescribeRepositoryUploadChunks', params),
  /** pauseRepositoryUpload：暂停上传会话，调用真实 Repository 服务接口。 */
  pauseRepositoryUpload: (params) => call('PauseRepositoryUpload', params),
  /** resumeRepositoryUpload：恢复上传会话，调用真实 Repository 服务接口。 */
  resumeRepositoryUpload: (params) => call('ResumeRepositoryUpload', params),
  /** completeRepositoryUpload：完成上传会话，调用真实 Repository 服务接口。 */
  completeRepositoryUpload: (params) => call('CompleteRepositoryUpload', params),
  /** abortRepositoryUpload：取消上传会话，调用真实 Repository 服务接口。 */
  abortRepositoryUpload: (params) => call('AbortRepositoryUpload', params),
  /** describeRepositoryUpload：查询详情：上传会话，调用真实 Repository 服务接口。 */
  describeRepositoryUpload: (params) => call('DescribeRepositoryUpload', params),
  /** listRepositoryPackages：分页查询：软件包，调用真实 Repository 服务接口。 */
  listRepositoryPackages: (params) => call('ListRepositoryPackages', params),
  /** listRepositoryQuarantine：分页查询：隔离区，调用真实 Repository 服务接口。 */
  listRepositoryQuarantine: (params) => call('ListRepositoryQuarantine', params),
  /** deleteRepositoryPackage：删除软件包，调用真实 Repository 服务接口。 */
  deleteRepositoryPackage: (params) => call('DeleteRepositoryPackage', params),
  /** previewRepositoryPackageDeletion：预览软件包删除，调用真实 Repository 服务接口。 */
  previewRepositoryPackageDeletion: (params) => callLong('PreviewRepositoryPackageDeletion', params),
  /** confirmRepositoryPackageDeletion：确认软件包删除，调用真实 Repository 服务接口。 */
  confirmRepositoryPackageDeletion: (params) => call('ConfirmRepositoryPackageDeletion', params),
  /** listRepositoryDistributionNodes：分页查询：分发节点，调用真实 Repository 服务接口。 */
  listRepositoryDistributionNodes: (params = {}) => call('ListRepositoryDistributionNodes', params),
  /** createRepositoryDistribution：创建版本分发，调用真实 Repository 服务接口。 */
  createRepositoryDistribution: (params) => call('CreateRepositoryDistribution', params),
  /** describeRepositoryDistribution：查询详情：版本分发，调用真实 Repository 服务接口。 */
  describeRepositoryDistribution: (params) => call('DescribeRepositoryDistribution', params),
  /** listRepositoryDistributions：分页查询：版本分发列表，调用真实 Repository 服务接口。 */
  listRepositoryDistributions: (params) => call('ListRepositoryDistributions', params),
  /** previewRepositoryPackageInstall：预览软件包安装，调用真实 Repository 服务接口。 */
  previewRepositoryPackageInstall: (params) => callLong('PreviewRepositoryPackageInstall', params),
  /** confirmRepositoryPackageInstall：确认软件包安装，调用真实 Repository 服务接口。 */
  confirmRepositoryPackageInstall: (params) => call('ConfirmRepositoryPackageInstall', params),
  /** describeRepositoryPackageInstall：查询详情：软件包安装，调用真实 Repository 服务接口。 */
  describeRepositoryPackageInstall: (params) => call('DescribeRepositoryPackageInstall', params),
  /** exportRepositoryInventory：导出仓库清单，调用真实 Repository 服务接口。 */
  exportRepositoryInventory: (params) => call('ExportRepositoryInventory', params),
  /** previewRepositoryInventoryImport：预览仓库清单导入，调用真实 Repository 服务接口。 */
  previewRepositoryInventoryImport: (params) => call('PreviewRepositoryInventoryImport', params),
  /** confirmRepositoryInventoryImport：确认仓库清单导入，调用真实 Repository 服务接口。 */
  confirmRepositoryInventoryImport: (params) => call('ConfirmRepositoryInventoryImport', params),
  /** exportRepositoryValidationReport：导出校验报告，调用真实 Repository 服务接口。 */
  exportRepositoryValidationReport: (params) => call('ExportRepositoryValidationReport', params),
  /** exportRepositoryDistributionResult：导出分发结果，调用真实 Repository 服务接口。 */
  exportRepositoryDistributionResult: (params) => call('ExportRepositoryDistributionResult', params),
};
