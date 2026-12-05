import {
  RepositoryArchitecture,
  RepositoryGPGPolicy,
  RepositoryTaskStatus,
  RepositoryTaskType,
  RepositoryType,
  SoftwareRepository,
  ProtoTimestamp,
  RepositoryExport,
  RepositoryStorageNodeStatus,
} from './types';

export const repositoryTypeOptions = [
  { label: '基线仓', value: RepositoryType.Baseline },
  { label: '更新仓', value: RepositoryType.Update },
  { label: '私有仓', value: RepositoryType.Private },
];

export const architectureOptions = [
  { label: 'x86_64', value: RepositoryArchitecture.X86_64 },
  { label: 'aarch64', value: RepositoryArchitecture.AArch64 },
  { label: 'noarch', value: RepositoryArchitecture.Noarch },
];

export const gpgPolicyOptions = [
  { label: '关闭校验', value: RepositoryGPGPolicy.Disabled },
  { label: '审计 RPM 签名（不拦截）', value: RepositoryGPGPolicy.Audit },
  { label: '强制校验 RPM 签名', value: RepositoryGPGPolicy.Enforce },
];

const typeLabels = Object.fromEntries(repositoryTypeOptions.map((item) => [item.value, item.label]));
const architectureLabels = Object.fromEntries(architectureOptions.map((item) => [item.value, item.label]));
const gpgLabels = {
  ...Object.fromEntries(gpgPolicyOptions.map((item) => [item.value, item.label])),
  [RepositoryGPGPolicy.VerifyPackage]: '强制校验 RPM 签名（兼容策略）',
};

const taskTypeLabels: Record<number, string> = {
  [RepositoryTaskType.Sync]: '远程同步',
  [RepositoryTaskType.Upload]: '内容上传',
  [RepositoryTaskType.DeletePackage]: '删除软件包',
  [RepositoryTaskType.RebuildMetadata]: '重建元数据',
  [RepositoryTaskType.DeleteRepository]: '删除仓库',
  [RepositoryTaskType.Publish]: '发布仓库',
  [RepositoryTaskType.Validate]: '校验仓库',
  [RepositoryTaskType.Distribute]: '分发仓库',
  [RepositoryTaskType.MigrateRepository]: '迁移仓库',
  [RepositoryTaskType.NodeInstall]: '安装仓库节点',
  [RepositoryTaskType.PackageInstall]: '安装软件包',
  [RepositoryTaskType.InventoryImport]: '导入仓库清单',
};

const storageNodeStatusLabels: Record<number, string> = {
  [RepositoryStorageNodeStatus.Unknown]: '未知',
  [RepositoryStorageNodeStatus.Online]: '在线',
  [RepositoryStorageNodeStatus.Offline]: '离线',
  [RepositoryStorageNodeStatus.Disabled]: '已停用',
};

const taskStatusLabels: Record<number, string> = {
  [RepositoryTaskStatus.Pending]: '等待执行',
  [RepositoryTaskStatus.Running]: '执行中',
  [RepositoryTaskStatus.CancelRequested]: '正在取消',
  [RepositoryTaskStatus.Canceled]: '已取消',
  [RepositoryTaskStatus.Success]: '成功',
  [RepositoryTaskStatus.Failed]: '失败',
  [RepositoryTaskStatus.PartialSuccess]: '部分成功',
};

/** repositoryTypeLabel：封装本页面复用的数据转换或交互步骤。 */
export function repositoryTypeLabel(value: number) {
  return typeLabels[value] || '未知类型';
}

/** architectureLabel：封装本页面复用的数据转换或交互步骤。 */
export function architectureLabel(value: number) {
  return architectureLabels[value] || '未知架构';
}

/** gpgPolicyLabel：封装本页面复用的数据转换或交互步骤。 */
export function gpgPolicyLabel(value: number) {
  return gpgLabels[value] || '未知策略';
}

/** taskTypeLabel：封装本页面复用的数据转换或交互步骤。 */
export function taskTypeLabel(value: number) {
  return taskTypeLabels[value] || '未知任务';
}

