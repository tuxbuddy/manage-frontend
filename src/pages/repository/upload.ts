import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type {
  PersistedRepositoryUpload,
  RepositoryUploadChunk,
  RepositoryUploadQueueItem,
  RepositoryUploadQueueStatus,
  RepositoryUploadStatus,
} from './types';

const HASH_CHUNK_SIZE = 2 * 1024 * 1024;
const FINGERPRINT_SAMPLE_SIZE = 64 * 1024;

/** isSupportedRepositoryFile：封装本页面复用的数据转换或交互步骤。 */
export function isSupportedRepositoryFile(fileName: string) {
  const lowerName = fileName.toLowerCase();
  return lowerName.endsWith('.rpm') || lowerName.endsWith('.tar.gz');
}

/** arrayBufferToBase64：封装本页面复用的数据转换或交互步骤。 */
export function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  // 在支持原生 Base64 的浏览器里避开大字符串拼接。兼容旧浏览器的分块路径保留。
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

/** 仅用于单个待传分片，摘要和请求体复用同一块缓冲区。 */
export async function prepareUploadChunk(chunk: Blob) {
  const buffer = await chunk.arrayBuffer();
  return {
    chunk_sha256: bytesToHex(sha256(new Uint8Array(buffer))),
    data: arrayBufferToBase64(buffer),
  };
}

/** calculateFileSHA256：封装本页面复用的数据转换或交互步骤。 */
export async function calculateFileSHA256(file: Blob) {
  const hasher = sha256.create();
  for (let offset = 0; offset < file.size; offset += HASH_CHUNK_SIZE) {
    const chunk = file.slice(offset, Math.min(offset + HASH_CHUNK_SIZE, file.size));
    // 依次计算分片摘要，避免大文件上传时创建完整文件的 ArrayBuffer。
    // eslint-disable-next-line no-await-in-loop
    const buffer = await chunk.arrayBuffer();
    hasher.update(new Uint8Array(buffer));
  }
  return bytesToHex(hasher.digest());
}

/** calculateUploadFingerprint：封装本页面复用的数据转换或交互步骤。 */
export async function calculateUploadFingerprint(file: File) {
  const hasher = sha256.create();
  hasher.update(utf8ToBytes(`${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${file.type}\u0000`));

  const firstEnd = Math.min(file.size, FINGERPRINT_SAMPLE_SIZE);
  const first = await file.slice(0, firstEnd).arrayBuffer();
  hasher.update(new Uint8Array(first));

  if (file.size > FINGERPRINT_SAMPLE_SIZE) {
    const lastStart = Math.max(firstEnd, file.size - FINGERPRINT_SAMPLE_SIZE);
    const last = await file.slice(lastStart, file.size).arrayBuffer();
    hasher.update(new Uint8Array(last));
  }

  return bytesToHex(hasher.digest());
}

/** uploadedBytesFromChunks：封装本页面复用的数据转换或交互步骤。 */
export function uploadedBytesFromChunks(chunks: RepositoryUploadChunk[], totalBytes: number) {
  const uploaded = chunks.reduce((sum, chunk) => sum + Math.max(0, Number(chunk.size_bytes || 0)), 0);
  return Math.min(Math.max(0, totalBytes), uploaded);
}

/** uploadChunkMatchesFile：封装本页面复用的数据转换或交互步骤。 */
export async function uploadChunkMatchesFile(
  file: File,
  chunk: RepositoryUploadChunk,
  chunkSize: number,
  totalBytes: number,
) {
  const offset = chunk.chunk_index * chunkSize;
  const localChunk = file.slice(offset, Math.min(offset + chunkSize, totalBytes));
  if (localChunk.size !== Number(chunk.size_bytes)) return false;
  return (await calculateFileSHA256(localChunk)) === chunk.sha256;
}

