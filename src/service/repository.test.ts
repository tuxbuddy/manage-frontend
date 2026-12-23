// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApi = vi.fn();

vi.mock('@/utils/http', () => ({ fetchApi }));

/** registerRepositoryCases1Part1：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerRepositoryCases1Part1() {
  beforeEach(() => fetchApi.mockReset());
}

/** registerRepositoryCases1Part2：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerRepositoryCases1Part2() {
  it('uses the generated RepositoryService HTTP gateway contract', async () => {
    const { default: repositoryApi } = await import('./repository');
    const cases = [
      ['createRepository', 'CreateRepository'],
      ['updateRepository', 'UpdateRepository'],
      ['describeRepository', 'DescribeRepository'],
      ['listRepositories', 'ListRepositories'],
      ['deleteRepository', 'DeleteRepository'],
      ['batchApplyRepositories', 'BatchApplyRepositories'],
      ['createRepositoryUpstreamProfile', 'CreateRepositoryUpstreamProfile'],
      ['updateRepositoryUpstreamProfile', 'UpdateRepositoryUpstreamProfile'],
      ['describeRepositoryUpstreamProfile', 'DescribeRepositoryUpstreamProfile'],
      ['listRepositoryUpstreamProfiles', 'ListRepositoryUpstreamProfiles'],
      ['deleteRepositoryUpstreamProfile', 'DeleteRepositoryUpstreamProfile'],
      ['createRepositoryStorageNode', 'CreateRepositoryStorageNode'],
      ['updateRepositoryStorageNode', 'UpdateRepositoryStorageNode'],
      ['describeRepositoryStorageNode', 'DescribeRepositoryStorageNode'],
      ['listRepositoryStorageNodes', 'ListRepositoryStorageNodes'],
      ['deleteRepositoryStorageNode', 'DeleteRepositoryStorageNode'],
      ['probeRepositoryStorageNode', 'ProbeRepositoryStorageNode'],
      ['createRepositoryNodeEnrollment', 'CreateRepositoryNodeEnrollment'],
      ['registerRepositoryNodeArtifact', 'RegisterRepositoryNodeArtifact'],
      ['listRepositoryNodeArtifacts', 'ListRepositoryNodeArtifacts'],
      ['configureRepositoryNodeInstallSource', 'ConfigureRepositoryNodeInstallSource'],
      ['listRepositoryNodeInstallSources', 'ListRepositoryNodeInstallSources'],
      ['upsertRepositoryNodeRegistrationAllowlist', 'UpsertRepositoryNodeRegistrationAllowlist'],
      ['listRepositoryNodeRegistrationAllowlists', 'ListRepositoryNodeRegistrationAllowlists'],
      ['listRepositoryPreflightRecords', 'ListRepositoryPreflightRecords'],
      ['syncRepository', 'SyncRepository'],
      ['upsertRepositorySyncSchedule', 'UpsertRepositorySyncSchedule'],
      ['describeRepositorySyncSchedule', 'DescribeRepositorySyncSchedule'],
      ['pauseRepositorySyncSchedule', 'PauseRepositorySyncSchedule'],
      ['resumeRepositorySyncSchedule', 'ResumeRepositorySyncSchedule'],
      ['generateRepositoryConfig', 'GenerateRepositoryConfig'],
      ['registerRepositoryGPGKey', 'RegisterRepositoryGPGKey'],
      ['listRepositoryGPGKeys', 'ListRepositoryGPGKeys'],
      ['deleteRepositoryGPGKey', 'DeleteRepositoryGPGKey'],
      ['describeRepositoryTask', 'DescribeRepositoryTask'],
      ['describeRepositoryTaskLog', 'DescribeRepositoryTaskLog'],
      ['listRepositoryTasks', 'ListRepositoryTasks'],
      ['cancelRepositoryTask', 'CancelRepositoryTask'],
      ['retryRepositoryTask', 'RetryRepositoryTask'],
      ['exportRepositoryTaskDiagnosis', 'ExportRepositoryTaskDiagnosis'],
      ['beginRepositoryUpload', 'BeginRepositoryUpload'],
      ['appendRepositoryUploadChunk', 'AppendRepositoryUploadChunk'],
      ['putRepositoryUploadChunk', 'PutRepositoryUploadChunk'],
      ['describeRepositoryUploadChunks', 'DescribeRepositoryUploadChunks'],
      ['pauseRepositoryUpload', 'PauseRepositoryUpload'],
      ['resumeRepositoryUpload', 'ResumeRepositoryUpload'],
      ['completeRepositoryUpload', 'CompleteRepositoryUpload'],
      ['abortRepositoryUpload', 'AbortRepositoryUpload'],
      ['describeRepositoryUpload', 'DescribeRepositoryUpload'],
      ['listRepositoryPackages', 'ListRepositoryPackages'],
      ['listRepositoryQuarantine', 'ListRepositoryQuarantine'],
      ['deleteRepositoryPackage', 'DeleteRepositoryPackage'],
      ['previewRepositoryPackageDeletion', 'PreviewRepositoryPackageDeletion'],
      ['confirmRepositoryPackageDeletion', 'ConfirmRepositoryPackageDeletion'],
      ['listRepositoryDistributionNodes', 'ListRepositoryDistributionNodes'],
      ['createRepositoryDistribution', 'CreateRepositoryDistribution'],
      ['describeRepositoryDistribution', 'DescribeRepositoryDistribution'],
      ['listRepositoryDistributions', 'ListRepositoryDistributions'],
      ['previewRepositoryPackageInstall', 'PreviewRepositoryPackageInstall'],
      ['confirmRepositoryPackageInstall', 'ConfirmRepositoryPackageInstall'],
      ['describeRepositoryPackageInstall', 'DescribeRepositoryPackageInstall'],
      ['exportRepositoryInventory', 'ExportRepositoryInventory'],
      ['previewRepositoryInventoryImport', 'PreviewRepositoryInventoryImport'],
      ['confirmRepositoryInventoryImport', 'ConfirmRepositoryInventoryImport'],
      ['exportRepositoryValidationReport', 'ExportRepositoryValidationReport'],
      ['exportRepositoryDistributionResult', 'ExportRepositoryDistributionResult'],
    ];
    const client = repositoryApi as Record<string, (params: Record<string, unknown>) => Promise<unknown>>;
    await Promise.all(cases.map(([clientMethod]) => client[clientMethod]({ repository_id: 'repo-1' })));
    expect(fetchApi.mock.calls.map(([request]) => request.url)).toEqual(
      cases.map(([, rpcMethod]) => `/trpc.manage.repository.RepositoryService/${rpcMethod}`),
    );
    fetchApi.mock.calls.forEach(([request]) => expect(request.method).toBe('post'));
  });
}

/** registerRepositoryCases1Part3：注册当前测试分组的用例，保留原测试名称和断言。 */
function registerRepositoryCases1Part3() {
  it('downloads task logs as a blob with an extended streaming timeout', async () => {
    const { default: repositoryApi } = await import('./repository');
    await repositoryApi.downloadRepositoryTaskLog({ task_id: 'task-1' });
    expect(fetchApi).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: '/trpc.manage.repository.RepositoryService/DownloadRepositoryTaskLog',
        method: 'post',
        other: { showLoading: false, isBlob: true },
        timeout: 600000,
      }),
    );
  });
}

describe('repository service', () => {
  registerRepositoryCases1Part1();
  registerRepositoryCases1Part2();
  registerRepositoryCases1Part3();
});
