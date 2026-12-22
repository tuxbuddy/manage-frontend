<!-- eslint-disable vue/multi-word-component-names, vue/no-v-model-argument -->
<template>
  <div class="repository-detail">
    <header class="detail-header">
      <div class="title-row">
        <t-tooltip content="返回仓库列表">
          <t-button shape="square" variant="text" aria-label="返回仓库列表" @click="goBack">
            <chevron-left-icon />
          </t-button>
        </t-tooltip>
        <div>
          <h2>{{ repository?.name || '仓库详情' }}</h2>
          <div v-if="repository" class="title-meta">
            <span>{{ repository.system_product }} / {{ repository.product_version }}</span>
            <t-tag variant="light">{{ repositoryTypeLabel(repository.type) }}</t-tag>
            <t-tag :theme="repositoryStatusTheme(repository.status)" variant="light" :title="repository.status">
              {{ repositoryStatusLabel(repository.status) }}
            </t-tag>
          </div>
        </div>
      </div>
      <t-space v-if="repository">
        <t-tooltip content="导出校验报告">
          <t-button shape="square" variant="outline" aria-label="导出校验报告" @click="downloadValidationReport">
            <download-icon />
          </t-button>
        </t-tooltip>
        <t-tooltip content="刷新">
          <t-button shape="square" variant="outline" aria-label="刷新" @click="refreshAll"><refresh-icon /></t-button>
        </t-tooltip>
        <t-button v-if="repository.upstream_url" variant="outline" @click="syncVisible = true">
          <template #icon><play-circle-icon /></template>
          同步
        </t-button>
        <t-button variant="outline" @click="editVisible = true">
          <template #icon><edit-icon /></template>
          编辑
        </t-button>
        <t-button v-if="repository.allow_upload" theme="primary" @click="openUpload">
          <template #icon><cloud-upload-icon /></template>
          上传
        </t-button>
      </t-space>
    </header>

    <t-loading :loading="loading" size="small">
      <t-empty v-if="!loading && !repository" title="未找到软件仓库" />
      <template v-if="repository">
        <t-tabs v-model="activeTab" class="detail-tabs" @change="tabChanged">
          <t-tab-panel value="overview" label="概览" />
          <t-tab-panel value="packages" label="软件包" />
          <t-tab-panel value="tasks" label="任务" />
          <t-tab-panel value="publish" label="节点分发" />
          <t-tab-panel value="security" label="仓库配置" />
        </t-tabs>

        <div class="tab-content">
          <section v-if="activeTab === 'overview'" class="overview-workspace">
            <div class="overview-section">
              <h3>核心发布信息</h3>
              <div class="overview-grid">
                <div>
                  <span>发布状态</span
                  ><strong :title="repository.status">{{ repositoryStatusLabel(repository.status) }}</strong>
                </div>
                <div>
                  <span>当前发布版本</span>
                  <t-tooltip :content="repository.active_revision_id || '尚未生成仓库发布版本'">
                    <strong v-if="repository.active_revision_id" class="revision-value">
                      <t-tag theme="success" variant="light">已发布</t-tag>
                      <code>版本 {{ shortDigest(repository.active_revision_id, 8) }}</code>
                    </strong>
                    <strong v-else>尚未发布</strong>
                  </t-tooltip>
                </div>
                <div>
                  <span>主仓库节点</span>
                  <strong>
                    {{ primaryStorageNode?.name || repository.primary_storage_node_id }}
                    <t-tag
                      v-if="primaryStorageNode"
                      :theme="storageNodeStatusTheme(primaryStorageNode.status)"
                      variant="light"
                    >
                      {{ storageNodeStatusLabel(primaryStorageNode.status) }}
                    </t-tag>
                  </strong>
                </div>
                <div>
                  <span>发布地址</span
                  ><strong class="mono wrap">{{ repository.publish_base_url_snapshot || '-' }}</strong>
                </div>
              </div>
            </div>

            <div class="overview-section">
              <h3>关键指标</h3>
              <div class="metric-grid">
                <div>
                  <span>软件包</span><strong>{{ repository.package_count ?? packagePagination.total }}</strong>
                </div>
                <div>
                  <span>当前内容大小</span><strong>{{ formatBytes(repository.logical_bytes || 0) }}</strong>
                </div>
                <div>
                  <span>版本数量</span><strong>{{ repository.revision_count ?? '-' }}</strong>
                </div>
                <div>
                  <span>隔离项</span><strong>{{ quarantinePagination.total }}</strong>
                </div>
              </div>
            </div>

            <details class="overview-section low-frequency-config">
              <summary>低频配置</summary>
              <div class="overview-grid">
                <div>
                  <span>系统/产品</span><strong>{{ repository.system_product }}</strong>
                </div>
                <div>
                  <span>产品版本</span><strong>{{ repository.product_version }}</strong>
                </div>
                <div>
                  <span>仓库类型</span><strong>{{ repositoryTypeLabel(repository.type) }}</strong>
                </div>
                <div>
                  <span>架构</span><strong>{{ architectureLabel(repository.architecture) }}</strong>
                </div>
                <div>
                  <span>GPG 策略</span><strong>{{ gpgPolicyLabel(repository.gpg_policy) }}</strong>
                </div>
                <div>
                  <span>允许上传</span><strong>{{ repository.allow_upload ? '是' : '否' }}</strong>
                </div>
                <div class="wide">
                  <span>上游地址</span><strong class="mono wrap">{{ repository.upstream_url || '-' }}</strong>
                </div>
                <div class="wide">
                  <span>存储位置</span><strong class="mono wrap">{{ repository.storage_location }}</strong>
                </div>
                <div>
                  <span>创建人</span><strong>{{ repository.creator }}</strong>
                </div>
                <div>
                  <span>更新时间</span><strong>{{ formatTimestamp(repository.updated_at) }}</strong>
                </div>
                <div class="wide">
                  <span>描述</span><strong>{{ repository.description || '-' }}</strong>
                </div>
              </div>
            </details>

            <repository-sync-schedule-panel
              v-if="repository.upstream_url"
              :repository-id="repository.id"
              @updated="refreshAll"
            />
          </section>

          <section v-else-if="activeTab === 'packages'" class="data-section content-workspace">
            <div class="workspace-switcher">
              <t-radio-group v-model="packageView" variant="default-filled">
                <t-radio-button value="list">软件包清单</t-radio-button>
                <t-radio-button value="quarantine">
                  <t-badge :count="quarantinePagination.total" :max-count="99" :offset="[8, -2]">隔离区</t-badge>
                </t-radio-button>
              </t-radio-group>
              <t-space>
                <span>{{ packagePagination.total }} 个可用包 · {{ quarantinePagination.total }} 个隔离项</span>
                <t-button v-if="repository.allow_upload" theme="primary" @click="openUpload">
                  <template #icon><cloud-upload-icon /></template>
                  上传软件包
                </t-button>
              </t-space>
            </div>

            <div v-if="packageView === 'list'" class="package-panel">
              <repository-filter-bar :loading="packagesLoading" @submit="searchPackages" @reset="resetPackageFilters">
                <t-form layout="inline" :label-width="0" @submit="searchPackages">
                  <button type="submit" hidden aria-hidden="true" tabindex="-1" />
                  <t-form-item name="package_name">
                    <t-input-adornment prepend="软件包：">
                      <t-input v-model="packageKeyword" placeholder="按包名查询" clearable />
                    </t-input-adornment>
                  </t-form-item>
                  <t-form-item name="package_architecture">
                    <t-input-adornment prepend="架构：">
                      <t-select
                        v-model="packageArchitectureFilter"
                        :options="packageArchitectureOptions"
                        placeholder="请选择架构"
                        clearable
                      />
                    </t-input-adornment>
                  </t-form-item>
                  <t-form-item name="package_signature">
                    <t-input-adornment prepend="签名状态：">
                      <t-select
                        v-model="packageSignatureFilter"
                        :options="packageSignatureOptions"
                        placeholder="请选择签名状态"
                        :disabled="showUnsignedOnly"
                        clearable
                      />
                    </t-input-adornment>
                  </t-form-item>
                  <t-form-item name="unsigned_only">
                    <t-input-adornment prepend="签名范围：">
                      <t-checkbox v-model="showUnsignedOnly">只看未签名</t-checkbox>
                    </t-input-adornment>
                  </t-form-item>
                </t-form>
              </repository-filter-bar>
              <div class="section-tools package-actions">
                <t-button
                  theme="primary"
                  variant="outline"
                  :disabled="selectedPackageKeys.length === 0 || !repository.active_revision_id"
                  @click="openPackageInstall"
                >
                  <template #icon><play-circle-icon /></template>
                  安装到节点<span v-if="selectedPackageKeys.length">（{{ selectedPackageKeys.length }}）</span>
                </t-button>
                <t-button
                  theme="danger"
                  variant="outline"
                  :disabled="selectedPackageKeys.length === 0"
                  @click="openBatchDeletePackages"
                >
                  <template #icon><delete-icon /></template>
                  批量删除<span v-if="selectedPackageKeys.length">（{{ selectedPackageKeys.length }}）</span>
                </t-button>
              </div>
              <t-table
                row-key="id"
                hover
                stripe
                :loading="packagesLoading"
                :data="filteredPackages"
                :columns="packageColumns"
                :selected-row-keys="selectedPackageKeys"
                @select-change="packageSelectionChanged"
              >
                <template #name="{ row }">
                  <t-tooltip :content="`${row.file_name}\nSHA-256: ${row.sha256}`">
                    <strong>{{ row.name }}</strong>
                  </t-tooltip>
                </template>
                <template #version="{ row }">{{ packageVersion(row) }}</template>
                <template #sha256="{ row }">
                  <t-tooltip :content="row.sha256"
                    ><code class="package-digest">{{ shortDigest(row.sha256, 8) }}</code></t-tooltip
                  >
                </template>
                <template #signature="{ row }">
                  <t-tooltip :content="packageSignatureDetail(row)">
                    <t-tag :theme="packageSignaturePresentation(row).theme" variant="light">
                      {{ packageSignaturePresentation(row).label }}
                    </t-tag>
                  </t-tooltip>
                </template>
                <template #revision_id="{ row }">
                  <t-tooltip :content="row.revision_id">
                    <span class="mono">{{ shortDigest(row.revision_id, 8) }}</span>
                  </t-tooltip>
                </template>
                <template #size_bytes="{ row }">{{ formatBytes(row.size_bytes) }}</template>
                <template #source="{ row }"
                  ><span :title="row.source">{{ packageSourceLabel(row.source) }}</span></template
                >
                <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
                <template #op="{ row }">
                  <t-tooltip content="从新仓库版本中删除">
                    <t-button
                      shape="square"
                      variant="text"
                      theme="danger"
                      aria-label="删除软件包"
                      @click="openDeletePackage(row)"
                    >
                      <delete-icon />
                    </t-button>
                  </t-tooltip>
                </template>
              </t-table>
              <div class="pagination-row">
                <t-pagination
                  v-model="packagePagination.current"
                  v-model:page-size="packagePagination.pageSize"
                  :total="packagePagination.total"
                  @change="packagePageChanged"
                />
              </div>
            </div>

            <div v-else class="quarantine-panel">
              <t-table
                row-key="id"
                hover
                stripe
                :loading="quarantineLoading"
                :data="quarantine"
                :columns="quarantineColumns"
              >
                <template #reason="{ row }">
                  <div class="reason-cell">
                    <t-tag theme="danger" variant="light">{{ row.reason_code }}</t-tag>
                    <span>{{ quarantineReasonText(row) }}</span>
                  </div>
                </template>
                <template #size_bytes="{ row }">{{ formatBytes(row.size_bytes) }}</template>
                <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
              </t-table>
              <div class="pagination-row">
                <t-pagination
                  v-model="quarantinePagination.current"
                  v-model:page-size="quarantinePagination.pageSize"
                  :total="quarantinePagination.total"
                  @change="quarantinePageChanged"
                />
              </div>
            </div>
          </section>

          <section v-else-if="activeTab === 'tasks'" class="data-section">
            <t-table row-key="id" hover stripe :loading="tasksLoading" :data="tasks" :columns="taskColumns">
              <template #type="{ row }">{{ taskTypeLabel(row.type) }}</template>
              <template #status="{ row }">
                <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
              </template>
              <template #progress_percent="{ row }">
                <t-progress :percentage="row.progress_percent || 0" size="small" />
              </template>
              <template #current_step="{ row }">
                <span :title="row.current_step">{{ repositoryTaskStepLabel(row.current_step) }}</span>
              </template>
              <template #revision_id="{ row }">
                <t-tooltip :content="row.revision_id || '该任务尚未生成仓库版本'">
                  <span v-if="row.revision_id" class="mono">版本 {{ shortDigest(row.revision_id, 8) }}</span>
                  <span v-else class="empty-value">-</span>
                </t-tooltip>
              </template>
              <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
              <template #diagnosis="{ row }">
                <t-tag v-if="row.diagnosis" theme="warning" variant="light">
                  {{ diagnosisCategoryLabel(row.diagnosis.failure_category) }}
                </t-tag>
                <span v-else>-</span>
              </template>
              <template #op="{ row }">
                <t-space size="small">
                  <t-tooltip content="任务详情">
                    <t-button shape="square" variant="text" aria-label="任务详情" @click="showTask(row)"
                      ><browse-icon
                    /></t-button>
                  </t-tooltip>
                  <t-tooltip v-if="canCancelTask(row)" content="取消任务">
                    <t-button shape="square" variant="text" aria-label="取消任务" @click="cancelTask(row)"
                      ><stop-circle-icon
                    /></t-button>
                  </t-tooltip>
                  <t-tooltip v-if="canRetryTask(row)" content="重试任务">
                    <t-button shape="square" variant="text" aria-label="重试任务" @click="retryTask(row)"
                      ><rollback-icon
                    /></t-button>
                  </t-tooltip>
                </t-space>
              </template>
            </t-table>
            <div class="pagination-row">
              <t-pagination
                v-model="taskPagination.current"
                v-model:page-size="taskPagination.pageSize"
                :total="taskPagination.total"
                @change="taskPageChanged"
              />
            </div>
          </section>

          <section v-else-if="activeTab === 'publish'" class="publication-workspace">
            <repository-distribution :repository="repository" @task-created="distributionTaskCreated" />
          </section>

          <section v-else-if="activeTab === 'security'" class="security-workspace">
            <div class="workspace-switcher">
              <t-radio-group v-model="configView" variant="default-filled">
                <t-radio-button value="repo">Repo 配置</t-radio-button>
                <t-radio-button value="gpg">GPG 公钥与策略</t-radio-button>
              </t-radio-group>
              <span>客户端配置与 GPG 策略在同一工作区维护</span>
            </div>

            <div v-if="configView === 'repo'" class="config-section">
              <div class="config-toolbar">
                <t-radio-group v-model="immutableConfig" variant="default-filled" @change="generateConfig">
                  <t-radio-button :value="false">当前发布版本</t-radio-button>
                  <t-radio-button :value="true">固定发布版本</t-radio-button>
                </t-radio-group>
                <t-tooltip content="重新生成">
                  <t-button shape="square" variant="outline" :loading="configLoading" @click="generateConfig">
                    <refresh-icon />
                  </t-button>
                </t-tooltip>
                <t-tooltip content="复制">
                  <t-button
                    shape="square"
                    variant="outline"
                    :disabled="!generatedConfig"
                    aria-label="复制"
                    @click="copyConfig"
                  >
                    <file-copy-icon />
                  </t-button>
                </t-tooltip>
                <t-tooltip content="下载">
                  <t-button
                    shape="square"
                    variant="outline"
                    :disabled="!generatedConfig"
                    aria-label="下载"
                    @click="downloadConfig"
                  >
                    <download-icon />
                  </t-button>
                </t-tooltip>
              </div>
              <div v-if="generatedConfig" class="config-meta">
                <span><b>Repo ID</b>{{ generatedConfig.repo_id }}</span>
                <span><b>Base URL</b>{{ generatedConfig.baseurl }}</span>
                <span><b>发布版本</b>{{ generatedConfig.active_revision_id }}</span>
                <span><b>GPG</b>{{ generatedConfig.gpgcheck ? 'enabled' : 'disabled' }}</span>
              </div>
              <t-loading :loading="configLoading" size="small">
                <pre class="repo-config">{{ generatedConfig?.content || '当前仓库尚未生成可用 Repo 配置' }}</pre>
              </t-loading>
            </div>

            <div v-else class="gpg-workspace">
              <t-alert theme="info">
                当前策略：{{ gpgPolicyLabel(repository.gpg_policy) }}。公钥只用于 RPM 包签名校验，私钥不进入 旧系统。
              </t-alert>
              <repository-gpg-keys :repository="repository" @changed="gpgKeysChanged" />
            </div>
          </section>
        </div>
      </template>
    </t-loading>

    <repository-form
      v-if="repository"
      v-model:visible="editVisible"
      :project-id="String(repository.project_id)"
      :repository="repository"
      @saved="refreshAll"
    />

    <t-drawer v-if="repository" v-model:visible="uploadVisible" header="上传软件包" size="760px" :footer="false">
      <repository-upload :key="repository.id" :repository="repository" @completed="uploadCompleted" />
    </t-drawer>

    <t-dialog
      v-if="repository"
      v-model:visible="syncVisible"
      header="同步上游仓库"
      :confirm-btn="{ content: '开始同步', loading: syncSubmitting }"
      @confirm="syncRepository"
    >
      <p class="sync-upstream">{{ repository.upstream_url }}</p>
      <t-alert v-if="!repository.include_packages.length" theme="warning">
        当前未设置 include
        规则，将同步该上游中符合架构的全部软件包。发行版仓库通常较大，建议先编辑仓库，选择常用包组或填写自定义 include
        规则。
      </t-alert>
      <t-alert v-else theme="info">
        本次仅同步 {{ repository.include_packages.join('、') }}，并应用现有 exclude 规则。
      </t-alert>
    </t-dialog>

    <t-dialog
      v-model:visible="batchDeleteVisible"
      header="删除软件包预览"
      theme="warning"
      width="760px"
      :confirm-btn="{
        content: '确认并创建一个删除任务',
        theme: 'danger',
        loading: batchDeleteSubmitting,
        disabled: !deletionPreview || deletionPreviewLoading,
      }"
      @confirm="confirmBatchDeletePackages"
    >
      <t-alert v-if="deletionPreviewLoading" theme="info">正在仅使用当前不可变仓库版本分析依赖关系。</t-alert>
      <t-alert v-else-if="deletionPreview?.dependency_impact?.length" theme="warning">
        检测到 {{ deletionPreview.dependency_impact.length }} 项仓库内依赖影响，请确认后再删除。
      </t-alert>
      <t-alert v-else theme="success">
        当前不可变仓库版本内未发现其他软件包依赖所选内容。确认后只创建一个任务和一个新仓库版本。
      </t-alert>
      <p v-if="deletionPreview">
        分析发布版本：<code>{{ deletionPreview.revision_id }}</code>
      </p>
      <p>已选择 {{ selectedPackages.length }} 个软件包：</p>
      <ul class="batch-delete-list">
        <li v-for="item in selectedPackages" :key="item.id">
          <code>{{ item.nevra }}</code>
        </li>
      </ul>
      <template v-if="deletionPreview?.dependency_impact?.length">
        <div v-if="directDependencyImpact.length" class="dependency-group">
          <strong>直接影响（{{ directDependencyImpact.length }}）</strong>
          <ul class="batch-delete-list">
            <li v-for="item in directDependencyImpact" :key="`direct:${item.package_nevra}:${item.requires}`">
              <t-tag theme="warning" variant="light">深度 {{ item.depth || 1 }}</t-tag>
              <code>{{ item.package_nevra }}</code> 依赖 <code>{{ item.requires }}</code>
              <span v-if="item.reason">：{{ item.reason }}</span>
            </li>
          </ul>
        </div>
        <div v-if="transitiveDependencyImpact.length" class="dependency-group">
          <strong>传递影响（{{ transitiveDependencyImpact.length }}）</strong>
          <ul class="batch-delete-list">
            <li v-for="item in transitiveDependencyImpact" :key="`transitive:${item.package_nevra}:${item.requires}`">
              <t-tag theme="danger" variant="light">深度 {{ item.depth || 2 }}</t-tag>
              <code>{{ item.package_nevra }}</code> 间接依赖 <code>{{ item.requires }}</code>
              <span v-if="item.reason">：{{ item.reason }}</span>
            </li>
          </ul>
        </div>
      </template>
    </t-dialog>

    <t-dialog
      v-model:visible="aiPreviewVisible"
      header="AI 分析上下文"
      width="720px"
      :confirm-btn="{ content: '开始分析', loading: aiCreating, disabled: aiPreviewLoading || !aiContext }"
      :cancel-btn="{ content: '取消', disabled: aiCreating }"
      :close-btn="!aiCreating"
      :close-on-esc-keydown="!aiCreating"
      :close-on-overlay-click="!aiCreating"
      @confirm="createAIAnalysis"
      @closed="aiPreviewClosed"
    >
      <t-alert v-if="aiError" theme="error">{{ aiError }}</t-alert>
      <t-loading :loading="aiPreviewLoading" size="small">
        <div v-if="aiContext" class="ai-preview">
          <t-alert theme="info">
            发送内容仅包含脱敏后的任务信息、规则诊断和日志摘要；AI 只给出原因、证据与建议，不会执行仓库操作。
          </t-alert>
          <dl>
            <dt>仓库</dt>
            <dd>{{ aiContext.repository_name }}</dd>
            <dt>任务</dt>
            <dd>
              <code>{{ aiContext.task_id }}</code>
            </dd>
            <dt>错误码</dt>
            <dd>
              <code>{{ aiContext.error_code || '-' }}</code>
            </dd>
            <dt>上下文 SHA-256</dt>
            <dd>
              <code>{{ aiContext.context_sha256 }}</code>
            </dd>
          </dl>
          <div class="ai-context-json">
            <span>发送内容预览</span>
            <pre>{{ aiContext.context_json }}</pre>
          </div>
        </div>
      </t-loading>
    </t-dialog>

    <t-drawer
      v-model:visible="taskDrawerVisible"
      class="repository-content-task-drawer"
      header="任务详情"
      size="720px"
      :footer="false"
    >
      <div v-if="selectedTask" class="task-detail">
        <t-alert
          v-if="normalizeTaskStatus(selectedTask.status) === RepositoryTaskStatus.CancelRequested"
          class="wide"
          theme="warning"
        >
          取消请求已提交，Worker 会在当前步骤安全停止。页面每 5
          秒刷新一次；若执行租约过期，控制面会自动回收任务并释放仓库写锁。
        </t-alert>
        <div>
          <span>任务 ID</span><code>{{ selectedTask.id }}</code>
        </div>
        <div>
          <span>类型</span><strong>{{ taskTypeLabel(selectedTask.type) }}</strong>
        </div>
        <div>
          <span>状态</span
          ><t-tag :theme="taskStatusTheme(selectedTask.status)" variant="light">{{
            taskStatusLabel(selectedTask.status)
          }}</t-tag>
        </div>
        <div>
          <span>当前步骤</span
          ><strong :title="selectedTask.current_step">{{ repositoryTaskStepLabel(selectedTask.current_step) }}</strong>
        </div>
        <div>
          <span>发布版本</span>
          <t-tooltip :content="selectedTask.revision_id || '该任务尚未生成仓库版本'">
            <strong>{{ selectedTask.revision_id ? `版本 ${shortDigest(selectedTask.revision_id, 8)}` : '-' }}</strong>
          </t-tooltip>
        </div>
        <div>
          <span>执行节点</span>
          <t-tooltip :content="selectedTask.storage_node_id || '未分配执行节点'">
            <strong>{{ taskStorageNodeName(selectedTask) }}</strong>
          </t-tooltip>
        </div>
        <div>
          <span>容量预检</span><code>{{ selectedTask.preflight_id || '-' }}</code>
        </div>
        <div>
          <span>尝试次数</span><strong>{{ selectedTask.attempt }} / {{ selectedTask.max_attempts }}</strong>
        </div>
        <div>
          <span>带宽限制</span><strong>{{ taskBandwidthLabel(selectedTask.bandwidth_limit_bytes) }}</strong>
        </div>
        <div>
          <span>最大并发下载</span><strong>{{ selectedTask.max_parallel_downloads || '未限制' }}</strong>
        </div>
        <div>
          <span>错误码</span><code>{{ selectedTask.error_code || '-' }}</code>
        </div>
        <div class="wide">
          <span>错误信息</span>
          <pre>{{ selectedTask.error_message || '-' }}</pre>
        </div>
        <div v-if="canAnalyzeTask(selectedTask)" class="task-actions wide">
          <span>辅助分析</span>
          <t-button variant="outline" :loading="aiBusy" @click="openAIAnalysis">
            <template #icon><chat-bubble-smile-icon /></template>
            {{ aiEntryLabel }}
          </t-button>
        </div>
        <t-alert v-if="aiError && !aiPreviewVisible" theme="error">{{ aiError }}</t-alert>
        <repository-ai-analysis-panel
          v-if="taskDrawerVisible && aiAnalysis && aiInstruction"
          :key="aiAnalysis.id"
          ref="aiPanelRef"
          :analysis-id="aiAnalysis.id"
          :session-id="aiAnalysis.session_id"
          :instruction="aiInstruction"
          @state-change="updateAIState"
          @reveal="revealAIAnalysis"
        />
        <section v-if="selectedPreflight" class="preflight-panel">
          <div class="panel-heading">
            <strong>容量预检</strong>
            <t-tag :theme="selectedPreflight.status === 'PASS' ? 'success' : 'danger'" variant="light">
              {{
                selectedPreflight.status === 'PASS'
                  ? '通过'
                  : selectedPreflight.status === 'FAIL'
                    ? '未通过'
                    : selectedPreflight.status
              }}
            </t-tag>
          </div>
          <dl>
            <dt>可用空间</dt>
            <dd>{{ formatBytes(selectedPreflight.free_bytes) }}</dd>
            <dt>要求空间</dt>
            <dd>{{ formatBytes(selectedPreflight.required_free_bytes) }}</dd>
            <dt>可用 inode</dt>
            <dd>{{ selectedPreflight.free_inodes }}</dd>
            <dt>要求 inode</dt>
            <dd>{{ selectedPreflight.required_inodes }}</dd>
            <dt>错误码</dt>
            <dd>
              <code>{{ selectedPreflight.error_code || '-' }}</code>
            </dd>
          </dl>
        </section>
        <section class="task-log-panel">
          <div class="panel-heading">
            <div>
              <strong>任务日志</strong>
              <span v-if="taskLog">{{ formatBytes(taskLog.compressed_bytes) }} · {{ taskLog.line_count }} 行</span>
            </div>
            <t-space v-if="taskLog" size="small">
              <t-tooltip content="复制摘要">
                <t-button shape="square" variant="outline" aria-label="复制日志摘要" @click="copyTaskLogSummary">
                  <file-copy-icon />
                </t-button>
              </t-tooltip>
              <t-tooltip content="下载后端脱敏日志包">
                <t-button
                  shape="square"
                  variant="outline"
                  aria-label="下载后端脱敏日志包"
                  :loading="taskLogDownloading"
                  @click="downloadTaskLog"
                >
                  <download-icon />
                </t-button>
              </t-tooltip>
            </t-space>
          </div>
          <t-loading :loading="taskLogLoading" size="small">
            <pre v-if="taskLog" class="task-log-summary">{{ taskLog.summary }}</pre>
            <t-empty v-else title="任务日志尚未生成或已过期" />
          </t-loading>
        </section>
        <section v-if="selectedTask.diagnosis" class="diagnosis-panel">
          <div class="diagnosis-heading">
            <div>
              <t-tag theme="warning" variant="light">{{
                diagnosisCategoryLabel(selectedTask.diagnosis.failure_category)
              }}</t-tag>
              <strong>失败诊断</strong>
            </div>
            <t-tooltip content="导出诊断报告">
              <t-button shape="square" variant="outline" aria-label="导出诊断报告" @click="downloadTaskDiagnosis">
                <download-icon />
              </t-button>
            </t-tooltip>
          </div>
          <dl>
            <dt>失败步骤</dt>
            <dd>{{ selectedTask.diagnosis.failed_step }}</dd>
            <dt>可能原因</dt>
            <dd>{{ selectedTask.diagnosis.likely_cause }}</dd>
            <dt>处理建议</dt>
            <dd>{{ selectedTask.diagnosis.recommended_action }}</dd>
            <dt>匹配规则</dt>
            <dd>
              <code>{{ selectedTask.diagnosis.rule_id }}</code>
            </dd>
            <dt>生成时间</dt>
            <dd>{{ formatTimestamp(selectedTask.diagnosis.generated_at) }}</dd>
          </dl>
          <div class="diagnosis-evidence">
            <span>证据摘要</span>
            <code v-for="item in selectedTask.diagnosis.evidence" :key="item">{{ item }}</code>
          </div>
        </section>
      </div>
    </t-drawer>
    <repository-package-install
      v-if="repository"
      ref="packageInstallRef"
      :repository="repository"
      @created="packageInstallCreated"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  BrowseIcon,
  ChevronLeftIcon,
  CloudUploadIcon,
  ChatBubbleSmileIcon,
  DeleteIcon,
  DownloadIcon,
  EditIcon,
  FileCopyIcon,
  PlayCircleIcon,
  RefreshIcon,
  RollbackIcon,
  StopCircleIcon,
} from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import RepositoryForm from './components/RepositoryForm.vue';
import RepositoryUpload from './components/RepositoryUpload.vue';
import RepositoryDistribution from './components/RepositoryDistribution.vue';
import RepositoryGpgKeys from './components/RepositoryGPGKeys.vue';
import RepositoryAiAnalysisPanel from './components/RepositoryAIAnalysisPanel.vue';
import RepositoryPackageInstall from './components/RepositoryPackageInstall.vue';
import RepositoryFilterBar from './components/RepositoryFilterBar.vue';
import RepositorySyncSchedulePanel from './components/RepositorySyncSchedulePanel.vue';
import { useRepositoryAnalysis } from './useRepositoryAnalysis';
import {
  QuarantineItem,
  RepositoryConfig,
  RepositoryAIAnalysis,
  RepositoryAIContext,
  RepositoryPackage,
  RepositoryPackageDeletionPreview,
  RepositoryPreflightRecord,
  RepositoryStorageNode,
  RepositoryTask,
  RepositoryTaskLog,
  RepositoryTaskStatus,
  RepositoryTaskType,
  SoftwareRepository,
} from './types';
import {
  architectureLabel,
  downloadRepositoryExport,
  formatBytes,
  formatTimestamp,
  gpgPolicyLabel,
  repositoryStatusTheme,
  repositoryStatusLabel,
  repositoryTaskStepLabel,
  packageSourceLabel,
  repositoryErrorMessage,
  repositoryTaskErrorText,
  repositoryTypeLabel,
  shortDigest,
  storageNodeStatusLabel,
  storageNodeStatusTheme,
  taskStatusLabel,
  taskStatusTheme,
  taskTypeLabel,
} from './utils';

