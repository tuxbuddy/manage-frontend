<template>
  <t-dialog
    :visible="visible"
    header="安装软件包到节点"
    top="32px"
    width="min(760px, calc(100vw - 32px))"
    :footer="false"
    @update:visible="updateVisible"
    @close="close"
  >
    <div class="install-dialog">
      <t-alert theme="info">
        预览和安装均使用固定的仓库发布版本
        {{ shortDigest(repository.active_revision_id, 8) }}，并禁用执行节点的系统默认源。
      </t-alert>

      <dl class="install-summary">
        <dt>软件仓库</dt>
        <dd>{{ repository.name }}</dd>
        <dt>待安装软件包</dt>
        <dd>{{ packageNames.join('、') }}</dd>
      </dl>

      <template v-if="!preview">
        <div class="section-heading">
          <strong>目标执行节点</strong>
          <span class="target-actions">
            <span>已选择 {{ selectedAgentIDs.length }} 个</span>
            <t-tooltip content="刷新执行节点">
              <t-button
                shape="square"
                variant="text"
                aria-label="刷新执行节点"
                :loading="nodesLoading"
                @click="loadNodes"
              >
                <refresh-icon />
              </t-button>
            </t-tooltip>
          </span>
        </div>
        <div class="target-filters">
          <t-input v-model="nodeQuery" clearable placeholder="按 IP 或 Agent 标识搜索" aria-label="搜索执行节点">
            <template #prefix-icon><search-icon /></template>
          </t-input>
          <span class="online-filter"
            ><t-switch v-model="onlineOnly" size="small" aria-label="仅看在线节点" />仅看在线</span
          >
        </div>
        <t-alert v-if="nodesError" theme="error">{{ nodesError }}</t-alert>
        <t-loading :loading="nodesLoading" size="small">
          <t-checkbox-group v-model="selectedAgentIDs" class="target-list" aria-label="执行节点选择">
            <t-checkbox
              v-for="(node, index) in visibleNodes"
              :key="`${node.agent_id}:${node.ip}:${index}`"
              :value="node.agent_id"
              :disabled="Boolean(targetNodeIssue(node))"
              :title="targetNodeIssue(node) || undefined"
            >
              <span class="target-row">
                <span class="target-label">
                  <strong>{{ node.ip || '未上报 IP' }}</strong>
                  <span class="agent-identity"
                    >Agent 标识：<code>{{ node.agent_id || '未注册' }}</code></span
                  >
                </span>
                <t-tag :theme="targetNodeIssue(node) ? 'default' : 'success'" variant="light">
                  {{ targetNodeIssue(node) || '在线' }}
                </t-tag>
              </span>
            </t-checkbox>
          </t-checkbox-group>
          <t-empty v-if="!nodesLoading && !nodesError && !nodes.length" title="尚无已注册的执行节点" />
          <t-empty v-else-if="!nodesLoading && !nodesError && !visibleNodes.length" title="没有符合筛选条件的节点" />
        </t-loading>
      </template>

      <template v-else>
        <div class="preview-heading">
          <div>
            <strong>事务预览</strong>
            <span>有效至 {{ formatTimestamp(preview.expires_at) }}</span>
          </div>
          <t-tag :theme="preview.status === 'READY' ? 'success' : 'danger'" variant="light">
            {{ preview.status === 'READY' ? '可以安装' : '预览失败' }}
          </t-tag>
        </div>
        <t-table class="preview-table" row-key="agent_id" stripe :data="preview.targets" :columns="targetColumns">
          <template #agent="{ row }">
            <div class="agent-cell">
              <strong>{{ row.ip }}</strong
              ><code>Agent 标识：{{ row.agent_id }}</code>
            </div>
          </template>
          <template #status="{ row }">
            <t-tag :theme="taskStatusTheme(row.status)" variant="light">{{ taskStatusLabel(row.status) }}</t-tag>
          </template>
          <template #selected_packages="{ row }">
            <t-tooltip :content="packageListDetail(row.selected_packages)">
              <span>{{ row.selected_packages?.length || 0 }} 个</span>
            </t-tooltip>
          </template>
          <template #dependency_packages="{ row }">
            <t-tooltip :content="packageListDetail(row.dependency_packages)">
              <span>{{ row.dependency_packages?.length || 0 }} 个</span>
            </t-tooltip>
          </template>
          <template #package_changes="{ row }">
            <div class="change-summary">
              <t-tooltip :content="packageListDetail(row.upgrade_packages)">
                <span>升级 {{ row.upgrade_packages?.length || 0 }}</span>
              </t-tooltip>
              <t-tooltip :content="packageListDetail(row.replacement_packages)">
                <span>替换 {{ row.replacement_packages?.length || 0 }}</span>
              </t-tooltip>
            </div>
          </template>
          <template #space="{ row }">
            <div class="space-summary">
              <span>下载 {{ formatBytes(row.download_bytes || 0) }}</span>
              <span>磁盘 {{ formatSignedBytes(row.disk_change_bytes) }}</span>
            </div>
          </template>
          <template #result="{ row }">
            <div v-if="row.error_code" class="target-error">
              <code>{{ row.error_code }}</code
              ><span>{{ repositoryTaskErrorText(row) }}</span>
            </div>
            <details v-else-if="row.raw_output">
              <summary>查看 DNF 预览输出</summary>
              <pre>{{ row.raw_output }}</pre>
            </details>
            <span v-else>-</span>
          </template>
        </t-table>
      </template>

      <div class="dialog-actions">
        <t-button variant="outline" @click="close">取消</t-button>
        <t-button v-if="preview" variant="outline" :disabled="submitting" @click="resetPreview">重新选择</t-button>
        <t-button
          v-if="!preview"
          theme="primary"
          :loading="submitting"
          :disabled="nodesLoading || Boolean(nodesError) || !selectedAgentIDs.length || !repository.active_revision_id"
          @click="createPreview"
        >
          预览安装
        </t-button>
        <t-button
          v-else
          theme="primary"
          :loading="submitting"
          :disabled="preview.status !== 'READY'"
          @click="confirmInstall"
        >
          确认安装
        </t-button>
      </div>
    </div>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { RefreshIcon, SearchIcon } from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import type { RepositoryDistributionNode, RepositoryPackageInstallPreview, SoftwareRepository } from '../types';