/** taskStatusLabel：封装本页面复用的数据转换或交互步骤。 */
export function taskStatusLabel(value: number) {
  return taskStatusLabels[value] || '未知状态';
}

/** taskStatusTheme：封装本页面复用的数据转换或交互步骤。 */
export function taskStatusTheme(value: number) {
  if (value === RepositoryTaskStatus.Success) return 'success';
  if (value === RepositoryTaskStatus.PartialSuccess) return 'warning';
  if (value === RepositoryTaskStatus.Failed) return 'danger';
  if (value === RepositoryTaskStatus.Running || value === RepositoryTaskStatus.CancelRequested) return 'primary';
  return 'default';
}

/** repositoryStatusTheme：封装本页面复用的数据转换或交互步骤。 */
export function repositoryStatusTheme(value: string) {
  if (value === 'READY') return 'success';
  if (value === 'DRAFT_READY') return 'warning';
  return 'default';
}

/** repositoryStatusLabel：封装本页面复用的数据转换或交互步骤。 */
export function repositoryStatusLabel(value: string) {
  const labels: Record<string, string> = {
    EMPTY: '暂无软件包',
    DRAFT_READY: '草稿就绪',
    READY: '可用',
    MIGRATION_REQUIRED: '需要迁移',
  };
  return labels[value] || (value ? `未知状态（${value}）` : '状态未知');
}

/** repositoryTaskStepLabel：封装本页面复用的数据转换或交互步骤。 */
export function repositoryTaskStepLabel(value?: string) {
  const labels: Record<string, string> = {
    'processing repository content': '正在处理仓库内容',
    'published immutable revision': '已发布仓库版本',
    'dispatching immutable repository revision': '正在分发仓库发布版本',
  };
  return (value && labels[value]) || value || '-';
}

/** packageSourceLabel：封装本页面复用的数据转换或交互步骤。 */
export function packageSourceLabel(value: string) {
  const labels: Record<string, string> = { SYNC: '远程同步', UPLOAD: '私有上传' };
  return labels[value] || value || '-';
}

/** storageNodeStatusLabel：封装本页面复用的数据转换或交互步骤。 */
export function storageNodeStatusLabel(value: number) {
  return storageNodeStatusLabels[value] || '未知';
}

/** storageNodeStatusTheme：封装本页面复用的数据转换或交互步骤。 */
export function storageNodeStatusTheme(value: number) {
  if (value === RepositoryStorageNodeStatus.Online) return 'success';
  if (value === RepositoryStorageNodeStatus.Offline) return 'danger';
  if (value === RepositoryStorageNodeStatus.Disabled) return 'default';
  return 'warning';
}

/** storageUsagePercent：封装本页面复用的数据转换或交互步骤。 */
export function storageUsagePercent(capacity?: string | number, free?: string | number) {
  const total = Number(capacity || 0);
  const available = Number(free || 0);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(available)) return 0;
  return Math.max(0, Math.min(100, Math.round(((total - available) / total) * 100)));
}

/** storageCapacityLevel：封装本页面复用的数据转换或交互步骤。 */
export function storageCapacityLevel(percent: number) {
  if (percent >= 90) return { label: '拒绝写入', theme: 'danger', progress: 'error' } as const;
  if (percent >= 85) return { label: '严重', theme: 'danger', progress: 'error' } as const;
  if (percent >= 70) return { label: '预警', theme: 'warning', progress: 'warning' } as const;
  return { label: '正常', theme: 'success', progress: 'active' } as const;
}

/** formatTimestamp：将领域值转换为页面展示文本。 */
export function formatTimestamp(value?: ProtoTimestamp) {
  if (!value) return '-';
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('zh-CN', { hour12: false });
  }
  const seconds = Number(value.seconds || 0);
  if (!seconds) return '-';
  return new Date(seconds * 1000).toLocaleString('zh-CN', { hour12: false });
}

