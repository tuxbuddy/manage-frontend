import CryptoJS from 'crypto-js';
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
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

/** calculateFileSHA256：封装本页面复用的数据转换或交互步骤。 */
export async function calculateFileSHA256(file: Blob) {
  const hasher = CryptoJS.algo.SHA256.create();
  for (let offset = 0; offset < file.size; offset += HASH_CHUNK_SIZE) {
    const chunk = file.slice(offset, Math.min(offset + HASH_CHUNK_SIZE, file.size));
    // 依次计算分片摘要，避免大文件上传时创建完整文件的 ArrayBuffer。
    // eslint-disable-next-line no-await-in-loop
    const buffer = await chunk.arrayBuffer();
    hasher.update(CryptoJS.lib.WordArray.create(buffer as any));
  }
  return hasher.finalize().toString(CryptoJS.enc.Hex);
}

/** calculateUploadFingerprint：封装本页面复用的数据转换或交互步骤。 */
export async function calculateUploadFingerprint(file: File) {
  const hasher = CryptoJS.algo.SHA256.create();
  hasher.update(`${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${file.type}\u0000`);

  const firstEnd = Math.min(file.size, FINGERPRINT_SAMPLE_SIZE);
  const first = await file.slice(0, firstEnd).arrayBuffer();
  hasher.update(CryptoJS.lib.WordArray.create(first as any));

  if (file.size > FINGERPRINT_SAMPLE_SIZE) {
    const lastStart = Math.max(firstEnd, file.size - FINGERPRINT_SAMPLE_SIZE);
    const last = await file.slice(lastStart, file.size).arrayBuffer();
    hasher.update(CryptoJS.lib.WordArray.create(last as any));
  }

  return hasher.finalize().toString(CryptoJS.enc.Hex);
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

/** parsePersistedUploadQueue：严格校验本地缓存的会话元数据，过滤损坏条目。 */
export function parsePersistedUploadQueue(value: string | null): PersistedRepositoryUpload[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const items: PersistedRepositoryUpload[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const raw = entry as Record<string, unknown>;
      if (typeof raw.key !== 'string' || raw.key === '') continue;
      if (typeof raw.fingerprint !== 'string' || raw.fingerprint === '') continue;
      if (typeof raw.fileName !== 'string' || raw.fileName === '') continue;
      if (typeof raw.uploadId !== 'string' || raw.uploadId === '') continue;
      if (
        typeof raw.status !== 'string' ||
        !PERSISTED_UPLOAD_STATUSES.includes(raw.status as RepositoryUploadQueueStatus)
      ) {
        continue;
      }
      const totalBytes = raw.totalBytes;
      const uploadedBytes = raw.uploadedBytes === undefined ? 0 : raw.uploadedBytes;
      if (typeof totalBytes !== 'number' || !Number.isFinite(totalBytes) || totalBytes < 0) continue;
      if (typeof uploadedBytes !== 'number' || !Number.isFinite(uploadedBytes) || uploadedBytes < 0) {
        continue;
      }
      if (uploadedBytes > totalBytes) continue;
      items.push({
        key: raw.key,
        fingerprint: raw.fingerprint,
        fileName: raw.fileName,
        totalBytes,
        uploadedBytes,
        status: raw.status as RepositoryUploadQueueStatus,
        uploadId: raw.uploadId,
        taskId: typeof raw.taskId === 'string' ? raw.taskId : '',
        sha256: typeof raw.sha256 === 'string' ? raw.sha256 : '',
      });
    }
    return items;
  } catch {
    return [];
  }
}