const route = useRoute();
const router = useRouter();
const repositoryId = computed(() => String(route.query.repository_id || ''));
const repository = ref<SoftwareRepository | null>(null);
const primaryStorageNode = ref<RepositoryStorageNode | null>(null);
const loading = ref(false);
const editVisible = ref(false);
const uploadVisible = ref(false);
const syncVisible = ref(false);
const syncSubmitting = ref(false);
const activeTab = ref('overview');
const packageView = ref<'list' | 'quarantine'>('list');
const configView = ref<'repo' | 'gpg'>('repo');
const packages = ref<RepositoryPackage[]>([]);
const quarantine = ref<QuarantineItem[]>([]);
const tasks = ref<RepositoryTask[]>([]);
const packagesLoading = ref(false);
const quarantineLoading = ref(false);
const tasksLoading = ref(false);
const packageKeyword = ref('');
const packageArchitectureFilter = ref('');
const packageSignatureFilter = ref('');
const showUnsignedOnly = ref(false);
const selectedPackageKeys = ref<Array<string | number>>([]);
const packageInstallRef = ref<InstanceType<typeof RepositoryPackageInstall> | null>(null);
const batchDeleteVisible = ref(false);
const batchDeleteSubmitting = ref(false);
const deletionPreviewLoading = ref(false);
const deletionPreview = ref<RepositoryPackageDeletionPreview | null>(null);
const packagePagination = reactive({ current: 1, pageSize: 20, total: 0 });
const quarantinePagination = reactive({ current: 1, pageSize: 20, total: 0 });
const taskPagination = reactive({ current: 1, pageSize: 20, total: 0 });
const taskDrawerVisible = ref(false);
const selectedTask = ref<RepositoryTask | null>(null);
const selectedPreflight = ref<RepositoryPreflightRecord | null>(null);
const taskLog = ref<RepositoryTaskLog | null>(null);
const taskLogLoading = ref(false);
const taskLogDownloading = ref(false);
const immutableConfig = ref(false);
const generatedConfig = ref<RepositoryConfig | null>(null);
const configLoading = ref(false);
const aiPanelRef = ref<InstanceType<typeof RepositoryAiAnalysisPanel> | null>(null);
/** revealAIAnalysis：封装本页面复用的数据转换或交互步骤。 */
function revealAIAnalysis() {
  aiPanelRef.value?.focusAnalysis();
}
const {
  previewVisible: aiPreviewVisible,
  previewLoading: aiPreviewLoading,
  creating: aiCreating,
  context: aiContext,
  analysis: aiAnalysis,
  instruction: aiInstruction,
  error: aiError,
  busy: aiBusy,
  entryLabel: aiEntryLabel,
  open: openAIAnalysis,
  confirm: createAIAnalysis,
  previewClosed: aiPreviewClosed,
  update: updateAIState,
  reset: resetAIAnalysis,
} = useRepositoryAnalysis({
  taskId: computed(() => selectedTask.value?.id || ''),
  visible: taskDrawerVisible,
  /** buildContext：构建当前任务的分析上下文。 */
  buildContext: async (taskId) => {
    const response = await repositoryApi.buildRepositoryAIContext({ task_id: taskId });
    return response as unknown as { context?: RepositoryAIContext };
  },
  /** createAnalysis：创建与当前任务关联的分析会话。 */
  createAnalysis: async (taskId) => {
    const response = await repositoryApi.createRepositoryAIAnalysis({ task_id: taskId });
    return response as unknown as { analysis?: RepositoryAIAnalysis; instruction?: string };
  },
  errorText: repositoryErrorMessage,
  reveal: revealAIAnalysis,
});
let taskPoller: number | undefined;

