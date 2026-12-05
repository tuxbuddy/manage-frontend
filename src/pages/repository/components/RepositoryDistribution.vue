<!-- eslint-disable vue/no-v-model-argument -->
<template>
  <section class="distribution-section">
    <div class="section-tools">
      <div>
        <strong>不可变发布版本分发</strong>
        <span class="revision-hint">{{ repository.active_revision_id || '尚未发布' }}</span>
      </div>
      <t-space>
        <t-tooltip content="刷新">
          <t-button shape="square" variant="outline" aria-label="刷新分发记录" @click="loadDistributions">
            <refresh-icon />
          </t-button>
        </t-tooltip>
        <t-button theme="primary" :disabled="!repository.active_revision_id" @click="openCreate">
          <template #icon><send-icon /></template>
          创建分发
        </t-button>
      </t-space>
    </div>

    <t-alert v-if="!repository.active_revision_id" theme="warning" message="仓库发布首个版本后才能分发到节点。" />

    <t-table
      class="distribution-table"
      row-key="id"
      hover
      stripe
      :loading="loading"
      :data="distributions"
      :columns="columns"
    >
      <template #status="{ row }">
        <t-tag :theme="statusTheme(row.status)" variant="light">{{ statusLabel(row.status) }}</t-tag>
      </template>
      <template #targets="{ row }">{{ successCount(row) }} / {{ row.targets?.length || 0 }}</template>
      <template #target_nodes="{ row }">
        <div v-if="row.targets?.length" class="target-node-summary">
          <span
            v-for="target in distributionTargetSummary(row.targets).visible"
            :key="target.id"
            :title="target.target_ip || '未记录 IP'"
          >
            {{ target.target_ip || '未记录 IP' }}
          </span>
          <t-popup v-if="row.targets.length > 2" trigger="click" placement="bottom-left">
            <t-button variant="text" size="small" aria-label="查看全部目标节点">
              另 {{ row.targets.length - 2 }} 个
            </t-button>
            <template #content>
              <div class="target-node-popup">
                <div v-for="target in row.targets" :key="target.id">
                  <strong>{{ target.target_ip || '未记录 IP' }}</strong>
                  <t-tag :theme="statusTheme(target.status)" variant="light">{{ statusLabel(target.status) }}</t-tag>
                  <code>Agent 标识：{{ target.agent_id || '-' }}</code>
                </div>
              </div>
            </template>
          </t-popup>
        </div>
        <span v-else>暂无目标记录</span>
      </template>
      <template #revision_id="{ row }"
        ><t-tooltip :content="row.revision_id"
          ><code class="short-value">{{ shortDigest(row.revision_id, 8) }}</code></t-tooltip
        ></template
      >
      <template #manifest_sha256="{ row }"
        ><t-tooltip :content="row.manifest_sha256"
          ><code class="short-value">{{ shortDigest(row.manifest_sha256, 8) }}</code></t-tooltip
        ></template
      >
      <template #created_at="{ row }">{{ formatTimestamp(row.created_at) }}</template>
      <template #op="{ row }">
        <t-tooltip content="逐节点结果">
          <t-button shape="square" variant="text" aria-label="逐节点结果" @click="showDetail(row)">
            <browse-icon />
          </t-button>
        </t-tooltip>
      </template>
    </t-table>
    <div class="pagination-row">
      <t-pagination
        v-model="pagination.current"
        v-model:page-size="pagination.pageSize"
        :total="pagination.total"
        @change="pageChanged"
      />
    </div>

    <t-dialog
      v-model:visible="createVisible"
      header="分发不可变发布版本"
      top="32px"
      width="min(680px, calc(100vw - 32px))"
      :confirm-btn="{ content: '创建分发任务', loading: creating, disabled: selectedIPs.length === 0 || nodesLoading }"
      @confirm="createDistribution"
    >
      <div class="create-summary">
        <span>发布版本</span><code>{{ repository.active_revision_id }}</code> <span>目标目录</span
        ><code>$HOME/.local/share/旧系统/repository-mirrors/&lt;repository-id&gt;</code>
      </div>
      <div class="node-heading">
        <strong>目标节点</strong>
        <span>{{ selectedIPs.length }} 个已选择</span>
      </div>
      <t-alert v-if="nodesError" theme="error" :message="nodesError" />
      <t-alert
        v-if="hasAmbiguousNodes"
        theme="warning"
        message="部分 IP 存在多条注册信息，已禁选。请先在 TMS 确认有效节点。"
      />
      <t-loading :loading="nodesLoading" size="small">
        <t-checkbox-group v-model="selectedIPs" class="node-list">
          <t-checkbox
            v-for="node in nodeChoices"
            :key="node.rowKey"
            :value="node.ip"
            :disabled="Boolean(node.unavailableReason)"
          >
            <span class="node-line">
              <span
                ><b>{{ node.ip }}</b
                ><code>Agent 标识：{{ node.agent_id || '-' }}</code>
                <small v-if="node.unavailableReason && node.unavailableReason !== '节点离线'">{{
                  node.unavailableReason
                }}</small></span
              >
              <t-tag :theme="node.connected ? 'success' : 'default'" variant="light">
                {{ node.connected ? '在线' : '离线' }}
              </t-tag>
            </span>
          </t-checkbox>
        </t-checkbox-group>
        <t-empty v-if="!nodesLoading && !nodesError && nodes.length === 0" title="没有已注册的执行节点" />
      </t-loading>
    </t-dialog>

    <t-drawer v-model:visible="detailVisible" header="节点分发详情" size="720px" :footer="false" :close-btn="true">
      <div v-if="selected" class="distribution-detail">
        <div class="distribution-actions">
          <t-tooltip content="导出分发结果">
            <t-button shape="square" variant="outline" aria-label="导出分发结果" @click="downloadDistributionResult">
              <download-icon />
            </t-button>
          </t-tooltip>
        </div>
        <div class="detail-grid">
          <span>分发记录标识</span><code>{{ selected.id }}</code> <span>仓库任务标识</span
          ><code>{{ selected.repository_task_id }}</code> <span>TMS 执行任务标识</span
          ><code>{{ selected.tms_task_id || '-' }}</code> <span>发布版本</span><code>{{ selected.revision_id }}</code>
          <span>内容清单校验值（SHA-256）</span><code>{{ selected.manifest_sha256 }}</code>
          <span>仓库元数据校验值（SHA-256）</span><code>{{ selected.repomd_sha256 }}</code>
        </div>
        <t-alert
          v-if="selected.error_message"
          :theme="selected.status === 'PARTIAL_SUCCESS' ? 'warning' : 'error'"
          :message="`${selected.error_code}: ${selected.error_message}`"
        />
        <div v-for="target in selected.targets" :key="target.id" class="target-result">
          <div class="target-heading">
            <div>
              <strong>{{ target.target_ip }}</strong
              ><code>Agent 标识：{{ target.agent_id || '-' }}</code>
            </div>
            <t-tag :theme="statusTheme(target.status)" variant="light">{{ statusLabel(target.status) }}</t-tag>
          </div>
          <div class="target-meta">
            <span>退出码：{{ distributionTargetExitCode(target) }}</span>
            <span>执行次数：{{ target.attempt_count }}</span>
            <span>完成时间：{{ formatTimestamp(target.finished_at) }}</span>
          </div>
          <pre>{{ target.output || target.error_message || '等待执行节点返回结果' }}</pre>
        </div>
      </div>
    </t-drawer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BrowseIcon, DownloadIcon, RefreshIcon, SendIcon } from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import type { RepositoryDistribution, RepositoryDistributionNode, SoftwareRepository } from '../types';
