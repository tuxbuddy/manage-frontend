/**
 * API barrel 出口兼容基线（issue #1）。
 *
 * src/manage/api.ts 拆分为 src/manage/api/* 领域模块后，页面的
 * `import ... from '@/manage/api'` 必须拿到与拆分前完全一致的出口名单：
 *   - 运行时出口（会话再导出 / downloadFile / 20 个领域 API 对象）在本测试锁定；
 *   - 类型出口在下方 ApiTypeSurface 里逐一引用，任何缺失/改名都会让
 *     vue-tsc（npm run typecheck / typecheck:manage）直接编译报错。
 *
 * 基线来源：拆分前 src/manage/api.ts（1592 行，最后版本 55b15b2）的完整导出面。
 * 有意新增/删除出口时必须同步更新这里，并在 commit message 里说明影响面。
 */
import { describe, expect, it } from 'vitest';
import * as api from '@/manage/api';

// 拆分前的运行时出口名单（排序后逐字对照）。
const RUNTIME_SURFACE_BASELINE = [
  'AUTH_FETCH_CREDENTIALS',
  'AUTH_MODE',
  'aiApi',
  'aiLegacyApi',
  'alertApi',
  'artifactApi',
  'auditApi',
  'authFetchOptions',
  'bpfApi',
  'buildAuthHeaders',
  'commandApi',
  // issue #11：诊断任务客户端（manage-service#9）
  'diagnosisApi',
  'downloadFile',
  'favoriteApi',
  'instanceApi',
  'instanceStatsApi',
  'manageApi',
  'manageSession',
  'metricApi',
  'metricMetaApi',
  'opsApi',
  // 作业、补丁、处置和证据共用与现有客户端相同的会话。
  'jobApi',
  'patchApi',
  'remediationApi',
  'evidenceApi',
  'orgApi',
  // TuxBuddy#35 一期：安全基线发现面
  'baselineApi',
  'relayApi',
  'repositoryAIApi',
  'repositoryApi',
  'repositoryContentApi',
  'repositoryExtraApi',
  'repositoryProfileApi',
  // issue #3 cookie 会话收尾：会话恢复入口随 auth.ts 新增对外出口。
  'restoreSession',
  // TuxBuddy#32 分期 1：CVE 漏洞发现面
  'securityApi',
  'storageNodeApi',
  // issue #21：统一任务查询客户端（GET /api/v1/tasks）
  'taskApi',
  'terminalApi',
  'userPermissionApi',
  // manage-frontend#29：处理效果验证客户端（verification-tasks）
  'VERIFY_TERMINAL_STATUSES',
  'verifyApi',
].sort();

describe('manage api barrel 出口兼容基线', () => {
  it('运行时出口与拆分前的 api.ts 完全一致（不多不少）', () => {
    expect(Object.keys(api).sort()).toEqual(RUNTIME_SURFACE_BASELINE);
  });

  it('会话能力仍从 api 出口（历史调用方 import 自这里）', async () => {
    // 与 src/manage/auth.ts 的实现同一引用，而不是复制出来的第二份。
    const auth = await import('@/manage/auth');
    expect(api.manageSession).toBe(auth.manageSession);
    expect(api.AUTH_MODE).toBe(auth.AUTH_MODE);
    expect(api.authFetchOptions).toBe(auth.authFetchOptions);
    expect(api.buildAuthHeaders).toBe(auth.buildAuthHeaders);
    expect(api.AUTH_FETCH_CREDENTIALS).toBe(auth.AUTH_FETCH_CREDENTIALS);
  });
});

/**
 * 类型出口基线：只存在于编译期（vitest 运行时会擦掉），
 * 供 vue-tsc 校验 barrel 的类型出口完整。
 */