import { filterInstallTargetNodes, retainInstallTargetIDs, targetNodeIssue } from '../target-nodes';
import {
  formatBytes,
  formatTimestamp,
  repositoryErrorMessage,
  repositoryTaskErrorText,
  shortDigest,
  taskStatusLabel,
  taskStatusTheme,
} from '../utils';

const props = defineProps<{ repository: SoftwareRepository }>();
const emit = defineEmits<{ created: [taskId: string] }>();

const visible = ref(false);
const nodesLoading = ref(false);
const submitting = ref(false);
const packageNames = ref<string[]>([]);
const nodes = ref<RepositoryDistributionNode[]>([]);
const selectedAgentIDs = ref<string[]>([]);
const preview = ref<RepositoryPackageInstallPreview | null>(null);
const nodeQuery = ref('');
const onlineOnly = ref(false);
const nodesError = ref('');
const visibleNodes = computed(() => filterInstallTargetNodes(nodes.value, nodeQuery.value, onlineOnly.value));
let nodeRequest = 0;

const targetColumns = [
  { colKey: 'agent', title: '目标节点', width: 190 },
  { colKey: 'status', title: '状态', width: 96 },
  { colKey: 'selected_packages', title: '选中包', width: 82 },
  { colKey: 'dependency_packages', title: '依赖包', width: 82 },
  { colKey: 'package_changes', title: '变更', width: 110 },
  { colKey: 'space', title: '下载/磁盘变化', width: 150 },
  { colKey: 'result', title: 'DNF 事务预览', minWidth: 220 },
];

/** packageListDetail：封装本页面复用的数据转换或交互步骤。 */
function packageListDetail(packages?: string[]) {
  return packages?.length ? packages.join('\n') : '无';
}

/** formatSignedBytes：将领域值转换为页面展示文本。 */
function formatSignedBytes(value?: string | number) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes === 0) return '0 B';
  return `${bytes > 0 ? '+' : '-'}${formatBytes(Math.abs(bytes))}`;
}

/** close：关闭当前操作界面并释放临时状态。 */
function close() {
  if (submitting.value) return;
  nodeRequest += 1;
  nodesLoading.value = false;
  visible.value = false;
}

/** updateVisible：封装本页面复用的数据转换或交互步骤。 */
function updateVisible(value: boolean) {
  if (!value) close();
}

/** resetPreview：重置本页面的临时状态。 */
function resetPreview() {
  preview.value = null;
}

/** loadNodes：读取服务端数据并维护当前页面的加载状态。 */
async function loadNodes() {
  if (nodesLoading.value) return;
  nodeRequest += 1;
  const request = nodeRequest;
  nodesLoading.value = true;
  nodesError.value = '';
  try {
    const response: any = await repositoryApi.listRepositoryDistributionNodes({});
    if (request !== nodeRequest || !visible.value) return;
    nodes.value = response?.nodes || [];
    const retained = retainInstallTargetIDs(selectedAgentIDs.value, nodes.value);
    if (retained.length !== selectedAgentIDs.value.length)
      MessagePlugin.warning('部分已选节点已离线或失效，已移除选择');
    selectedAgentIDs.value = retained;
  } catch (error: any) {
    if (request !== nodeRequest || !visible.value) return;
    nodesError.value = repositoryErrorMessage(error, '加载执行节点失败，请刷新重试');
    nodes.value = [];
    selectedAgentIDs.value = [];
  } finally {
    if (request === nodeRequest) nodesLoading.value = false;
  }
}

