// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** source：为当前契约测试准备数据或验证结果，保留原有断言。 */
function source(path: string) {
  return readFileSync(resolve(path), 'utf8');
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup1() {
  it('exposes node health, capacity and preflight workflows', () => {
    const page = source('src/pages/repository/nodes.vue');
    expect(page).toContain('listRepositoryStorageNodes');
    expect(page).toContain('probeRepositoryStorageNode');
    expect(page).toContain('listRepositoryPreflightRecords');
    expect(page).toContain('describeRepositoryStorageNode');
    expect(page).toContain('listRepositoryTasks');
    expect(page).toContain('nodeRepositories');
    expect(page).toContain('repository_physical_bytes');
    expect(page).toContain('查看全部任务');
    expect(page).toContain('storageUsagePercent');
    expect(page).toContain('storageCapacityLevel');
    expect(page).toContain(':footer="false"');
  });

  it('uses a flat server-paged repository list and a project-level task overview', () => {
    const list = source('src/pages/repository/index.vue');
    const tasks = source('src/pages/repository/tasks.vue');
    expect(list).toContain(':data="repositories"');
    expect(list).not.toContain('groupRepositories');
    expect(list).toContain('package_count');
    expect(list).toContain('logical_bytes');
    expect(list).toContain('last_sync_at');
    expect(list).toContain('class="page-heading"');
    expect(list).toContain('class="page-actions"');
    expect(list).toContain('@media (max-width: 1280px)');
    expect(list).toContain('flex-wrap: wrap');
    expect(tasks).toContain('project_id: projectId.value');
    expect(tasks).toContain('storage_node_id');
    expect(tasks).toContain('repository_name');
    expect(tasks).toContain('response?.statistics');
    expect(tasks).toContain('created_at_from');
    expect(tasks).toContain('created_at_to');
    expect(tasks).toContain('filters.trigger');
    expect(tasks).toContain("{ colKey: 'created_at', title: '创建时间'");
    expect(tasks).toContain("{ colKey: 'started_at', title: '开始时间'");
    expect(tasks).toContain("{ colKey: 'finished_at', title: '结束时间'");
    expect(tasks).toContain('applyStatusFilter');
    expect(tasks).toContain('downloadRepositoryTaskLog');
    expect(tasks).toContain('Object.assign(statistics, response?.statistics || {})');
    expect(tasks).not.toContain('tasks.value.reduce');
    expect(tasks).not.toContain('.jsonl`');
    expect(tasks).toContain('logs.tar.gz');
    expect(tasks).toContain('sortedTaskResultItems');
    expect(tasks).toContain('逐包处理结果');
    expect(tasks).toContain('package_nevra');
    expect(tasks).toContain('resultItemDetail');
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup2() {
  it('keeps repository detail within five product-level tabs', () => {
    const detail = source('src/pages/repository/detail.vue');
    const tabPanels = detail.match(/<t-tab-panel/g) || [];
    expect(tabPanels).toHaveLength(5);
    expect(detail).toContain('label="概览"');
    expect(detail).toContain('label="软件包"');
    expect(detail).toContain('label="任务"');
    expect(detail).toContain('label="节点分发"');
    expect(detail).toContain('label="仓库配置"');
    expect(detail).toContain('v-model="packageView"');
    expect(detail).toContain('软件包清单');
    expect(detail).toContain('隔离区');
    expect(detail).toContain('RepositoryUpload');
    expect(detail).toContain('v-model:visible="uploadVisible"');
    expect(detail).toContain('<t-badge :count="quarantinePagination.total"');
    expect(detail).toContain('v-model="configView"');
    expect(detail).toContain('GPG 公钥与策略');
    expect(detail).toContain('核心发布信息');
    expect(detail).toContain('关键指标');
    expect(detail).toContain('低频配置');
  });

  it('uploads indexed chunks and can pause, resume and query missing chunks', () => {
    const upload = source('src/pages/repository/components/RepositoryUpload.vue');
    expect(upload).toContain('CHUNK_SIZE = 4 * 1024 * 1024');
    expect(upload).toContain('MAX_CONCURRENT_UPLOADS = 2');
    expect(upload).toContain('multiple');
    expect(upload).toContain('putRepositoryUploadChunk');
    expect(upload).toContain('describeRepositoryUploadChunks');
    expect(upload).toContain('pauseRepositoryUpload');
    expect(upload).toContain('resumeRepositoryUpload');
    expect(upload).toContain('verifyRestoredChunks');
    expect(upload).toContain('overallUploadProgress(queue.value)');
    expect(upload).toContain('window.localStorage');
    expect(upload).toContain("error?.message === 'UPLOAD_PAUSED'");
    expect(upload).toContain('item.pauseRequested = true');
    expect(upload).toContain('missing_chunk_indexes');
    expect(upload).not.toContain('expected_sha256:');
  });

  it('shows package provenance fields and generates single or batch repo config through product APIs', () => {
    const detail = source('src/pages/repository/detail.vue');
    const list = source('src/pages/repository/index.vue');
    expect(detail).toContain("{ colKey: 'version', title: '版本'");
    expect(detail).toContain("{ colKey: 'release', title: '发行号'");
    expect(detail).toContain("{ colKey: 'architecture', title: '架构'");
    expect(detail).toContain("{ colKey: 'signature', title: '签名'");
    expect(detail).toContain("{ colKey: 'sha256', title: 'SHA-256'");
    expect(detail).toContain("{ colKey: 'revision_id', title: '发布版本'");
    expect(detail).toContain("{ colKey: 'created_at', title: '入库时间'");
    expect(detail).toContain('packageArchitectureFilter');
    expect(detail).toContain('packageSignatureFilter');
    expect(detail).toContain('showUnsignedOnly');
    expect(detail).toContain('repositoryApi.generateRepositoryConfig');
    expect(list).toContain('批量 Repo 配置');
    expect(list).toContain('Promise.allSettled');
    expect(list).toContain('repositoryApi.generateRepositoryConfig');
    expect(list).toContain('downloadBatchConfig');
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup3() {
  it('presents repository identities with product labels and keeps read-only drawers action-free', () => {
    const list = source('src/pages/repository/index.vue');
    const detail = source('src/pages/repository/detail.vue');
    const distribution = source('src/pages/repository/components/RepositoryDistribution.vue');
    expect(list).toContain('listRepositoryStorageNodes');
    expect(list).toContain('storageNodeName');
    expect(list).toContain('当前发布版本');
    expect(list).toContain('已发布');
    expect(list).toContain('当前未设置 include');
    expect(list).toContain('发行版仓库通常较大');
    expect(detail).toContain(':footer="false"');
    expect(detail).toContain('isTaskActive');
    expect(detail).toContain('pollActiveTasks');
    expect(detail).toContain('取消请求已提交');
    expect(detail).toContain('当前发布版本');
    expect(detail).toContain('版本 {{ shortDigest');
    expect(detail).toContain('发行版仓库通常较大');
    expect(detail).toContain('watch(repositoryId');
    expect(detail).toContain("activeTab.value = 'overview'");
    expect(distribution).toContain(':footer="false"');
  });

  it('checks current content instead of blocking deletion on revision history', () => {
    const list = source('src/pages/repository/index.vue');
    const gpgKeys = source('src/pages/repository/components/RepositoryGPGKeys.vue');
    expect(list).toContain('listRepositoryPackages');
    expect(list).toContain('listRepositoryGPGKeys');
    expect(list).toContain('listRepositoryTasks');
    expect(list).toContain('deleteHasBlockingContent');
    expect(list).toContain('隔离项不阻断删除');
    expect(list).not.toContain('deleteContent.quarantine');
    expect(list).toContain('历史仓库版本');
    expect(list).not.toContain('disabled: Boolean(deletingRepository?.active_revision_id)');
    expect(gpgKeys).toContain('当前发布版本仍有软件包时，系统会拒绝删除正在使用的公钥');
    expect(gpgKeys).not.toContain('v-if="!repository.active_revision_id"');
  });

  it('previews dependency impact and submits one batch package deletion task', () => {
    const detail = source('src/pages/repository/detail.vue');
    expect(detail).toContain("{ colKey: 'row-select', type: 'multiple'");
    expect(detail).toContain(':selected-row-keys="selectedPackageKeys"');
    expect(detail).toContain('批量删除');
    expect(detail).toContain('confirmBatchDeletePackages');
    expect(detail).toContain('previewRepositoryPackageDeletion');
    expect(detail).toContain('confirmRepositoryPackageDeletion');
    expect(detail).toContain('dependency_impact');
    expect(detail).toContain('directDependencyImpact');
    expect(detail).toContain('transitiveDependencyImpact');
    expect(detail).toContain('item.depth');
    expect(detail).toContain('item.reason');
    expect(detail).not.toContain('selected.reduce');
    expect(detail).toContain('只创建一个任务和一个新仓库版本');
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup4() {
  it('shows structured package install previews and task execution controls', () => {
    const install = source('src/pages/repository/components/RepositoryPackageInstall.vue');
    const detail = source('src/pages/repository/detail.vue');
    const tasks = source('src/pages/repository/tasks.vue');
    expect(install).toContain('selected_packages');
    expect(install).toContain('dependency_packages');
    expect(install).toContain('upgrade_packages');
    expect(install).toContain('replacement_packages');
    expect(install).toContain('download_bytes');
    expect(install).toContain('disk_change_bytes');
    expect(detail).toContain('selectedTask.bandwidth_limit_bytes');
    expect(detail).toContain('selectedTask.max_parallel_downloads');
    expect(tasks).toContain("{ label: '系统', value: 'SYSTEM' }");
    expect(tasks).toContain('taskTriggerTheme');
    expect(tasks).toContain('selectedTask.bandwidth_limit_bytes');
    expect(tasks).toContain('selectedTask.max_parallel_downloads');
  });

  it('requires a real storage node in the repository form', () => {
    const form = source('src/pages/repository/components/RepositoryForm.vue');
    expect(form).toContain('name="primary_storage_node_id"');
    expect(form).toContain('listRepositoryStorageNodes');
    expect(form).toContain('RepositoryStorageNodeStatus.Online');
  });

  it('configures real sync controls and triggers the existing sync API from the node workbench', () => {
    const form = source('src/pages/repository/components/RepositoryForm.vue');
    const nodes = source('src/pages/repository/nodes.vue');
    expect(form).toContain('name="sync_mode"');
    expect(form).toContain('v-model="bandwidthLimitMiB"');
    expect(form).toContain('name="max_parallel_downloads"');
    expect(nodes).toContain('repositoryApi.syncRepository');
    expect(nodes).toContain('repository.running_task_id');
    expect(nodes).toContain('同步中');
    expect(nodes).toContain('未配置上游源');
  });

  it('installs repository nodes from protected immutable Node RPM repositories through TMS', () => {
    const nodes = source('src/pages/repository/nodes.vue');
    const manager = source('src/pages/repository/components/RepositoryNodeInstallManager.vue');
    expect(nodes).toContain('RepositoryNodeInstallManager');
    expect(nodes).toContain('安装仓库节点');
    expect(manager).toContain('configureRepositoryNodeInstallSource');
    expect(manager).toContain('registerRepositoryNodeArtifact');
    expect(manager).toContain('upsertRepositoryNodeRegistrationAllowlist');
    expect(manager).toContain('createRepositoryNodeEnrollment');
    expect(manager).toContain('最新可用版本（服务端按 RPM EVR 选择）');
    expect(manager).toContain('不可变 RPM 地址已复制');
    expect(manager).toContain('TMS 只下发安装命令');
    expect(manager).not.toContain('--nogpgcheck');
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup5() {
  it('uses the product schedule APIs for daily and weekly synchronization', () => {
    const detail = source('src/pages/repository/detail.vue');
    const schedule = source('src/pages/repository/components/RepositorySyncSchedulePanel.vue');
    expect(detail).toContain('RepositorySyncSchedulePanel');
    expect(schedule).toContain('RepositorySyncScheduleCadence.Daily');
    expect(schedule).toContain('RepositorySyncScheduleCadence.Weekly');
    expect(schedule).toContain('upsertRepositorySyncSchedule');
    expect(schedule).toContain('pauseRepositorySyncSchedule');
    expect(schedule).toContain('resumeRepositorySyncSchedule');
    expect(schedule).toContain('连续失败，已自动暂停');
    expect(schedule).toContain('() => props.repositoryId');
    expect(schedule).toContain('{ immediate: true }');
    expect(schedule).toContain('resetSchedule()');
    expect(schedule).toContain('props.repositoryId === repositoryId');
  });

  it('keeps custom upstream input while supporting project-level source profiles', () => {
    const form = source('src/pages/repository/components/RepositoryForm.vue');
    const sources = source('src/pages/repository/sources.vue');
    const sourceForm = source('src/pages/repository/components/RepositoryUpstreamProfileForm.vue');
    expect(form).toContain('listRepositoryUpstreamProfiles');
    expect(form).toContain("upstreamMode === 'profile'");
    expect(form).toContain('支持 HTTP(S) 上游和内网镜像地址');
    expect(form).toContain('按规则筛选时，请至少添加一个 Include 包名或 glob');
    expect(form).toContain('只应在节点容量预检和任务上限足够时使用');
    expect(form).toContain('dialog-class-name="repository-form-dialog"');
    expect(form).toContain('overflow-y: auto');
    expect(sources).toContain('deleteRepositoryUpstreamProfile');
    // 多发行版扩展后，内置来源不再只有 OpenCloudOS（服务端种子 + 前端兜底合并）。
    expect(sources).toContain('内置来源（多发行版）');
    expect(sources).toContain('mergeUpstreamProfiles');
    expect(sourceForm).toContain('createRepositoryUpstreamProfile');
    expect(sourceForm).toContain('updateRepositoryUpstreamProfile');
  });

  it('links task preflight, bounded logs and the registered AI analysis flow', () => {
    const detail = source('src/pages/repository/detail.vue');
    const panel = source('src/pages/repository/components/RepositoryAIAnalysisPanel.vue');
    expect(detail).toContain('describeRepositoryTaskLog');
    expect(detail).toContain('downloadRepositoryTaskLog');
    expect(detail).not.toContain('.jsonl`');
    expect(detail).toContain('logs.tar.gz');
    expect(detail).toContain('selectedPreflight');
    expect(detail).toContain('buildRepositoryAIContext');
    expect(detail).toContain('createRepositoryAIAnalysis');
    expect(detail).toContain('repository-ai-analysis-panel');
    expect(detail).toContain('aiAnalysis');
    expect(panel).toContain('startPreparedAnalysis');
    expect(panel).toContain("path: '/ai/chat'");
    expect(panel).toContain('repository_analysis_id');
  });

  it('localizes stable repository error codes while retaining the original code', () => {
    const utils = source('src/pages/repository/utils.ts');
    const pages = [
      source('src/pages/repository/index.vue'),
      source('src/pages/repository/detail.vue'),
      source('src/pages/repository/nodes.vue'),
      source('src/pages/repository/tasks.vue'),
      source('src/pages/repository/sources.vue'),
    ];
    expect(utils).toContain('repositoryErrorMessage');
    expect(utils).toContain('error_zh_message');
    expect(utils).toContain('error_zh_recommended_action');
    expect(utils).not.toContain('repositoryErrorLabels');
    pages.forEach((page) => expect(page).toContain('repositoryErrorMessage'));
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup6() {
  it('renders backend-provided full-set node statistics instead of aggregating the current page', () => {
    const nodes = source('src/pages/repository/nodes.vue');
    expect(nodes).toContain('response?.total_nodes');
    expect(nodes).toContain('response?.online_nodes');
    expect(nodes).toContain('response?.total_capacity_bytes');
    expect(nodes).toContain('response?.used_capacity_bytes');
    expect(nodes).toContain('response?.critical_nodes');
    expect(nodes).not.toContain('nodes.value.reduce');
  });

  it('keeps AI read-only while repository actions use the management API', () => {
    const window = source('src/pages/ai/pages/AIChatWindow.vue');
    const chat = source('src/pages/ai/pages/Chat.vue');
    expect(window).toContain('describeRepositoryAIAnalysis');
    expect(window).toContain('aiApi.getSession');
    expect(window).toContain('loadPreparedAnalysis');
    expect(window).toContain("route.query.repository_analysis_start === '1'");
    expect(window).toContain('delete query.repository_analysis_start');
    expect(window).toContain('由服务端重试');
    expect(window).toContain('retryRepositoryTask');
    expect(window).toContain('appendRepositoryAIFeedback');
    expect(chat).toContain('startPreparedAnalysis');
    expect(chat).toContain('extractSessionHistoryMessages');
    expect(chat).not.toContain("console.debug('[chat] sse request messages'");
  });
}

describe('repository node and task productization', () => {
  registerRepositoryContractGroup1();
  registerRepositoryContractGroup2();
  registerRepositoryContractGroup3();
  registerRepositoryContractGroup4();
  registerRepositoryContractGroup5();
  registerRepositoryContractGroup6();
});