import { downloadRepositoryExport, formatTimestamp, repositoryErrorMessage, shortDigest } from '../utils';
import { distributionNodeChoices, distributionTargetExitCode, distributionTargetSummary } from '../distribution-view';

const props = defineProps<{ repository: SoftwareRepository }>();
const emit = defineEmits<{ (event: 'task-created'): void }>();
const loading = ref(false);
const nodesLoading = ref(false);
const creating = ref(false);
const createVisible = ref(false);
const detailVisible = ref(false);
const distributions = ref<RepositoryDistribution[]>([]);
const nodes = ref<RepositoryDistributionNode[]>([]);
const nodesError = ref('');
const nodeChoices = computed(() => distributionNodeChoices(nodes.value));
const hasAmbiguousNodes = computed(() =>
  nodeChoices.value.some((node) => node.unavailableReason.includes('多条注册信息')),
);
const selectedIPs = ref<string[]>([]);
const selected = ref<RepositoryDistribution | null>(null);
const pagination = reactive({ current: 1, pageSize: 20, total: 0 });
let poller: number | undefined;

const columns = [
  { colKey: 'status', title: '状态', width: 88 },
  { colKey: 'revision_id', title: '发布版本', width: 128 },
  { colKey: 'target_nodes', title: '目标节点', width: 280 },
  { colKey: 'manifest_sha256', title: '清单指纹', width: 128 },
  { colKey: 'targets', title: '成功/总数', width: 100 },
  { colKey: 'requested_by', title: '创建人', width: 88 },
  { colKey: 'created_at', title: '创建时间', width: 176 },
  { colKey: 'op', title: '操作', width: 64, fixed: 'right' },
];

