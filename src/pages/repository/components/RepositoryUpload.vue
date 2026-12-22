<template>
  <div class="upload-panel">
    <input
      ref="fileInput"
      class="native-file-input"
      type="file"
      multiple
      accept=".rpm,.tar.gz,application/x-rpm,application/gzip"
      @change="selectFiles"
    />

    <div class="upload-toolbar">
      <div class="upload-actions">
        <t-button variant="outline" @click="chooseFiles">
          <template #icon><file-icon /></template>
          选择 RPM 或 tar.gz
        </t-button>
        <t-button theme="primary" :disabled="!hasStartableItems" @click="startAll">
          <template #icon><cloud-upload-icon /></template>
          上传队列
        </t-button>
        <t-button variant="text" :disabled="!hasFinishedItems" @click="clearFinished">清除已结束</t-button>
      </div>
      <span class="concurrency-label">并发 {{ activeUploadCount }}/{{ MAX_CONCURRENT_UPLOADS }}</span>
    </div>

    <div v-if="queue.length" class="overall-progress">
      <div class="overall-progress__header">
        <strong>总体进度</strong>
        <span>{{ formatBytes(overall.uploadedBytes) }} / {{ formatBytes(overall.totalBytes) }}</span>
      </div>
      <t-progress :percentage="overall.percentage" :label="true" />
    </div>

    <t-alert
      v-if="restoredSessionCount"
      class="restore-alert"
      theme="info"
      :message="`已恢复 ${restoredSessionCount} 个上传 Session；重新选择同一文件后将仅补传缺失分片。`"
      close
      @close="restoredSessionCount = 0"
    />

    <t-table
      v-if="queue.length"
      row-key="key"
      table-layout="fixed"
      :columns="columns"
      :data="queue"
      :pagination="null"
      class="upload-table"
    >
      <template #file="{ row }">
        <div class="file-cell">
          <strong :title="row.fileName">{{ row.fileName }}</strong>
          <span>{{ formatBytes(row.totalBytes) }}</span>
          <span v-if="row.restored && !row.file" class="reselect-hint">需要重新选择本地文件</span>
        </div>
      </template>
      <template #status="{ row }">
        <t-tag :theme="queueStatusTheme(row.status)" variant="light">{{ queueStatusLabel(row.status) }}</t-tag>
        <div v-if="row.errorMessage" class="row-error" :title="row.errorMessage">{{ row.errorMessage }}</div>
      </template>
      <template #progress="{ row }">
        <div class="file-progress">
          <t-progress :percentage="itemProgress(row)" size="small" :label="true" />
          <span>{{ formatBytes(row.uploadedBytes) }} / {{ formatBytes(row.totalBytes) }}</span>
        </div>
      </template>
      <template #result="{ row }">
        <code v-if="row.sha256" :title="row.sha256">{{ shortDigest(row.sha256) }}</code>
        <span v-else-if="row.taskId" :title="row.taskId">任务 {{ shortDigest(row.taskId) }}</span>
        <span v-else>-</span>
      </template>
      <template #operation="{ row }">
        <div class="row-actions">
          <t-button v-if="canStartItem(row)" size="small" variant="text" :disabled="!row.file" @click="startItem(row)">
            {{ row.status === 'FAILED' ? '重试' : row.status === 'PAUSED' ? '继续' : '开始' }}
          </t-button>
          <t-button
            v-if="row.status === 'UPLOADING' || row.status === 'QUEUED'"
            size="small"
            variant="text"
            @click="pauseItem(row)"
          >
            暂停
          </t-button>
          <t-button v-if="canCancelItem(row)" size="small" theme="danger" variant="text" @click="cancelItem(row)">
            取消
          </t-button>
        </div>
      </template>
    </t-table>

    <t-empty v-else description="尚未选择上传文件" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { CloudUploadIcon, FileIcon } from 'tdesign-icons-vue-next';
import { repositoryApi } from '@/service';
import type {
  RepositoryUploadChunk,
  RepositoryUploadQueueItem,
  RepositoryUploadQueueStatus,
  RepositoryUploadSession,
  SoftwareRepository,
} from '../types';
import { missingIndexes, uploadLayout } from '@/utils/uploadChunks';
import {
  prepareUploadChunk,
  calculateUploadFingerprint,
  isSupportedRepositoryFile,
  overallUploadProgress,
  parsePersistedUploadQueue,
  queueStatusFromServer,
  serializeUploadQueue,
  uploadChunkMatchesFile,
  uploadedBytesFromChunks,
  uploadProgress,
} from '../upload';
import { formatBytes, repositoryErrorMessage, shortDigest } from '../utils';