const packageColumns = [
  { colKey: 'row-select', type: 'multiple', width: 48, fixed: 'left' as const },
  { colKey: 'name', title: '软件包', minWidth: 180, ellipsis: true },
  { colKey: 'version', title: '版本', minWidth: 130, ellipsis: true },
  { colKey: 'release', title: '发行号', minWidth: 130, ellipsis: true },
  { colKey: 'architecture', title: '架构', width: 110 },
  { colKey: 'signature', title: '签名', width: 100 },
  { colKey: 'sha256', title: 'SHA-256', width: 140 },
  { colKey: 'source', title: '来源', width: 110 },
  { colKey: 'revision_id', title: '发布版本', width: 140 },
  { colKey: 'size_bytes', title: '大小', width: 100 },
  { colKey: 'created_at', title: '入库时间', width: 180 },
  { colKey: 'op', title: '操作', width: 80, fixed: 'right' },
];
/** packageSignaturePresentation：封装本页面复用的数据转换或交互步骤。 */
function packageSignaturePresentation(row: RepositoryPackage) {
  const values: Record<string, { label: string; theme: 'default' | 'success' | 'warning' | 'danger' }> = {
    VALID: { label: '有效', theme: 'success' },
    UNSIGNED: { label: '未签名', theme: 'warning' },
    UNAUTHORIZED: { label: '未授权', theme: 'danger' },
    BAD_SIGNATURE: { label: '签名错误', theme: 'danger' },
    UNCHECKED: { label: '未校验', theme: 'default' },
  };
  return values[row.signature_status || 'UNCHECKED'] || values.UNCHECKED;
}

