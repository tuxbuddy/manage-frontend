// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  RepositoryArchitecture,
  RepositoryStorageNodeStatus,
  RepositorySyncMode,
  RepositoryTaskStatus,
  RepositoryType,
  SoftwareRepository,
} from './types';
import {
  architectureLabel,
  formatBytes,
  groupRepositories,
  repositoryTypeLabel,
  repositoryStatusLabel,
  repositoryTaskStepLabel,
  packageSourceLabel,
  storageCapacityLevel,
  repositoryErrorMessage,
  repositoryTaskErrorText,
  storageNodeStatusLabel,
  storageNodeStatusTheme,
  storageUsagePercent,
  taskStatusLabel,
  taskStatusTheme,
} from './utils';

/** repository：为当前契约测试准备数据或验证结果，保留原有断言。 */
function repository(id: string, systemProduct: string, productVersion: string): SoftwareRepository {
  return {
    id,
    project_id: 'project-1',
    system_product: systemProduct,
    product_version: productVersion,
    name: `repo-${id}`,
    description: '',
    type: RepositoryType.Private,
    architecture: RepositoryArchitecture.X86_64,
    upstream_url: '',
    allow_upload: true,
    enabled: true,
    gpg_policy: 1,
    include_packages: [],
    exclude_packages: [],
    primary_storage_node_id: 'node-1',
    sync_mode: RepositorySyncMode.Mirror,
    bandwidth_limit_bytes: 0,
    max_parallel_downloads: 4,
    metadata_signing_key_ref: '',
    publish_key: `publish-${id}`,
    storage_location: '',
    status: 'READY',
    active_revision_id: '',
    publish_base_url_snapshot: '',
    creator: 'tester',
  };
}

describe('repository display helpers', () => {
  it('groups repositories by product and version', () => {
    const groups = groupRepositories([
      repository('3', 'BusinessOS', '1.0'),
      repository('1', 'OpenCloudOS', '9.6'),
      repository('2', 'OpenCloudOS', '9.6'),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups.find((group) => group.systemProduct === 'OpenCloudOS')?.items).toHaveLength(2);
  });

  it('renders domain enum labels', () => {
    expect(repositoryTypeLabel(RepositoryType.Baseline)).toBe('基线仓');
    expect(architectureLabel(RepositoryArchitecture.AArch64)).toBe('aarch64');
  });

  it('uses Chinese status and known steps while preserving unfamiliar technical values', () => {
    expect(repositoryStatusLabel('READY')).toBe('可用');
    expect(repositoryStatusLabel('EMPTY')).toBe('暂无软件包');
    expect(repositoryStatusLabel('DRAFT_READY')).toBe('草稿就绪');
    expect(repositoryStatusLabel('MIGRATION_REQUIRED')).toBe('需要迁移');
    expect(repositoryStatusLabel('FUTURE_STATUS')).toBe('未知状态（FUTURE_STATUS）');
    expect(repositoryTaskStepLabel('published immutable revision')).toBe('已发布仓库版本');
    expect(repositoryTaskStepLabel('new technical step')).toBe('new technical step');
    expect(packageSourceLabel('SYNC')).toBe('远程同步');
    expect(packageSourceLabel('UPLOAD')).toBe('私有上传');
    expect(packageSourceLabel('FUTURE_SOURCE')).toBe('FUTURE_SOURCE');
  });

  it('never presents partial success as ordinary success', () => {
    expect(taskStatusLabel(RepositoryTaskStatus.PartialSuccess)).toBe('部分成功');
    expect(taskStatusTheme(RepositoryTaskStatus.PartialSuccess)).toBe('warning');
    expect(taskStatusTheme(RepositoryTaskStatus.Success)).toBe('success');
  });

  it('formats repository storage sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KiB');
  });

  it('renders node health and bounded storage usage', () => {
    expect(storageNodeStatusLabel(RepositoryStorageNodeStatus.Online)).toBe('在线');
    expect(storageNodeStatusTheme(RepositoryStorageNodeStatus.Offline)).toBe('danger');
    expect(storageUsagePercent(1000, 250)).toBe(75);
    expect(storageUsagePercent(0, 0)).toBe(0);
    expect(storageCapacityLevel(69).label).toBe('正常');
    expect(storageCapacityLevel(70).label).toBe('预警');
    expect(storageCapacityLevel(85).label).toBe('严重');
    expect(storageCapacityLevel(90).label).toBe('拒绝写入');
  });
});

describe('repositoryErrorMessage', () => {
  it('uses the backend error catalog result and preserves the stable code', () => {
    expect(
      repositoryErrorMessage(
        {
          error_code: 'REPOSITORY_NODE_OFFLINE',
          error_zh_message: '仓库节点离线',
          error_zh_recommended_action: '恢复节点后重试',
        },
        '操作失败',
      ),
    ).toBe('仓库节点离线（REPOSITORY_NODE_OFFLINE）；建议：恢复节点后重试');
  });

  it('falls back to the backend message and default text', () => {
    expect(repositoryErrorMessage({ msg: 'backend message' }, '操作失败')).toBe('backend message');
    expect(repositoryErrorMessage(null, '操作失败')).toBe('操作失败');
  });

  it('formats persisted task errors without a page-local translation table', () => {
    expect(
      repositoryTaskErrorText({
        error_code: 'SYNC_EMPTY_RESULT',
        error_zh_message: '没有匹配到软件包',
        error_zh_recommended_action: '检查 Include 规则',
      }),
    ).toBe('没有匹配到软件包（SYNC_EMPTY_RESULT）；建议：检查 Include 规则');
  });
});