/** open：打开操作入口并准备其所需上下文。 */
async function open(values: string[]) {
  packageNames.value = [...new Set(values.filter(Boolean))];
  preview.value = null;
  selectedAgentIDs.value = [];
  nodeQuery.value = '';
  onlineOnly.value = false;
  nodesError.value = '';
  nodes.value = [];
  visible.value = true;
  await loadNodes();
}

/** createPreview：封装本页面复用的数据转换或交互步骤。 */
async function createPreview() {
  if (submitting.value || nodesLoading.value || nodesError.value || !props.repository.active_revision_id) return;
  selectedAgentIDs.value = retainInstallTargetIDs(selectedAgentIDs.value, nodes.value);
  if (!selectedAgentIDs.value.length) return;
  submitting.value = true;
  try {
    const response: any = await repositoryApi.previewRepositoryPackageInstall({
      repository_id: props.repository.id,
      revision_id: props.repository.active_revision_id,
      package_names: packageNames.value,
      target_agent_ids: selectedAgentIDs.value,
      timeout_seconds: 600,
    });
    preview.value = response?.preview || null;
    if (!preview.value) throw new Error('服务端未返回安装预览');
    if (preview.value.status !== 'READY') MessagePlugin.warning('部分目标的 DNF 事务预览失败，不能确认安装');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '生成安装预览失败'));
  } finally {
    submitting.value = false;
  }
}

/** confirmInstall：确认已经准备好的操作，并保留后端错误用于排障。 */
async function confirmInstall() {
  if (!preview.value) return;
  submitting.value = true;
  try {
    const response: any = await repositoryApi.confirmRepositoryPackageInstall({
      preview_id: preview.value.preview_id,
      preview_digest: preview.value.preview_digest,
    });
    const taskID = String(response?.task?.id || '');
    MessagePlugin.success(`软件包安装任务已创建：${taskID || '-'}`);
    visible.value = false;
    emit('created', taskID);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '确认软件包安装失败'));
  } finally {
    submitting.value = false;
  }
}

defineExpose({ open });
</script>

<style scoped>
.install-dialog {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  max-height: calc(100vh - 160px);
  overflow: auto;
}

.preview-table {
  min-width: 0;
  max-width: 100%;
  overflow: auto;
}

.install-summary {
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
  gap: 8px 16px;
  margin: 0;
}

.install-summary dt,
.preview-heading span {
  color: var(--td-text-color-secondary);
}

.install-summary dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.section-heading,
.preview-heading,
.dialog-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.preview-heading > div {
  display: grid;
  gap: 4px;
}

.target-list {
  display: grid;
  gap: 8px;
  max-height: min(320px, 42vh);
  overflow: auto;
}

.target-list :deep(.t-checkbox) {
  display: flex;
  align-items: center;
  min-height: 64px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--td-component-stroke);
  border-radius: 4px;
}

.target-list :deep(.t-checkbox__label) {
  flex: 1;
  min-width: 0;
}

.target-row,
.target-actions,
.online-filter {
  display: flex;
  align-items: center;
  gap: 12px;
}

.target-row {
  justify-content: space-between;
  min-width: 0;
}

.target-label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.target-actions,
.agent-identity {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.target-filters {
  display: flex;
  align-items: center;
  gap: 16px;
}

.target-filters > :first-child {
  flex: 1;
  min-width: 0;
}

.online-filter {
  flex: none;
  white-space: nowrap;
}

.target-label,
.agent-cell,
.target-error,
.change-summary,
.space-summary {
  display: grid;
  gap: 2px;
}

.change-summary,
.space-summary {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.target-label code,
.agent-cell code {
  color: var(--td-text-color-secondary);
}

details summary {
  cursor: pointer;
  color: var(--td-brand-color);
}

pre {
  max-height: 180px;
  overflow: auto;
  margin: 8px 0 0;
  padding: 8px;
  background: var(--td-bg-color-secondarycontainer);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.dialog-actions {
  position: sticky;
  z-index: 1;
  bottom: 0;
  justify-content: flex-end;
  padding-top: 12px;
  background: var(--td-bg-color-container);
}

@media (max-width: 540px) {
  .target-filters {
    flex-wrap: wrap;
  }

  .target-filters > :first-child {
    flex-basis: 100%;
  }

  .install-summary {
    grid-template-columns: 80px minmax(0, 1fr);
  }
}
</style>