/** packageSignatureDetail：封装本页面复用的数据转换或交互步骤。 */
function packageSignatureDetail(row: RepositoryPackage) {
  const key = row.signer_key_id ? `；签名 Key ID：${row.signer_key_id}` : '';
  return `${row.signature_message || packageSignaturePresentation(row).label}${key}`;
}
const selectedPackages = computed(() => {
  const selected = new Set(selectedPackageKeys.value.map((key) => String(key)));
  return packages.value.filter((item) => selected.has(String(item.id)));
});
const packageArchitectureOptions = computed(() =>
  [...new Set(packages.value.map((item) => item.architecture).filter(Boolean))].map((value) => ({
    label: value,
    value,
  })),
);
const packageSignatureOptions = [
  { label: '有效签名', value: 'VALID' },
  { label: '未签名', value: 'UNSIGNED' },
  { label: '未授权 Key', value: 'UNAUTHORIZED' },
  { label: '签名错误', value: 'BAD_SIGNATURE' },
  { label: '未校验', value: 'UNCHECKED' },
];
const filteredPackages = computed(() => {
  const signature = showUnsignedOnly.value ? 'UNSIGNED' : packageSignatureFilter.value;
  return packages.value.filter(
    (item) =>
      (!packageArchitectureFilter.value || item.architecture === packageArchitectureFilter.value) &&
      (!signature || item.signature_status === signature),
  );
});
const directDependencyImpact = computed(() =>
  (deletionPreview.value?.dependency_impact || []).filter(
    (item) => item.impact_type === 'DIRECT' || (!item.impact_type && Number(item.depth || 1) <= 1),
  ),
);
const transitiveDependencyImpact = computed(() =>
  (deletionPreview.value?.dependency_impact || []).filter(
    (item) => item.impact_type === 'TRANSITIVE' || Number(item.depth || 1) > 1,
  ),
);
const quarantineColumns = [
  { colKey: 'original_name', title: '文件', minWidth: 200, ellipsis: true },
  { colKey: 'detected_nevra', title: '检测 NEVRA', minWidth: 220, ellipsis: true },
  { colKey: 'reason', title: '拒绝原因', minWidth: 300 },
  { colKey: 'size_bytes', title: '大小', width: 100 },
  { colKey: 'created_at', title: '时间', width: 180 },
];