const CHUNK_SIZE = 4 * 1024 * 1024;
const MAX_CONCURRENT_UPLOADS = 2;

const props = defineProps<{ repository: SoftwareRepository }>();
const emit = defineEmits<{
  (event: 'completed', taskId: string): void;
}>();

const columns = [
  { colKey: 'file', title: '文件', width: 250 },
  { colKey: 'status', title: '状态', width: 160 },
  { colKey: 'progress', title: '进度', width: 260 },
  { colKey: 'result', title: '校验/任务', width: 150 },
  { colKey: 'operation', title: '操作', width: 150, fixed: 'right' },
];

const fileInput = ref<HTMLInputElement>();
const queue = ref<RepositoryUploadQueueItem[]>([]);
const schedulerRunning = ref(false);
const restoring = ref(false);
const restoredSessionCount = ref(0);

/** canStartItem：封装本页面复用的数据转换或交互步骤。 */
function canStartItem(item: RepositoryUploadQueueItem) {
  return ['QUEUED', 'PAUSED', 'FAILED'].includes(item.status);
}

/** canCancelItem：封装本页面复用的数据转换或交互步骤。 */
function canCancelItem(item: RepositoryUploadQueueItem) {
  return !['COMPLETED', 'CANCELLED'].includes(item.status);
}

/** itemProgress：封装本页面复用的数据转换或交互步骤。 */
function itemProgress(item: RepositoryUploadQueueItem) {
  return uploadProgress(item.uploadedBytes, item.totalBytes);
}

/** queueStatusLabel：封装本页面复用的数据转换或交互步骤。 */
function queueStatusLabel(status: RepositoryUploadQueueStatus) {
  return {
    QUEUED: '排队中',
    UPLOADING: '上传中',
    PAUSED: '已暂停',
    COMPLETED: '已完成',
    FAILED: '失败',
    CANCELLED: '已取消',
  }[status];
}

/** queueStatusTheme：封装本页面复用的数据转换或交互步骤。 */
function queueStatusTheme(status: RepositoryUploadQueueStatus) {
  if (status === 'COMPLETED') return 'success';
  if (status === 'FAILED') return 'danger';
  if (status === 'PAUSED') return 'warning';
  if (status === 'UPLOADING') return 'primary';
  return 'default';
}

/** isNetworkInterruption：封装本页面复用的数据转换或交互步骤。 */
function isNetworkInterruption(error: any) {
  const code = String(error?.code || '').toUpperCase();
  const message = String(error?.message || error?.msg || '').toLowerCase();
  return (
    error?.name === 'TypeError' ||
    ['ECONNABORTED', 'ERR_NETWORK', 'ETIMEDOUT'].includes(code) ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('failed to fetch')
  );
}

const storageKey = computed(() => `旧系统:repository-upload-sessions:${props.repository.id}`);
const overall = computed(() => overallUploadProgress(queue.value));
const activeUploadCount = computed(() => queue.value.filter((item) => item.status === 'UPLOADING').length);
const hasStartableItems = computed(() => queue.value.some((item) => canStartItem(item) && item.file));
const hasFinishedItems = computed(() => queue.value.some((item) => ['COMPLETED', 'CANCELLED'].includes(item.status)));

/** chooseFiles：封装本页面复用的数据转换或交互步骤。 */
function chooseFiles() {
  if (fileInput.value) fileInput.value.value = '';
  fileInput.value?.click();
}

/** attachFileToQueue：封装本页面复用的数据转换或交互步骤。 */
async function attachFileToQueue(file: File) {
  const fingerprint = await calculateUploadFingerprint(file);
  const existing = queue.value.find((item) => item.fingerprint === fingerprint);
  if (existing) {
    existing.file = file;
    existing.restored = false;
    existing.errorMessage = '';
    if (existing.status === 'CANCELLED') {
      existing.uploadId = '';
      existing.uploadedBytes = 0;
      existing.status = 'QUEUED';
    }
    return;
  }
  queue.value.push({
    key: fingerprint,
    fingerprint,
    fileName: file.name,
    totalBytes: file.size,
    uploadedBytes: 0,
    status: 'QUEUED',
    uploadId: '',
    taskId: '',
    sha256: '',
    errorMessage: '',
    restored: false,
    pauseRequested: false,
    cancelRequested: false,
    file,
  });
}

