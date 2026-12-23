import type { repositoryContentApi } from './api/repository';
import { uploadLayout } from '@/utils/uploadChunks';

type UploadApi = Pick<typeof repositoryContentApi, 'beginUpload' | 'putChunk' | 'completeUpload' | 'abortUpload'>;
type PackageInfo = Pick<Parameters<UploadApi['beginUpload']>[1], 'name' | 'version' | 'release' | 'arch'>;

const REQUESTED_SIZE = 4 * 1024 * 1024;

/** 用同一个仓库 ID 完成上传和清理。后端确认的分片大小可能和发起值不同。 */
export default async function uploadRepositoryPackage(
  api: UploadApi,
  repositoryId: number,
  file: File,
  info: PackageInfo,
  progress: (percentage: number) => void,
) {
  if (!file.size) throw new Error('不能上传空文件');
  const { upload } = await api.beginUpload(repositoryId, {
    ...info,
    filename: file.name,
    size: file.size,
    chunk_size: REQUESTED_SIZE,
  });
  if (!upload?.id || upload.repository_id !== repositoryId) throw new Error('上传会话与当前仓库不匹配');

  try {
    if (upload.size !== file.size) throw new Error('上传会话与文件大小不匹配');
    const { size, count } = uploadLayout(file.size, REQUESTED_SIZE, upload.chunk_size, upload.total_chunks);
    // 每次只读取当前分片。确认写入后再继续，避免中止会话时还有写请求在途。
    async function sendChunk(index: number): Promise<void> {
      if (index >= count) return;
      const start = index * size;
      const end = Math.min(start + size, file.size);
      await api.putChunk(repositoryId, upload.id, index, file.slice(start, end));
      progress(Math.min(99, Math.floor((end / file.size) * 100)));
      return sendChunk(index + 1);
    }
    await sendChunk(0);
    await api.completeUpload(repositoryId, upload.id);
    progress(100);
  } catch (error) {
    // 清理失败时保留原始错误，便于判断是传输失败还是服务端生成元数据失败。
    await api.abortUpload(repositoryId, upload.id).catch(() => undefined);
    throw error;
  }
}
