// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { missingIndexes, uploadLayout } from '@/utils/uploadChunks';
import uploadRepositoryPackage from './repositoryUpload';

function fixture() {
  const file = new File(['abcdefghij'], 'test.rpm');
  const upload = { repository_id: 17, id: 5, chunk_size: 4, total_chunks: 3, size: file.size };
  const api = {
    beginUpload: vi.fn().mockResolvedValue({ upload }),
    putChunk: vi.fn().mockResolvedValue({ upload }),
    completeUpload: vi.fn().mockResolvedValue({}),
    abortUpload: vi.fn().mockResolvedValue({ ok: true }),
  };
  const progress = vi.fn();
  const run = () => uploadRepositoryPackage(api, 17, file, { arch: 'arm64' }, progress);
  return { api, upload, progress, run, file };
}

describe('repository upload', () => {
  it('uses server offsets, original repository and bytes acknowledged before commit', async () => {
    const { api, run, progress } = fixture();
    api.completeUpload.mockImplementationOnce(async () => {
      expect(progress.mock.calls.flat()).toEqual([40, 80, 99]);
    });
    await run();
    expect(api.beginUpload).toHaveBeenCalledWith(17, {
      filename: 'test.rpm', size: 10, chunk_size: 4 * 1024 * 1024, arch: 'arm64',
    });
    expect(api.putChunk.mock.calls.map((params) => params.slice(0, 3))).toEqual([[17, 5, 0], [17, 5, 1], [17, 5, 2]]);
    const contents = await Promise.all(api.putChunk.mock.calls.map(([, , , blob]) => blob.text()));
    expect(contents).toEqual(['abcd', 'efgh', 'ij']);
    expect(api.completeUpload).toHaveBeenCalledExactlyOnceWith(17, 5);
    expect(api.abortUpload).not.toHaveBeenCalled();
    expect(progress.mock.calls.flat()).toEqual([40, 80, 99, 100]);
  });

  it('stops and preserves the transfer failure even if cleanup fails', async () => {
    const { api, run, progress } = fixture();
    api.putChunk.mockRejectedValueOnce(new Error('transfer failed'));
    api.abortUpload.mockRejectedValueOnce(new Error('cleanup failed'));
    await expect(run()).rejects.toThrow('transfer failed');
    expect(api.putChunk).toHaveBeenCalledTimes(1);
    expect(api.abortUpload).toHaveBeenCalledExactlyOnceWith(17, 5);
    expect(api.completeUpload).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalled();
  });

  it('does not report 100% if commit fails', async () => {
    const { api, run, progress } = fixture();
    api.completeUpload.mockRejectedValueOnce(new Error('commit failed'));
    await expect(run()).rejects.toThrow('commit failed');
    expect(progress.mock.calls.flat()).toEqual([40, 80, 99]);
    expect(api.abortUpload).toHaveBeenCalledExactlyOnceWith(17, 5);
  });

  it('never writes or cleans up a session for another repository', async () => {
    const { api, run, upload } = fixture();
    upload.repository_id = 19;
    await expect(run()).rejects.toThrow('仓库不匹配');
    expect(api.putChunk).not.toHaveBeenCalled();
    expect(api.abortUpload).not.toHaveBeenCalled();
  });

  it('cancels a session with inconsistent size before transferring data', async () => {
    const { api, run, upload } = fixture();
    upload.size += 1;
    await expect(run()).rejects.toThrow('文件大小不匹配');
    expect(api.putChunk).not.toHaveBeenCalled();
    expect(api.abortUpload).toHaveBeenCalledWith(17, 5);
  });

  it('refuses empty files before allocating a session', async () => {
    const { api, progress } = fixture();
    await expect(uploadRepositoryPackage(api, 17, new File([], 'empty.rpm'), {}, progress)).rejects.toThrow('空文件');
    expect(api.beginUpload).not.toHaveBeenCalled();
  });
});

describe('shared chunk layout', () => {
  it('honors negotiated sizes and handles older responses without size/count', () => {
    expect(uploadLayout(10, 4, 5, 2)).toEqual({ size: 5, count: 2 });
    expect(uploadLayout(10, 4)).toEqual({ size: 4, count: 3 });
    expect(missingIndexes(4, [0, 2])).toEqual([1, 3]);
    expect(missingIndexes(4, [0, 2], [3, 1])).toEqual([1, 3]);
    expect(missingIndexes(2, [0, 1], [])).toEqual([]);
  });

  it.each([[10, 4, 0, 1], [10, 4, 2, 3], [100001, 4, 1, 100001], [10, 4, 1.5, 7]])(
    'rejects broken layout parameters (%i, %i, %i, %i)',
    (bytes, requested, size, count) => expect(() => uploadLayout(bytes, requested, size, count)).toThrow(),
  );

  it('detects duplicate, overlapping and out-of-range indexes', () => {
    expect(() => missingIndexes(3, [0, 0])).toThrow();
    expect(() => missingIndexes(3, [3])).toThrow();
    expect(() => missingIndexes(3, [0], [0, 2])).toThrow();
    expect(() => missingIndexes(3, [0], [1, 1])).toThrow();
  });
});