/** statusTheme：封装本页面复用的数据转换或交互步骤。 */
function statusTheme(status: string) {
  if (status === 'SUCCESS') return 'success';
  if (status === 'PARTIAL_SUCCESS') return 'warning';
  if (['FAILED', 'TIMEOUT'].includes(status)) return 'danger';
  if (status === 'CANCELED') return 'default';
  return 'primary';
}

/** statusLabel：封装本页面复用的数据转换或交互步骤。 */
function statusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: '等待中',
    DISPATCHING: '下发中',
    RUNNING: '执行中',
    SUCCESS: '成功',
    PARTIAL_SUCCESS: '部分成功',
    FAILED: '失败',
    TIMEOUT: '超时',
    CANCELED: '已取消',
  };
  return labels[status] || `未知状态（${status || '-'}）`;
}

/** successCount：封装本页面复用的数据转换或交互步骤。 */
function successCount(value: RepositoryDistribution) {
  return (value.targets || []).filter((target) => target.status === 'SUCCESS').length;
}

/** loadDistributions：读取服务端数据并维护当前页面的加载状态。 */
async function loadDistributions() {
  loading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryDistributions({
      repository_id: props.repository.id,
      page_request: { page_number: pagination.current, page_size: pagination.pageSize },
    });
    distributions.value = response?.distributions || [];
    pagination.total = Number(response?.page_response?.count || 0);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载节点分发记录失败'));
  } finally {
    loading.value = false;
  }
}

/** openCreate：打开操作入口并准备其所需上下文。 */
async function openCreate() {
  createVisible.value = true;
  selectedIPs.value = [];
  nodesError.value = '';
  nodesLoading.value = true;
  try {
    const response: any = await repositoryApi.listRepositoryDistributionNodes({});
    nodes.value = response?.nodes || [];
  } catch (error: any) {
    nodes.value = [];
    nodesError.value = repositoryErrorMessage(error, '加载执行节点失败，请关闭后重试');
  } finally {
    nodesLoading.value = false;
  }
}

/** createDistribution：封装本页面复用的数据转换或交互步骤。 */
async function createDistribution() {
  if (!props.repository.active_revision_id || selectedIPs.value.length === 0) return;
  if (selectedIPs.value.some((ip) => !nodeChoices.value.some((node) => node.ip === ip && !node.unavailableReason))) {
    MessagePlugin.warning('所选节点已离线或注册信息存在歧义，请重新选择');
    return;
  }
  creating.value = true;
  try {
    const response: any = await repositoryApi.createRepositoryDistribution({
      repository_id: props.repository.id,
      revision_id: props.repository.active_revision_id,
      target_ips: selectedIPs.value,
      timeout_seconds: 600,
    });
    MessagePlugin.success(`分发任务已创建：${response?.task?.id || '-'}`);
    createVisible.value = false;
    emit('task-created');
    await loadDistributions();
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '创建节点分发失败'));
  } finally {
    creating.value = false;
  }
}