/** quarantineReasonText：封装本页面复用的数据转换或交互步骤。 */
function quarantineReasonText(item: QuarantineItem) {
  return repositoryTaskErrorText({
    error_code: item.reason_code,
    error_message: item.reason_message,
    error_zh_message: item.reason_zh_message,
    error_zh_recommended_action: item.reason_zh_recommended_action,
  });
}
const taskColumns = [
  { colKey: 'type', title: '任务', width: 130 },
  { colKey: 'status', title: '状态', width: 120 },
  { colKey: 'progress_percent', title: '进度', width: 160 },
  { colKey: 'current_step', title: '当前步骤', minWidth: 160, ellipsis: true },
  { colKey: 'revision_id', title: '发布版本', minWidth: 160 },
  { colKey: 'diagnosis', title: '诊断', width: 130 },
  { colKey: 'created_at', title: '创建时间', width: 180 },
  { colKey: 'op', title: '操作', width: 140, fixed: 'right' },
];

/** goBack：封装本页面复用的数据转换或交互步骤。 */
function goBack() {
  router.push({ path: '/repository/list', query: { project_id: route.query.project_id } });
}

/** packageVersion：封装本页面复用的数据转换或交互步骤。 */
function packageVersion(item: RepositoryPackage) {
  const epoch = item.epoch && item.epoch !== '0' ? `${item.epoch}:` : '';
  return `${epoch}${item.version}`;
}

/** taskBandwidthLabel：封装本页面复用的数据转换或交互步骤。 */
function taskBandwidthLabel(value?: string | number) {
  const bytes = Number(value || 0);
  return bytes > 0 ? `${formatBytes(bytes)}/s` : '未限制';
}

/** openUpload：打开操作入口并准备其所需上下文。 */
function openUpload() {
  activeTab.value = 'packages';
  uploadVisible.value = true;
}

/** loadRepository：读取服务端数据并维护当前页面的加载状态。 */
async function loadRepository() {
  if (!repositoryId.value) return;
  loading.value = true;
  try {
    const response: any = await repositoryApi.describeRepository({ repository_id: repositoryId.value });
    repository.value = response?.repository || null;
    if (repository.value?.primary_storage_node_id) {
      const nodeResponse: any = await repositoryApi.describeRepositoryStorageNode({
        storage_node_id: repository.value.primary_storage_node_id,
      });
      primaryStorageNode.value = nodeResponse?.storage_node || null;
    } else {
      primaryStorageNode.value = null;
    }
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载仓库详情失败'));
  } finally {
    loading.value = false;
  }
}

/** loadPackages：读取服务端数据并维护当前页面的加载状态。 */
async function loadPackages() {
  if (!repositoryId.value) return;
  packagesLoading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryPackages({
      repository_id: repositoryId.value,
      ...(repository.value?.active_revision_id ? { revision_id: repository.value.active_revision_id } : {}),
      ...(packageKeyword.value ? { name: packageKeyword.value } : {}),
      page_request: { page_number: packagePagination.current, page_size: packagePagination.pageSize },
    });
    packages.value = response?.packages || [];
    selectedPackageKeys.value = [];
    packagePagination.total = Number(response?.page_response?.count || 0);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载软件包失败'));
  } finally {
    packagesLoading.value = false;
  }
}