/** selectFiles：更新当前选择并保持原有选项约束。 */
async function selectFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = Array.from(input.files || []);
  const invalid = selected.filter((file) => !isSupportedRepositoryFile(file.name));
  if (invalid.length) MessagePlugin.error(`已忽略 ${invalid.length} 个非 RPM/tar.gz 文件`);
  input.value = '';
  try {
    await Promise.all(selected.filter((file) => isSupportedRepositoryFile(file.name)).map(attachFileToQueue));
  } catch {
    MessagePlugin.error('无法计算文件恢复指纹');
  }
}

/** prepareItem：封装本页面复用的数据转换或交互步骤。 */
function prepareItem(item: RepositoryUploadQueueItem) {
  item.pauseRequested = false;
  item.cancelRequested = false;
  item.errorMessage = '';
  item.status = 'QUEUED';
}

/** pauseServerSession：封装本页面复用的数据转换或交互步骤。 */
async function pauseServerSession(item: RepositoryUploadQueueItem) {
  if (!item.uploadId) return;
  try {
    await repositoryApi.pauseRepositoryUpload({ upload_id: item.uploadId });
  } catch {
    // 恢复时始终查询原上传会话，仅继续上传缺失分片。
  }
}

/** ensureUploadSession：封装本页面复用的数据转换或交互步骤。 */
async function ensureUploadSession(item: RepositoryUploadQueueItem) {
  if (!item.uploadId) {
    const response = (await repositoryApi.beginRepositoryUpload({
      repository_id: props.repository.id,
      file_name: item.fileName,
      total_size: item.totalBytes,
      client_fingerprint: item.fingerprint,
      chunk_size: CHUNK_SIZE,
    })) as { upload?: RepositoryUploadSession };
    if (!response?.upload?.id) throw new Error('后端未返回 upload_id');
    item.uploadId = response.upload.id;
  }

  const described = (await repositoryApi.describeRepositoryUploadChunks({ upload_id: item.uploadId })) as {
    upload?: RepositoryUploadSession;
    chunks?: RepositoryUploadChunk[];
    missing_chunk_indexes?: number[];
  };
  if (!described?.upload) throw new Error('无法恢复上传 Session');
  if (
    described.upload.client_fingerprint !== item.fingerprint ||
    described.upload.file_name !== item.fileName ||
    Number(described.upload.expected_size) !== item.totalBytes
  ) {
    throw new Error('UPLOAD_FILE_MISMATCH');
  }
  return described;
}

/** 读分片和校验摘要期间用户也可能暂停或取消上传。 */
function requireUploadFile(item: RepositoryUploadQueueItem) {
  if (!item.file || item.cancelRequested) throw new Error('UPLOAD_CANCELED');
  if (item.pauseRequested) throw new Error('UPLOAD_PAUSED');
  return item.file;
}

/** verifyRestoredChunks：封装本页面复用的数据转换或交互步骤。 */
async function verifyRestoredChunks(
  item: RepositoryUploadQueueItem,
  chunks: RepositoryUploadChunk[],
  chunkSize: number,
) {
  if (!item.file || !chunks.length) return;
  await chunks.reduce(
    (chain, stored) =>
      chain.then(async () => {
        const file = requireUploadFile(item);
        if (!(await uploadChunkMatchesFile(file, stored, chunkSize, item.totalBytes))) {
          throw new Error('UPLOAD_FILE_MISMATCH');
        }
      }),
    Promise.resolve(),
  );
}

/** handleUploadError：处理界面事件并复用现有业务入口。 */
async function handleUploadError(item: RepositoryUploadQueueItem, error: any) {
  if (error?.message === 'UPLOAD_FILE_MISMATCH') {
    await pauseServerSession(item);
    item.file = undefined;
    item.restored = true;
    item.status = 'PAUSED';
    item.errorMessage = '所选文件与已上传分片不一致，请重新选择原文件';
    return;
  }
  if (error?.message === 'UPLOAD_CANCELED' || item.cancelRequested) {
    item.status = 'CANCELLED';
    item.errorMessage = '';
    return;
  }
  if (error?.message === 'UPLOAD_PAUSED' || item.pauseRequested) {
    await pauseServerSession(item);
    item.status = 'PAUSED';
    item.errorMessage = '';
    return;
  }
  if (isNetworkInterruption(error)) {
    await pauseServerSession(item);
    item.status = 'PAUSED';
    item.errorMessage = '网络中断，Session 和已上传分片已保留';
    return;
  }
  item.status = 'FAILED';
  item.errorMessage = repositoryErrorMessage(error, '上传失败');
}