/** uploadProgress：封装本页面复用的数据转换或交互步骤。 */
export function uploadProgress(uploadedBytes: number, totalBytes: number) {
  if (totalBytes <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((uploadedBytes / totalBytes) * 100)));
}

/** overallUploadProgress：封装本页面复用的数据转换或交互步骤。 */
export function overallUploadProgress(items: Array<Pick<RepositoryUploadQueueItem, 'uploadedBytes' | 'totalBytes'>>) {
  const totalBytes = items.reduce((sum, item) => sum + Math.max(0, item.totalBytes), 0);
  const uploadedBytes = items.reduce(
    (sum, item) => sum + Math.min(item.totalBytes, Math.max(0, item.uploadedBytes)),
    0,
  );
  return {
    totalBytes,
    uploadedBytes,
    percentage: uploadProgress(uploadedBytes, totalBytes),
  };
}

/** queueStatusFromServer：封装本页面复用的数据转换或交互步骤。 */
export function queueStatusFromServer(status: RepositoryUploadStatus): RepositoryUploadQueueStatus {
  if (status === 'ABORTED') return 'CANCELLED';
  if (status === 'FAILED') return 'FAILED';
  if (status === 'READY' || status === 'PROCESSING' || status === 'COMPLETED') return 'COMPLETED';
  return 'PAUSED';
}

/** serializeUploadQueue：封装本页面复用的数据转换或交互步骤。 */
export function serializeUploadQueue(items: RepositoryUploadQueueItem[]): PersistedRepositoryUpload[] {
  return items
    .filter((item) => item.uploadId && item.status !== 'CANCELLED')
    .map(({ key, fingerprint, fileName, totalBytes, uploadedBytes, status, uploadId, taskId, sha256 }) => ({
      key,
      fingerprint,
      fileName,
      totalBytes,
      uploadedBytes,
      status,
      uploadId,
      taskId,
      sha256,
    }));
}

// 持久化队列允许恢复的状态：CANCELLED 与已取消会话不入队，UPLOADING/QUEUED
// 恢复时由页面降级为 PAUSED。
const PERSISTED_UPLOAD_STATUSES: readonly RepositoryUploadQueueStatus[] = [
  'QUEUED',
  'UPLOADING',
  'PAUSED',
  'COMPLETED',
  'FAILED',
];

/** 空白标识无法恢复文件，不能作为队列键或上传会话。 */
function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** 浏览器和后端的字节偏移必须都能用整数精确表示。 */
function byteCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** 只取允许持久化的字段，避免恢复 File、临时标志或未知状态。 */
function parseUploadEntry(value: unknown): PersistedRepositoryUpload | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const { key, fingerprint, fileName, uploadId, totalBytes, uploadedBytes = 0 } = raw;
  const status = PERSISTED_UPLOAD_STATUSES.find((item) => item === raw.status);
  if (!status || !hasText(key) || !hasText(fingerprint) || !hasText(fileName) || !hasText(uploadId)) return undefined;
  if (!byteCount(totalBytes) || !byteCount(uploadedBytes) || uploadedBytes > totalBytes) return undefined;
  return {
    key,
    fingerprint,
    fileName,
    totalBytes,
    uploadedBytes,
    status,
    uploadId,
    taskId: typeof raw.taskId === 'string' ? raw.taskId : '',
    sha256: typeof raw.sha256 === 'string' ? raw.sha256 : '',
  };
}

/** 只恢复每个文件和上传会话的首条有效记录，避免重复补传。 */
export function parsePersistedUploadQueue(value: string | null): PersistedRepositoryUpload[] {
  if (!value) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(entries)) return [];
  const keys = new Set<string>();
  const sessions = new Set<string>();
  const items: PersistedRepositoryUpload[] = [];
  entries.forEach((raw) => {
    const item = parseUploadEntry(raw);
    if (!item || keys.has(item.key) || sessions.has(item.uploadId)) return;
    keys.add(item.key);
    sessions.add(item.uploadId);
    items.push(item);
  });
  return items;
}