export type ApiTypeSurface = {
  ManageUser: api.ManageUser;
  Project: api.Project;
  ProjectMember: api.ProjectMember;
  Agent: api.Agent;
  PageData: api.PageData<unknown>;
  VulnFinding: api.VulnFinding;
  VulnScanRun: api.VulnScanRun;
  VulnSummary: api.VulnSummary;
  VulnFixPlanItem: api.VulnFixPlanItem;
  VulnFixPlan: api.VulnFixPlan;
  Repository: api.Repository;
  UpstreamSource: api.UpstreamSource;
  RepositoryPackage: api.RepositoryPackage;
  RepositoryTask: api.RepositoryTask;
  RepositoryRevision: api.RepositoryRevision;
  NodeConfigFile: api.NodeConfigFile;
  NodeConfig: api.NodeConfig;
  RepositoryDistribution: api.RepositoryDistribution;
  CommandParam: api.CommandParam;
  Command: api.Command;
  CommandAction: api.CommandAction;
  CommandPayload: api.CommandPayload;
  Cluster: api.Cluster;
  ProjectOverview: api.ProjectOverview;
  InventoryPackage: api.InventoryPackage;
  InventoryPlugin: api.InventoryPlugin;
  ProjectPlugin: api.ProjectPlugin;
  InventoryPatch: api.InventoryPatch;
  InventoryView: api.InventoryView;
  InventoryUser: api.InventoryUser;
  InventoryNIC: api.InventoryNIC;
  InventoryDisk: api.InventoryDisk;
  InventoryPCIDevice: api.InventoryPCIDevice;
  PluginDatum: api.PluginDatum;
  PluginGroup: api.PluginGroup;
  OpsTarget: api.OpsTarget;
  OpsTask: api.OpsTask;
  CleanupPayload: api.CleanupPayload;
  CleanupResult: api.CleanupResult;
  Artifact: api.Artifact;
  ArtifactUpload: api.ArtifactUpload;
  MetricSample: api.MetricSample;
  AuditLog: api.AuditLog;
  MenuItem: api.MenuItem;
  RepositoryTaskLog: api.RepositoryTaskLog;
  LegacyAISession: api.LegacyAISession;
  LegacyAIAttachment: api.LegacyAIAttachment;
  LegacyAIMessage: api.LegacyAIMessage;
  StorageNode: api.StorageNode;
  StorageNodeAccess: api.StorageNodeAccess;
  StorageNodeOverview: api.StorageNodeOverview;
  BusinessNode: api.BusinessNode;
  DepartmentNode: api.DepartmentNode;
  MetricMeta: api.MetricMeta;
  MetricSeriesPoint: api.MetricSeriesPoint;
  MetricTagMeta: api.MetricTagMeta;
  KernelStat: api.KernelStat;
  BusinessCount: api.BusinessCount;
  RepositoryUpload: api.RepositoryUpload;
  RepositoryAIAnalysis: api.RepositoryAIAnalysis;
  NodeArtifact: api.NodeArtifact;
  UpstreamProfile: api.UpstreamProfile;
  UserPermission: api.UserPermission;
  AISession: api.AISession;
  AIMessage: api.AIMessage;
  // issue #5/#6：BPF 遥测（manage-service#8 查询面）
  BPFHistogramBucketPoint: api.BPFHistogramBucketPoint;
  BPFHistogramDistribution: api.BPFHistogramDistribution;
  BPFKernelEvent: api.BPFKernelEvent;
  BPFHistogramSample: api.BPFHistogramSample;
  // issue #11：诊断任务（manage-service#9）
  DiagnosisTemplate: api.DiagnosisTemplate;
  DiagnosisTask: api.DiagnosisTask;
  DiagnosisArtifact: api.DiagnosisArtifact;
  DiagnosisCreateInput: api.DiagnosisCreateInput;
  // r31：中继节点配置面
  RelayNode: api.RelayNode;
  RelayNodeInput: api.RelayNodeInput;
  RelayLink: api.RelayLink;
  RelayExpose: api.RelayExpose;
  RelayIngress: api.RelayIngress;
  RelayLimits: api.RelayLimits;
  RelayTLS: api.RelayTLS;
  RelayPluginState: api.RelayPluginState;
  RelayApplyResult: api.RelayApplyResult;
  // issue #21：统一任务查询（Task Domain）
  UnifiedTaskItem: api.UnifiedTaskItem;
  TaskListParams: api.TaskListParams;
};