/** searchPackages：封装本页面复用的数据转换或交互步骤。 */
function searchPackages() {
  packagePagination.current = 1;
  return loadPackages();
}

/** resetPackageFilters：重置本页面的临时状态。 */
function resetPackageFilters() {
  packageKeyword.value = '';
  packageArchitectureFilter.value = '';
  packageSignatureFilter.value = '';
  showUnsignedOnly.value = false;
  return searchPackages();
}

/** loadQuarantine：读取服务端数据并维护当前页面的加载状态。 */
async function loadQuarantine() {
  if (!repositoryId.value) return;
  quarantineLoading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryQuarantine({
      repository_id: repositoryId.value,
      page_request: { page_number: quarantinePagination.current, page_size: quarantinePagination.pageSize },
    });
    quarantine.value = response?.items || [];
    quarantinePagination.total = Number(response?.page_response?.count || 0);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载隔离区失败'));
  } finally {
    quarantineLoading.value = false;
  }
}

/**
 * 任务状态归一：列表接口返回数字枚举，任务详情接口返回字符串（failed/partial_success），
 * 直接比较数字枚举会让「详情抽屉里的辅助分析/取消提示」永远不出现。
 */
function normalizeTaskStatus(value: unknown): number {
  if (typeof value === 'number') return value;
  const map: Record<string, number> = {
    pending: RepositoryTaskStatus.Pending,
    running: RepositoryTaskStatus.Running,
    cancel_requested: RepositoryTaskStatus.CancelRequested,
    canceled: RepositoryTaskStatus.Canceled,
    cancelled: RepositoryTaskStatus.Canceled,
    success: RepositoryTaskStatus.Success,
    failed: RepositoryTaskStatus.Failed,
    partial_success: RepositoryTaskStatus.PartialSuccess,
  };
  return map[String(value ?? '').toLowerCase()] ?? RepositoryTaskStatus.Unspecified;
}

/** isTaskActive：封装本页面复用的数据转换或交互步骤。 */
function isTaskActive(task: RepositoryTask) {
  return [RepositoryTaskStatus.Pending, RepositoryTaskStatus.Running, RepositoryTaskStatus.CancelRequested].includes(
    normalizeTaskStatus(task.status),
  );
}

/** loadTasks：读取服务端数据并维护当前页面的加载状态。 */
async function loadTasks() {
  if (!repositoryId.value) return;
  tasksLoading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryTasks({
      repository_id: repositoryId.value,
      page_request: { page_number: taskPagination.current, page_size: taskPagination.pageSize },
    });
    tasks.value = response?.tasks || [];
    taskPagination.total = Number(response?.page_response?.count || 0);
    if (selectedTask.value) {
      const refreshed = tasks.value.find((task) => task.id === selectedTask.value?.id);
      if (refreshed) {
        selectedTask.value = refreshed;
      }
    }
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载任务失败'));
  } finally {
    tasksLoading.value = false;
  }
}

/** refreshAll：刷新服务端数据，保留当前操作上下文。 */
async function refreshAll() {
  await loadRepository();
  await Promise.all([loadPackages(), loadQuarantine(), loadTasks()]);
}

/** pollActiveTasks：封装本页面复用的数据转换或交互步骤。 */
async function pollActiveTasks() {
  const activeTaskIds = new Set(tasks.value.filter((task) => isTaskActive(task)).map((task) => task.id));
  if (!activeTaskIds.size) return;
  await loadTasks();
  const mutationCompleted = tasks.value.some(
    (task) => activeTaskIds.has(task.id) && !isTaskActive(task) && Boolean(task.revision_id),
  );
  if (!mutationCompleted) return;
  generatedConfig.value = null;
  await loadRepository();
  await Promise.all([loadPackages(), loadQuarantine()]);
}

/** generateConfig：封装本页面复用的数据转换或交互步骤。 */
async function generateConfig() {
  configLoading.value = true;
  try {
    const response: any = await repositoryApi.generateRepositoryConfig({
      repository_id: repositoryId.value,
      immutable_revision: immutableConfig.value,
    });
    generatedConfig.value = response?.config || null;
  } catch (error: any) {
    generatedConfig.value = null;
    MessagePlugin.error(repositoryErrorMessage(error, '生成 Repo 配置失败'));
  } finally {
    configLoading.value = false;
  }
}

/** tabChanged：封装本页面复用的数据转换或交互步骤。 */
function tabChanged(value: string | number) {
  if (value === 'packages') Promise.all([loadPackages(), loadQuarantine()]);
  if (value === 'tasks') loadTasks();
  if (value === 'security' && configView.value === 'repo') generateConfig();
}

/** distributionTaskCreated：封装本页面复用的数据转换或交互步骤。 */
function distributionTaskCreated() {
  loadTasks();
}

/** gpgKeysChanged：封装本页面复用的数据转换或交互步骤。 */
function gpgKeysChanged() {
  generatedConfig.value = null;
}

/** syncRepository：封装本页面复用的数据转换或交互步骤。 */
async function syncRepository() {
  syncSubmitting.value = true;
  try {
    const response: any = await repositoryApi.syncRepository({ repository_id: repositoryId.value });
    MessagePlugin.success(`同步任务已创建：${response?.task?.id || '-'}`);
    syncVisible.value = false;
    activeTab.value = 'tasks';
    await loadTasks();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '创建同步任务失败'));
  } finally {
    syncSubmitting.value = false;
  }
}

/** packagePageChanged：封装本页面复用的数据转换或交互步骤。 */
function packagePageChanged(value) {
  packagePagination.current = value.current;
  packagePagination.pageSize = value.pageSize;
  loadPackages();
}

/** packageSelectionChanged：封装本页面复用的数据转换或交互步骤。 */
function packageSelectionChanged(keys: Array<string | number>) {
  selectedPackageKeys.value = keys;
}

/** quarantinePageChanged：封装本页面复用的数据转换或交互步骤。 */
function quarantinePageChanged(value) {
  quarantinePagination.current = value.current;
  quarantinePagination.pageSize = value.pageSize;
  loadQuarantine();
}

/** taskPageChanged：封装本页面复用的数据转换或交互步骤。 */
function taskPageChanged(value) {
  taskPagination.current = value.current;
  taskPagination.pageSize = value.pageSize;
  loadTasks();
}

/** openBatchDeletePackages：打开操作入口并准备其所需上下文。 */
async function openBatchDeletePackages() {
  if (!selectedPackages.value.length) return;
  batchDeleteVisible.value = true;
  deletionPreview.value = null;
  deletionPreviewLoading.value = true;
  try {
    const response: any = await repositoryApi.previewRepositoryPackageDeletion({
      repository_id: repositoryId.value,
      nevras: selectedPackages.value.map((item) => item.nevra),
    });
    deletionPreview.value = response?.preview || null;
  } catch (error: any) {
    batchDeleteVisible.value = false;
    MessagePlugin.error(repositoryErrorMessage(error, '依赖分析失败'));
  } finally {
    deletionPreviewLoading.value = false;
  }
}

/** openDeletePackage：打开操作入口并准备其所需上下文。 */
function openDeletePackage(item: RepositoryPackage) {
  selectedPackageKeys.value = [item.id];
  openBatchDeletePackages();
}

/** openPackageInstall：打开操作入口并准备其所需上下文。 */
function openPackageInstall() {
  if (!selectedPackages.value.length) return;
  packageInstallRef.value?.open(selectedPackages.value.map((item) => item.nevra || item.name));
}

/** packageInstallCreated：封装本页面复用的数据转换或交互步骤。 */
async function packageInstallCreated() {
  selectedPackageKeys.value = [];
  activeTab.value = 'tasks';
  await loadTasks();
}

/** confirmBatchDeletePackages：确认已经准备好的操作，并保留后端错误用于排障。 */
async function confirmBatchDeletePackages() {
  if (!deletionPreview.value) return;
  batchDeleteSubmitting.value = true;
  try {
    const response: any = await repositoryApi.confirmRepositoryPackageDeletion({
      preview_id: deletionPreview.value.preview_id,
      preview_digest: deletionPreview.value.preview_digest,
    });
    batchDeleteVisible.value = false;
    selectedPackageKeys.value = [];
    deletionPreview.value = null;
    MessagePlugin.success(`删除任务已创建：${response?.task?.id || '-'}`);
    activeTab.value = 'tasks';
    await loadTasks();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '创建删除任务失败'));
  } finally {
    batchDeleteSubmitting.value = false;
  }
}