/** 发出缺失分片前，按会话的实际分片大小定位文件偏移。 */
async function putMissingChunk(item: RepositoryUploadQueueItem, chunkIndex: number, chunkSize: number) {
  const file = requireUploadFile(item);
  const offset = chunkIndex * chunkSize;
  const chunk = file.slice(offset, Math.min(offset + chunkSize, item.totalBytes));
  const payload = await prepareUploadChunk(chunk);
  if (requireUploadFile(item) !== file) throw new Error('UPLOAD_FILE_MISMATCH');
  await repositoryApi.putRepositoryUploadChunk({
    upload_id: item.uploadId,
    chunk_index: chunkIndex,
    ...payload,
  });
  item.uploadedBytes = Math.min(item.totalBytes, item.uploadedBytes + chunk.size);
}

/** readUploadStorage：读取本地持久化的上传队列，浏览器存储不可用时返回 null。 */
function readUploadStorage(): string | null {
  try {
    return window.localStorage.getItem(storageKey.value);
  } catch {
    // 浏览器存储不可用时按无历史记录处理。
    return null;
  }
}

/** writeUploadStorage：写入本地持久化的上传队列，浏览器存储不可用时放弃持久化。 */
function writeUploadStorage(payload: string) {
  try {
    window.localStorage.setItem(storageKey.value, payload);
  } catch {
    // 浏览器存储不可用时仅放弃本地持久化，不影响当前上传流程。
  }
}

/** persistSessions：保存可恢复元数据，不持久化浏览器 File 对象。 */
function persistSessions() {
  if (restoring.value) return;
  writeUploadStorage(JSON.stringify(serializeUploadQueue(queue.value)));
}

/** uploadItem：封装本页面复用的数据转换或交互步骤。 */
async function uploadItem(item: RepositoryUploadQueueItem) {
  if (!item.file) return;
  try {
    const described = await ensureUploadSession(item);
    if (item.pauseRequested) throw new Error('UPLOAD_PAUSED');
    const session = described.upload;
    if (!session) throw new Error('无法读取上传 Session');
    const chunks = described.chunks || [];
    const { size, count } = uploadLayout(item.totalBytes, CHUNK_SIZE, session.chunk_size, session.total_chunks);
    const missing = missingIndexes(count, chunks.map((chunk) => chunk.chunk_index), described.missing_chunk_indexes);
    await verifyRestoredChunks(item, chunks, size);
    requireUploadFile(item);
    if (session.status === 'PAUSED') await repositoryApi.resumeRepositoryUpload({ upload_id: item.uploadId });
    item.uploadedBytes = uploadedBytesFromChunks(chunks, item.totalBytes);
    await missing.reduce((chain, index) => chain.then(() => putMissingChunk(item, index, size)), Promise.resolve());
    requireUploadFile(item);

    const completed = (await repositoryApi.completeRepositoryUpload({ upload_id: item.uploadId })) as {
      upload?: RepositoryUploadSession;
      task?: { id?: string };
    };
    item.uploadedBytes = item.totalBytes;
    item.sha256 = completed?.upload?.actual_sha256 || '';
    item.taskId = completed?.task?.id || '';
    item.status = 'COMPLETED';
    emit('completed', item.taskId);
  } catch (error: any) {
    await handleUploadError(item, error);
  } finally {
    // 组件卸载后，进行中的 Begin/Put 仍可能完成；保留其服务端会话。
    persistSessions();
  }
}

/** runNextQueueItem：封装本页面复用的数据转换或交互步骤。 */
async function runNextQueueItem() {
  const item = queue.value.find((candidate) => candidate.status === 'QUEUED' && candidate.file);
  if (!item) return;
  item.status = 'UPLOADING';
  await uploadItem(item);
  await runNextQueueItem();
}

/** runQueue：封装本页面复用的数据转换或交互步骤。 */
async function runQueue() {
  if (schedulerRunning.value) return;
  schedulerRunning.value = true;
  try {
    await Promise.all(Array.from({ length: MAX_CONCURRENT_UPLOADS }, () => runNextQueueItem()));
  } finally {
    schedulerRunning.value = false;
  }
}

/** startAll：封装本页面复用的数据转换或交互步骤。 */
async function startAll() {
  queue.value.forEach((item) => {
    if (canStartItem(item) && item.file) prepareItem(item);
  });
  await runQueue();
}

/** startItem：封装本页面复用的数据转换或交互步骤。 */
async function startItem(item: RepositoryUploadQueueItem) {
  if (!item.file) {
    MessagePlugin.warning('请重新选择同一个本地文件后继续');
    return;
  }
  prepareItem(item);
  await runQueue();
}

