/**
 * manage-service API 客户端出口（issue #1 拆分后的 barrel）。
 *
 * 原 src/manage/api.ts（1592 行）已按领域拆到本目录：
 *   client.ts     HTTP 底层（axios 实例/拦截器/downloadFile）
 *   types.ts      跨领域公共契约（PageData）
 *   account.ts    账号 / 项目 / 成员 / 节点准入 / 收藏
 *   instances.ts  主机 / 集群 / 清单 / 插件数据 / 实例统计
 *   commands.ts   命令助手
 *   ops.ts        运维任务（含归档清理契约）
 *   repository.ts 软件仓库（仓库/上游源/任务/包/物料/AI 分析/上游模板）
 *   artifacts.ts  物料
 *   metrics.ts    指标原始样本
 *   aggregates.ts 指标聚合 / 元数据
 *   bpf.ts        BPF 遥测（直方图 / 内核事件，issue #5/#6）
 *   diagnosis.ts  诊断任务（issue #11；manage-service#9 + ai-service 案例导出）
 *   audit.ts      审计 / 菜单权限 / 用户权限覆盖
 *   ai.ts         AI（manage-service 内置 + ai-service v2）
 *   storage.ts    存储节点 / 分发
 *   org.ts        组织 / 业务层级
 *
 * 对外约束：
 *   - 页面一律 `import { xxxApi } from '@/manage/api'`（本 barrel），
 *     不要深入到领域文件，保证后续「按 IDL 生成客户端」可以整体替换实现
 *     （见 scripts/gen-api-client.mjs 的迁移路径说明）；
 *   - 出口名单与拆分前的 api.ts 完全一致，由 src/manage/api/api.surface.test.ts
 *     基线锁定，新增导出必须同步更新该测试。
 */

// 会话能力对外统一从 api 出口（历史调用方 import 自这里），实现收敛到 auth.ts。
export {
  manageSession,
  AUTH_MODE,
  authFetchOptions,
  buildAuthHeaders,
  AUTH_FETCH_CREDENTIALS,
  restoreSession,
} from '../auth';
export type { ManageUser } from '../auth';

// 公共底层
export { downloadFile } from './client';
export type { PageData } from './types';

// 账号 / 项目
export { manageApi, favoriteApi } from './account';
export type { Project, ProjectMember } from './account';

// 主机 / 集群 / 清单 / 实例统计
export { instanceApi, instanceStatsApi } from './instances';
export type {
  Agent,
  AgentRuntimeStatus,
  Cluster,
  ProjectOverview,
  InventoryPackage,
  InventoryPlugin,
  ProjectPlugin,
  InventoryPatch,
  InventoryView,
  InventoryUser,
  InventoryNIC,
  InventoryDisk,
  InventoryPCIDevice,
  PluginDatum,
  PluginGroup,
  KernelStat,
  BusinessCount,
} from './instances';

// 命令助手
export { commandApi } from './commands';
export type { CommandParam, Command, CommandAction, CommandPayload } from './commands';

// 运维任务
export { opsApi } from './ops';
export type { OpsTarget, OpsTask, CleanupPayload, CleanupResult } from './ops';

// 软件仓库
export {
  repositoryApi,
  repositoryExtraApi,
  repositoryAIApi,
  repositoryContentApi,
  repositoryProfileApi,
} from './repository';
export type {
  Repository,
  UpstreamSource,
  RepositoryPackage,
  RepositoryTask,
  RepositoryRevision,
  NodeConfigFile,
  NodeConfig,
  RepositoryDistribution,
  RepositoryTaskLog,
  RepositoryUpload,
  RepositoryAIAnalysis,
  NodeArtifact,
  UpstreamProfile,
} from './repository';
// repository 域的 IDL 生成契约整体出口（types + 端点绑定 + Body/Query 别名，type-only），
// 以及手写信封对生成契约的编译期锚点；与手写出口的边界见 repository.ts 头部说明。
export type { RepositoryIDLContract, RepositoryContractAnchors } from './repository';

// 物料 / 指标
export { artifactApi } from './artifacts';
export type { Artifact, ArtifactUpload } from './artifacts';
export { metricApi } from './metrics';
export type { MetricSample } from './metrics';
export { metricMetaApi } from './aggregates';
export type { MetricMeta, MetricSeriesPoint, MetricTagMeta } from './aggregates';