/** canCancelTask：封装本页面复用的数据转换或交互步骤。 */
function canCancelTask(task: RepositoryTask) {
  return [RepositoryTaskStatus.Pending, RepositoryTaskStatus.Running].includes(
    normalizeTaskStatus(task.status),
  );
}

/** taskStorageNodeName：封装本页面复用的数据转换或交互步骤。 */
function taskStorageNodeName(task: RepositoryTask) {
  if (primaryStorageNode.value?.id === task.storage_node_id) return primaryStorageNode.value.name;
  return task.storage_node_id ? shortDigest(task.storage_node_id, 8) : '-';
}

/** canRetryTask：封装本页面复用的数据转换或交互步骤。 */
function canRetryTask(task: RepositoryTask) {
  return (
    ![RepositoryTaskType.NodeInstall, RepositoryTaskType.PackageInstall].includes(task.type) &&
    [RepositoryTaskStatus.Failed, RepositoryTaskStatus.Canceled].includes(normalizeTaskStatus(task.status))
  );
}

/** cancelTask：取消当前操作并保留既有生命周期语义。 */
async function cancelTask(task: RepositoryTask) {
  try {
    await repositoryApi.cancelRepositoryTask({ task_id: task.id });
    MessagePlugin.success(
      task.status === RepositoryTaskStatus.Pending ? '任务已取消' : '取消请求已提交，等待 Worker 安全停止',
    );
    await loadTasks();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '取消任务失败'));
  }
}

/** retryTask：封装本页面复用的数据转换或交互步骤。 */
async function retryTask(task: RepositoryTask) {
  try {
    const response: any = await repositoryApi.retryRepositoryTask({ task_id: task.id });
    MessagePlugin.success(`重试任务已创建：${response?.task?.id || '-'}`);
    await loadTasks();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '重试任务失败'));
  }
}

/** loadSelectedTaskPreflight：读取服务端数据并维护当前页面的加载状态。 */
async function loadSelectedTaskPreflight() {
  if (!selectedTask.value?.preflight_id || !selectedTask.value.storage_node_id) return;
  try {
    const response: any = await repositoryApi.listRepositoryPreflightRecords({
      storage_node_id: selectedTask.value.storage_node_id,
      repository_id: selectedTask.value.repository_id,
      page_request: { page_number: 1, page_size: 100 },
    });
    selectedPreflight.value =
      (response?.records || []).find(
        (item: RepositoryPreflightRecord) => item.id === selectedTask.value?.preflight_id,
      ) || null;
  } catch {
    selectedPreflight.value = null;
  }
}

/** loadSelectedTaskLog：读取服务端数据并维护当前页面的加载状态。 */
async function loadSelectedTaskLog() {
  if (!selectedTask.value || canCancelTask(selectedTask.value)) return;
  taskLogLoading.value = true;
  try {
    const response: any = await repositoryApi.describeRepositoryTaskLog({ task_id: selectedTask.value.id });
    taskLog.value = response?.task_log || null;
  } catch {
    taskLog.value = null;
  } finally {
    taskLogLoading.value = false;
  }
}

/** showTask：封装本页面复用的数据转换或交互步骤。 */
async function showTask(task: RepositoryTask) {
  selectedTask.value = task;
  resetAIAnalysis();
  selectedPreflight.value = null;
  taskLog.value = null;
  taskDrawerVisible.value = true;
  try {
    const response: any = await repositoryApi.describeRepositoryTask({ task_id: task.id });
    if (!taskDrawerVisible.value || selectedTask.value?.id !== task.id) return;
    selectedTask.value = response?.task || task;
    await Promise.all([loadSelectedTaskPreflight(), loadSelectedTaskLog()]);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载任务详情失败'));
  }
}

/** copyTaskLogSummary：封装本页面复用的数据转换或交互步骤。 */
async function copyTaskLogSummary() {
  if (!taskLog.value) return;
  try {
    await navigator.clipboard.writeText(taskLog.value.summary);
    MessagePlugin.success('日志摘要已复制');
  } catch {
    MessagePlugin.error('复制日志摘要失败');
  }
}

/** downloadTaskLog：封装本页面复用的数据转换或交互步骤。 */
async function downloadTaskLog() {
  if (!selectedTask.value || !taskLog.value) return;
  taskLogDownloading.value = true;
  try {
    const response: any = await repositoryApi.downloadRepositoryTaskLog({ task_id: selectedTask.value.id });
    const data = response?.data instanceof Blob ? response.data : response;
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    const disposition =
      response?.headers?.['content-disposition'] || response?.headers?.get?.('content-disposition') || '';
    const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    const plainName = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
    try {
      link.download = encodedName
        ? decodeURIComponent(encodedName)
        : plainName || `repository-task-${selectedTask.value.id}-logs.tar.gz`;
    } catch {
      link.download = plainName || `repository-task-${selectedTask.value.id}-logs.tar.gz`;
    }
    link.click();
    URL.revokeObjectURL(url);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '下载任务日志失败'));
  } finally {
    taskLogDownloading.value = false;
  }
}

/** canAnalyzeTask：失败/部分成功才允许发起 AI 辅助分析。 */
function canAnalyzeTask(task: RepositoryTask) {
  const status = normalizeTaskStatus(task.status);
  return [RepositoryTaskStatus.Failed, RepositoryTaskStatus.PartialSuccess].includes(status);
}

/** diagnosisCategoryLabel：封装本页面复用的数据转换或交互步骤。 */
function diagnosisCategoryLabel(value: string) {
  const labels: Record<string, string> = {
    NETWORK: '网络',
    UPSTREAM_HTTP: '上游 HTTP',
    METADATA: '元数据',
    DOWNLOAD: '下载',
    CHECKSUM: '校验和',
    ARCHITECTURE: '架构',
    PACKAGE: '软件包',
    DEPENDENCY: '依赖',
    GPG: 'GPG',
    SECURITY: '安全',
    STORAGE: '存储',
    PUBLICATION: '发布',
    CONFIGURATION: '配置',
    TASK: '任务',
  };
  return labels[value] || value || '-';
}

/** downloadTaskDiagnosis：封装本页面复用的数据转换或交互步骤。 */
async function downloadTaskDiagnosis() {
  if (!selectedTask.value?.diagnosis) return;
  try {
    const response: any = await repositoryApi.exportRepositoryTaskDiagnosis({ task_id: selectedTask.value.id });
    downloadRepositoryExport(response, `repository-diagnosis-${selectedTask.value.id}.json`);
    MessagePlugin.success(`诊断报告已导出，SHA-256：${shortDigest(response.sha256)}`);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '导出诊断报告失败'));
  }
}

/** downloadValidationReport：封装本页面复用的数据转换或交互步骤。 */
async function downloadValidationReport() {
  if (!repositoryId.value) return;
  try {
    const response: any = await repositoryApi.exportRepositoryValidationReport({
      repository_id: repositoryId.value,
    });
    downloadRepositoryExport(response, `repository-validation-${repositoryId.value}.json`);
    MessagePlugin.success(`校验报告已导出，SHA-256：${shortDigest(response.sha256)}`);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '导出校验报告失败'));
  }
}

/** uploadCompleted：封装本页面复用的数据转换或交互步骤。 */
function uploadCompleted() {
  // 单个文件完成后，不得隐藏其余队列或暂停、恢复控件。
  Promise.all([loadTasks(), loadQuarantine()]);
}

/** copyConfig：封装本页面复用的数据转换或交互步骤。 */
async function copyConfig() {
  if (!generatedConfig.value) return;
  try {
    await navigator.clipboard.writeText(generatedConfig.value.content);
    MessagePlugin.success('Repo 配置已复制');
  } catch {
    MessagePlugin.error('复制失败，请使用下载功能');
  }
}