/** showDetail：封装本页面复用的数据转换或交互步骤。 */
async function showDetail(value: RepositoryDistribution) {
  selected.value = value;
  detailVisible.value = true;
  try {
    const response: any = await repositoryApi.describeRepositoryDistribution({ distribution_id: value.id });
    selected.value = response?.distribution || value;
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '加载分发详情失败'));
  }
}

/** downloadDistributionResult：封装本页面复用的数据转换或交互步骤。 */
async function downloadDistributionResult() {
  if (!selected.value) return;
  try {
    const response: any = await repositoryApi.exportRepositoryDistributionResult({
      distribution_id: selected.value.id,
    });
    downloadRepositoryExport(response, `repository-distribution-${selected.value.id}.json`);
    MessagePlugin.success(`分发结果已导出，SHA-256：${shortDigest(response.sha256)}`);
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '导出分发结果失败'));
  }
}

/** pageChanged：封装本页面复用的数据转换或交互步骤。 */
function pageChanged(value) {
  pagination.current = value.current;
  pagination.pageSize = value.pageSize;
  loadDistributions();
}

onMounted(() => {
  loadDistributions();
  poller = window.setInterval(() => {
    if (distributions.value.some((item) => ['PENDING', 'RUNNING'].includes(item.status))) loadDistributions();
  }, 5000);
});
onBeforeUnmount(() => {
  if (poller) window.clearInterval(poller);
});
</script>

<style scoped lang="less">
.distribution-section {
  min-width: 0;
}
.section-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.section-tools > div:first-child {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
}
.revision-hint {
  color: var(--td-text-color-secondary);
  font-family: monospace;
  overflow-wrap: anywhere;
}
.target-node-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  min-width: 0;
}
.target-node-summary > span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.target-node-summary :deep(.t-button) {
  flex: none;
}
.target-node-popup {
  display: grid;
  gap: 12px;
  max-width: min(360px, calc(100vw - 48px));
  max-height: 280px;
  padding: 8px;
  overflow: auto;
}
.short-value {
  white-space: nowrap;
}
.target-node-popup > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 12px;
}
.target-node-popup code {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  color: var(--td-text-color-secondary);
}
.pagination-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
.create-summary,
.detail-grid {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr);
  gap: 10px 14px;
}
.create-summary code,
.detail-grid code {
  overflow-wrap: anywhere;
}
.node-heading {
  display: flex;
  justify-content: space-between;
  margin: 20px 0 10px;
}
.node-heading span {
  color: var(--td-text-color-secondary);
}
.node-list {
  display: grid;
  gap: 8px;
  max-height: 330px;
  overflow: auto;
}
.node-list :deep(.t-checkbox) {
  width: 100%;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--td-component-border);
  box-sizing: border-box;
}
.node-list :deep(.t-checkbox__label) {
  flex: 1;
  min-width: 0;
}
.node-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.node-line > span {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.node-line code,
.node-line small {
  overflow-wrap: anywhere;
}
.node-line small {
  color: var(--td-text-color-secondary);
}
.distribution-detail {
  display: grid;
  gap: 18px;
}
:deep(.t-drawer__content-wrapper) {
  max-width: 100vw;
}
.distribution-actions {
  display: flex;
  justify-content: flex-end;
}
.target-result {
  border-top: 1px solid var(--td-component-stroke);
  padding-top: 14px;
}
.target-heading,
.target-heading > div,
.target-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
.target-heading {
  justify-content: space-between;
}
.target-meta {
  margin: 8px 0;
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
.target-result pre {
  max-height: 240px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  background: var(--td-bg-color-secondarycontainer);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}

@media (max-width: 640px) {
  .detail-grid,
  .create-summary {
    grid-template-columns: minmax(0, 1fr);
    gap: 5px;
  }

  .detail-grid > span:not(:first-child),
  .create-summary > span:not(:first-child) {
    margin-top: 8px;
  }

  .target-heading,
  .target-heading > div,
  .target-meta {
    align-items: flex-start;
    flex-wrap: wrap;
  }
}
</style>