/** formatBytes：将领域值转换为页面展示文本。 */
export function formatBytes(value?: string | number) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const amount = bytes / 1024 ** index;
  return `${amount >= 10 || index === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
}

/** shortDigest：封装本页面复用的数据转换或交互步骤。 */
export function shortDigest(value: string, length = 12) {
  if (!value) return '-';
  return value.length <= length ? value : `${value.slice(0, length)}...`;
}

/** firstText：封装本页面复用的数据转换或交互步骤。 */
function firstText(...values: unknown[]) {
  return values.find((value) => typeof value === 'string' && value.trim()) as string | undefined;
}

/** 统一读取 HTTP 与业务错误包装，保留原始错误码和后端中文建议。 */
function repositoryErrorResponse(value: Record<string, unknown>) {
  const responseValue = value.response;
  const responseRecord =
    responseValue && typeof responseValue === 'object' ? (responseValue as Record<string, unknown>) : undefined;
  const responseData = responseRecord?.data;
  let response: Record<string, unknown> | undefined;
  if (responseData && typeof responseData === 'object') {
    response = responseData as Record<string, unknown>;
  } else if (value.data && typeof value.data === 'object') {
    response = value.data as Record<string, unknown>;
  }
  return response;
}

/** repositoryErrorMessage：封装本页面复用的数据转换或交互步骤。 */
export function repositoryErrorMessage(error: unknown, fallback: string) {
  if (!error || typeof error !== 'object') return fallback;
  const value = error as Record<string, unknown>;
  const response = repositoryErrorResponse(value);
  const code = firstText(value.error_code, value.code, response?.error_code, response?.code);
  const message = firstText(value.msg, value.message, response?.msg, response?.message);
  const localized = firstText(
    value.zh_message,
    value.error_zh_message,
    response?.zh_message,
    response?.error_zh_message,
  );
  const action = firstText(
    value.zh_recommended_action,
    value.error_zh_recommended_action,
    response?.zh_recommended_action,
    response?.error_zh_recommended_action,
  );
  let text = localized || message || fallback;
  if (code && !text.includes(code)) text = `${text}（${code}）`;
  return action ? `${text}；建议：${action}` : text;
}

/** repositoryTaskErrorText：封装本页面复用的数据转换或交互步骤。 */
export function repositoryTaskErrorText(value: {
  error_code?: string;
  error_message?: string;
  error_zh_message?: string;
  error_zh_recommended_action?: string;
}) {
  if (!value.error_code && !value.error_message && !value.error_zh_message) return '-';
  let text = value.error_zh_message || value.error_message || '执行失败';
  if (value.error_code && !text.includes(value.error_code)) text = `${text}（${value.error_code}）`;
  return value.error_zh_recommended_action ? `${text}；建议：${value.error_zh_recommended_action}` : text;
}

/** downloadRepositoryExport：封装本页面复用的数据转换或交互步骤。 */
export function downloadRepositoryExport(value: RepositoryExport, fallbackName: string) {
  const blob = new Blob([value.content], { type: value.content_type || 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = value.file_name || fallbackName;
  link.click();
  URL.revokeObjectURL(url);
}

/** groupRepositories：封装本页面复用的数据转换或交互步骤。 */
export function groupRepositories(repositories: SoftwareRepository[]) {
  const groups = new Map<
    string,
    {
      key: string;
      systemProduct: string;
      productVersion: string;
      items: SoftwareRepository[];
    }
  >();
  repositories.forEach((repository) => {
    const systemProduct = repository.system_product || '未分类产品';
    const productVersion = repository.product_version || '未分类版本';
    const key = `${systemProduct}\u0000${productVersion}`;
    if (!groups.has(key)) groups.set(key, { key, systemProduct, productVersion, items: [] });
    groups.get(key).items.push(repository);
  });
  return [...groups.values()].sort((a, b) =>
    `${a.systemProduct}\u0000${a.productVersion}`.localeCompare(`${b.systemProduct}\u0000${b.productVersion}`, 'zh-CN'),
  );
}