/** downloadConfig：封装本页面复用的数据转换或交互步骤。 */
function downloadConfig() {
  if (!generatedConfig.value) return;
  const blob = new Blob([generatedConfig.value.content], { type: generatedConfig.value.content_type || 'text/plain' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = generatedConfig.value.file_name || '旧系统.repo';
  link.click();
  URL.revokeObjectURL(url);
}

onMounted(async () => {
  await refreshAll();
  taskPoller = window.setInterval(() => {
    pollActiveTasks();
  }, 5000);
});
watch(repositoryId, async (next, previous) => {
  if (!next || next === previous) return;
  activeTab.value = 'overview';
  packageView.value = 'list';
  configView.value = 'repo';
  uploadVisible.value = false;
  selectedTask.value = null;
  resetAIAnalysis();
  generatedConfig.value = null;
  packagePagination.current = 1;
  quarantinePagination.current = 1;
  taskPagination.current = 1;
  await refreshAll();
});
watch(packageView, (value) => {
  if (activeTab.value !== 'packages') return;
  if (value === 'list') loadPackages();
  if (value === 'quarantine') loadQuarantine();
});
watch(configView, (value) => {
  if (activeTab.value === 'security' && value === 'repo') generateConfig();
});
watch(showUnsignedOnly, (value) => {
  if (value) packageSignatureFilter.value = '';
});
onBeforeUnmount(() => {
  if (taskPoller) window.clearInterval(taskPoller);
});
</script>

<style scoped lang="less">
.repository-detail {
  min-width: 0;
  overflow: hidden;
  padding: 24px 32px 32px;
  background: var(--td-bg-color-container);
}

.detail-header,
.title-row,
.title-meta,
.section-tools,
.config-toolbar,
.pagination-row {
  display: flex;
  align-items: center;
}

.detail-header {
  min-height: 52px;
  justify-content: space-between;
  gap: 20px;
}

.title-row {
  min-width: 0;
  gap: 8px;

  h2 {
    margin: 0 0 6px;
    font-size: 20px;
    line-height: 28px;
  }
}

.title-meta {
  flex-wrap: wrap;
  gap: 8px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.detail-tabs {
  margin-top: 20px;
  border-top: 1px solid var(--td-component-stroke);
}

.tab-content {
  padding-top: 24px;
}

.overview-workspace,
.overview-section,
.gpg-workspace {
  display: grid;
  gap: 20px;
}

.overview-section {
  gap: 12px;

  h3 {
    margin: 0;
    font-size: 16px;
  }
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-top: 1px solid var(--td-component-stroke);

  > div:not(.schedule-panel) {
    display: grid;
    grid-template-columns: 120px minmax(0, 1fr);
    gap: 16px;
    padding: 16px 0;
    border-bottom: 1px solid var(--td-component-stroke);
  }

  > div:nth-child(odd):not(.wide) {
    padding-right: 28px;
  }

  span {
    color: var(--td-text-color-secondary);
  }

  .wide {
    grid-column: 1 / -1;
  }
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  overflow: hidden;
  border: 1px solid var(--td-component-stroke);
  background: var(--td-component-stroke);

  > div {
    display: grid;
    gap: 8px;
    padding: 18px;
    background: var(--td-bg-color-container);
  }

  span {
    color: var(--td-text-color-secondary);
  }

  strong {
    font-size: 20px;
  }
}

.low-frequency-config {
  padding-top: 4px;

  summary {
    cursor: pointer;
    color: var(--td-brand-color);
    font-weight: 600;
  }
}

.revision-value {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.empty-value {
  color: var(--td-text-color-placeholder);
}

.sync-upstream {
  overflow-wrap: anywhere;
  color: var(--td-text-color-secondary);
}

.data-section {
  min-width: 0;
}

.content-workspace,
.publication-workspace,
.security-workspace {
  min-width: 0;
}

.workspace-switcher {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--td-component-stroke);

  > span {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.package-panel,
.quarantine-panel,
.config-section {
  min-width: 0;
}

.security-workspace {
  display: grid;
  gap: 20px;
}

.section-tools {
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.package-actions {
  justify-content: flex-end;
}

.batch-delete-list {
  max-height: 240px;
  margin: 14px 0 0;
  padding-left: 22px;
  overflow: auto;

  li + li {
    margin-top: 8px;
  }

  code {
    overflow-wrap: anywhere;
  }
}

.dependency-group {
  margin-top: 16px;
}

.reason-cell {
  display: grid;
  justify-items: start;
  gap: 6px;
}

.pagination-row {
  justify-content: flex-end;
  padding-top: 20px;
}

.config-toolbar {
  flex-wrap: wrap;
  gap: 12px;
}

.config-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 24px;
  margin: 20px 0;

  span {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 12px;
    overflow-wrap: anywhere;
  }
}

.repo-config {
  min-height: 240px;
  margin: 0;
  padding: 16px;
  overflow: auto;
  border: 1px solid var(--td-component-stroke);
  background: var(--td-bg-color-secondarycontainer);
  font:
    13px/1.7 ui-monospace,
    SFMono-Regular,
    Consolas,
    monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-all;
}

.task-detail {
  display: grid;
  gap: 0;

  > div {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    padding: 14px 0;
    border-bottom: 1px solid var(--td-component-stroke);
  }

  span {
    color: var(--td-text-color-secondary);
  }

  code,
  pre {
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  :deep(.t-tag) {
    justify-self: start;
    width: max-content;
    max-width: 100%;
  }
}

.diagnosis-panel {
  margin-top: 20px;
  padding: 18px 0 4px;
  border-top: 2px solid var(--td-warning-color);

  dl {
    display: grid;
    grid-template-columns: 92px minmax(0, 1fr);
    gap: 12px 16px;
    margin: 18px 0;
  }

  dt {
    color: var(--td-text-color-secondary);
  }

  dd {
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
}

.preflight-panel,
.task-log-panel {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--td-component-stroke);
}

.preflight-panel dl {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: 12px 16px;
  margin: 16px 0 0;

  dt {
    color: var(--td-text-color-secondary);
  }

  dd {
    margin: 0;
  }
}

.panel-heading,
.panel-heading > div,
.task-actions {
  display: flex;
  align-items: center;
}

.panel-heading {
  justify-content: space-between;
  gap: 12px;

  > div {
    gap: 10px;
  }

  span {
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.task-actions {
  justify-content: space-between;
}

.task-log-summary {
  max-height: 320px;
  margin: 14px 0 0;
  padding: 14px;
  overflow: auto;
  border: 1px solid var(--td-component-stroke);
  background: var(--td-bg-color-secondarycontainer);
  font:
    12px/1.6 ui-monospace,
    SFMono-Regular,
    Consolas,
    monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.diagnosis-heading,
.diagnosis-heading > div {
  display: flex;
  align-items: center;
  gap: 10px;
}

.diagnosis-heading {
  justify-content: space-between;
}

.diagnosis-evidence {
  display: grid;
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--td-component-stroke);
  background: var(--td-bg-color-secondarycontainer);

  span {
    color: var(--td-text-color-secondary);
  }

  code {
    overflow-wrap: anywhere;
  }
}

.ai-preview {
  display: grid;
  gap: 18px;

  dl {
    display: grid;
    grid-template-columns: 120px minmax(0, 1fr);
    gap: 10px 16px;
    margin: 0;
  }

  dt {
    color: var(--td-text-color-secondary);
  }

  dd {
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
}

.ai-context-json {
  display: grid;
  gap: 8px;

  span {
    color: var(--td-text-color-secondary);
  }

  pre {
    max-height: 320px;
    margin: 0;
    padding: 14px;
    overflow: auto;
    border: 1px solid var(--td-component-stroke);
    background: var(--td-bg-color-secondarycontainer);
    font:
      12px/1.6 ui-monospace,
      SFMono-Regular,
      Consolas,
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}

.package-digest {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
  white-space: nowrap;
}

.wrap {
  overflow-wrap: anywhere;
}

@media (max-width: 900px) {
  :global(.repository-content-task-drawer .t-drawer__content-wrapper) {
    width: 100% !important;
    max-width: 100vw;
  }

  .repository-detail {
    padding: 16px;
  }

  .detail-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .workspace-switcher {
    align-items: flex-start;
    flex-direction: column;
  }

  .detail-tabs,
  .data-section,
  .pagination-row {
    max-width: 100%;
    overflow-x: auto;
  }

  .pagination-row {
    justify-content: flex-start;
  }

  .overview-grid,
  .metric-grid,
  .config-meta {
    grid-template-columns: 1fr;
  }

  .overview-grid .wide {
    grid-column: auto;
  }

  .overview-grid div:nth-child(odd):not(.wide) {
    padding-right: 0;
  }
}
</style>