// BPF 遥测（直方图 / 内核事件，issue #5/#6；manage-service#8 查询面）
export { bpfApi } from './bpf';
export type {
  BPFHistogramBucketPoint,
  BPFHistogramDistribution,
  BPFKernelEvent,
  BPFHistogramSample,
} from './bpf';

// 诊断任务（issue #11；manage-service#9 诊断任务面 + ai-service 案例导出）
// manage-service#48：高危审批一次性凭证（grantApproval → approval_token）。
export { diagnosisApi } from './diagnosis';
export type {
  DiagnosisTemplate,
  DiagnosisTask,
  DiagnosisArtifact,
  DiagnosisCreateInput,
  DiagnosisApprovalGrantInput,
  DiagnosisApprovalGrant,
} from './diagnosis';

// 处理效果验证（verification-tasks，manage-frontend#29：告警→诊断→基线→前后对比）
export { verifyApi, VERIFY_TERMINAL_STATUSES } from './verify';
export type {
  VerifySelector,
  VerifyThreshold,
  VerifyWindow,
  VerifySummary,
  VerifySampleComparison,
  VerifySampleDifference,
  VerifyMetricEvidence,
  VerifyEvidence,
  VerificationTask,
  CreateVerificationInput,
} from './verify';

// 审计 / 权限
export { auditApi, userPermissionApi } from './audit';

// 安全（CVE 漏洞发现面，TuxBuddy#32 分期 1）
export { securityApi } from './security';
export type { VulnFinding, VulnScanRun, VulnSummary, VulnFixPlanItem, VulnFixPlan } from './security';

// 安全基线（主机安全防护一期，TuxBuddy#35 / manage-service#116）
export { baselineApi } from './baseline';
export type { BaselineFinding, BaselineScanRun, BaselineSummary } from './baseline';

// 作业中心（Job Center）：脚本 / Playbook / 执行 / 审批 / 危险规则
export { jobApi } from './jobs';
export type { JobScript, JobScriptView, JobPlaybook, JobExecution, JobExecutionView, JobExecutionTarget, JobDangerRule, JobCredential, JobExecutionInput } from './jobs';

// 补丁管理（Patch Center）：目录 / 基线 / 评估 / 治理计划
export { patchApi, remediationApi, evidenceApi } from './patch';
export type { PatchCatalogEntry, PatchBaseline, PatchAssessmentRun, PatchAssessment, PatchPlan, PatchPlanTarget, PatchCredential } from './patch';

// 告警中心（规则 / 告警实例 / 通知渠道 / 规则模板）
export { alertApi } from './alerts';
export type {
  AlertSource,
  AlertSeverity,
  RuleCoverage,
  AlertRule,
  AlertRuleInput,
  AlertInstance,
  AlertRulePreset,
  AlertChannelType,
  AlertChannelConfig,
  AlertChannel,
  AlertChannelInput,
} from './alerts';

// 远程终端（会话式 shell）
export { terminalApi } from './terminal';
export type { TerminalSession, TerminalOutputChunk, TerminalOutputData } from './terminal';

// 统一任务查询（Task Domain：command/ops/repository/diagnosis/verification 跨域）
export { taskApi } from './task';
export type { UnifiedTaskItem, TaskListParams } from './task';

export type { AuditLog, MenuItem, UserPermission } from './audit';

// AI（legacy + ai-service）
export { aiLegacyApi, aiApi } from './ai';
export type {
  LegacyAISession,
  LegacyAIAttachment,
  LegacyAIMessage,
  AISession,
  AIMessage,
} from './ai';

// 中继节点（r31）
export { relayApi } from './relay';
export type {
  RelayNode,
  RelayNodeInput,
  RelayLink,
  RelayExpose,
  RelayIngress,
  RelayLimits,
  RelayTLS,
  RelayPluginState,
  RelayApplyResult,
  RelayCertificateStatus,
  RelayCertificateIssueResult,
  RelayACLRule,
  RelayACLRuleInput,
  RelayOpenAuditEvent,
  RelayOpenAuditQuery,
  RelayIngressConfig,
  RelayIngressInput,
  RelayIngressTLS,
} from './relay';

// 存储节点 / 组织
export { storageNodeApi } from './storage';
export type { StorageNode, StorageNodeAccess, StorageNodeOverview } from './storage';
export { orgApi } from './org';
export type { BusinessNode, DepartmentNode } from './org';