/** pauseItem：封装本页面复用的数据转换或交互步骤。 */
async function pauseItem(item: RepositoryUploadQueueItem) {
  item.pauseRequested = true;
  if (item.status === 'QUEUED') {
    item.status = 'PAUSED';
    await pauseServerSession(item);
  }
}

/** cancelItem：取消当前操作并保留既有生命周期语义。 */
async function cancelItem(item: RepositoryUploadQueueItem) {
  item.cancelRequested = true;
  try {
    if (item.uploadId) await repositoryApi.abortRepositoryUpload({ upload_id: item.uploadId });
    item.status = 'CANCELLED';
    item.errorMessage = '';
  } catch (error: any) {
    item.cancelRequested = false;
    MessagePlugin.error(repositoryErrorMessage(error, '取消上传失败'));
  }
}

/** clearFinished：封装本页面复用的数据转换或交互步骤。 */
function clearFinished() {
  queue.value = queue.value.filter((item) => !['COMPLETED', 'CANCELLED'].includes(item.status));
}

/** refreshRestoredItem：刷新服务端数据，保留当前操作上下文。 */
async function refreshRestoredItem(item: RepositoryUploadQueueItem) {
  try {
    const described = (await repositoryApi.describeRepositoryUploadChunks({ upload_id: item.uploadId })) as {
      upload?: RepositoryUploadSession;
      chunks?: RepositoryUploadChunk[];
    };
    if (!described?.upload) return;
    item.status = queueStatusFromServer(described.upload.status);
    item.uploadedBytes = uploadedBytesFromChunks(described.chunks || [], item.totalBytes);
    if (item.status === 'COMPLETED') item.uploadedBytes = item.totalBytes;
    item.taskId = described.upload.task_id || item.taskId;
    item.sha256 = described.upload.actual_sha256 || item.sha256;
    item.errorMessage = described.upload.error_message || '';
  } catch (error: any) {
    item.status = 'FAILED';
    item.errorMessage = repositoryErrorMessage(error, '恢复 Upload Session 失败');
  }
}

/** restoreSessions：恢复已有元数据，继续复用原会话。 */
async function restoreSessions() {
  restoring.value = true;
  try {
    const persisted = parsePersistedUploadQueue(readUploadStorage());
    queue.value = persisted.map((item) => ({
      ...item,
      status: item.status === 'UPLOADING' || item.status === 'QUEUED' ? 'PAUSED' : item.status,
      errorMessage: '',
      restored: true,
      pauseRequested: false,
      cancelRequested: false,
    }));
    await Promise.all(queue.value.filter((item) => item.uploadId).map(refreshRestoredItem));
    restoredSessionCount.value = queue.value.filter((item) => item.restored && item.status !== 'CANCELLED').length;
  } finally {
    restoring.value = false;
    persistSessions();
  }
}

watch(queue, persistSessions, { deep: true });
onMounted(restoreSessions);
onBeforeUnmount(() => {
  queue.value.forEach((item) => {
    if (!['QUEUED', 'UPLOADING'].includes(item.status)) return;
    item.pauseRequested = true;
    item.status = 'PAUSED';
    pauseServerSession(item);
  });
  persistSessions();
});
</script>

<style scoped lang="less">
.upload-panel {
  display: grid;
  gap: 16px;
  min-width: 0;
  padding: 4px 0 24px;
}

.native-file-input {
  display: none;
}

.upload-toolbar,
.upload-actions,
.overall-progress__header,
.row-actions {
  display: flex;
  align-items: center;
}

.upload-toolbar,
.overall-progress__header {
  justify-content: space-between;
  gap: 16px;
}

.upload-actions,
.row-actions {
  flex-wrap: wrap;
  gap: 8px;
}

.concurrency-label,
.overall-progress__header span,
.file-cell span,
.file-progress span {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}

.overall-progress {
  display: grid;
  gap: 8px;
  padding: 12px 0;
  border-top: 1px solid var(--td-component-stroke);
  border-bottom: 1px solid var(--td-component-stroke);
}

.file-cell,
.file-progress {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.file-cell strong,
.row-error {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reselect-hint,
.row-error {
  color: var(--td-warning-color);
}

.row-error {
  max-width: 150px;
  margin-top: 6px;
  font-size: 12px;
}

.upload-table code {
  font-size: 12px;
}

@media (max-width: 900px) {
  .upload-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .upload-table {
    overflow-x: auto;
  }
}
</style>
