// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  arrayBufferToBase64,
  calculateFileSHA256,
  calculateUploadFingerprint,
  isSupportedRepositoryFile,
  overallUploadProgress,
  parsePersistedUploadQueue,
  prepareUploadChunk,
  queueStatusFromServer,
  serializeUploadQueue,
  uploadChunkMatchesFile,
  uploadedBytesFromChunks,
  uploadProgress,
} from './upload';
import type { RepositoryUploadQueueItem } from './types';

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup1() {
  it.each(['app.rpm', 'bundle.tar.gz', 'PACKAGE.RPM'])('accepts supported package file %s', (fileName) => {
    expect(isSupportedRepositoryFile(fileName)).toBe(true);
  });

  it.each(['bundle.tgz', 'notes.txt', 'package.rpm.exe'])('rejects unsupported file %s', (fileName) => {
    expect(isSupportedRepositoryFile(fileName)).toBe(false);
  });

  it('encodes a binary upload chunk as base64', () => {
    expect(arrayBufferToBase64(new Uint8Array([0, 1, 2, 253, 254, 255]).buffer)).toBe('AAEC/f7/');
  });

  it('calculates SHA-256 without relying on a secure browser context', async () => {
    const file = new File(['abc'], 'fixture.rpm');
    await expect(calculateFileSHA256(file)).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it.each([0, 65536, 65537, 131072, 2 * 1024 * 1024 + 3])(
    'preserves the server digest and resumable fingerprint for %i bytes',
    async (size) => {
      const content = Buffer.alloc(size, 0xbe);
      if (size > 0) content[size - 1] = 0x0e;
      const file = new File([new Uint8Array(content)], '运维-包.rpm', { type: 'application/x-rpm', lastModified: 123 });
      const metadata = [file.name, file.size, file.lastModified, file.type, ''].join('\0');
      // 续传协议只取互不重叠的首尾各 64 KiB，小文件只计一次。
      const sample = size <= 131072 ? content : Buffer.concat([content.subarray(0, 65536), content.subarray(-65536)]);
      const digest = createHash('sha256').update(content).digest('hex');
      const fingerprint = createHash('sha256').update(metadata).update(sample).digest('hex');
      await expect(calculateFileSHA256(file)).resolves.toBe(digest);
      await expect(calculateUploadFingerprint(file)).resolves.toBe(fingerprint);
    },
  );

  it('calculates a stable sampled fingerprint without hashing the entire file', async () => {
    const first = new File(['first'], 'fixture.rpm', { type: 'application/x-rpm', lastModified: 123 });
    const same = new File(['first'], 'fixture.rpm', { type: 'application/x-rpm', lastModified: 123 });
    const changed = new File(['other'], 'fixture.rpm', { type: 'application/x-rpm', lastModified: 123 });
    await expect(calculateUploadFingerprint(first)).resolves.toBe(await calculateUploadFingerprint(same));
    await expect(calculateUploadFingerprint(changed)).resolves.not.toBe(await calculateUploadFingerprint(first));
  });

  it('calculates per-file and overall progress by bytes rather than completed file count', () => {
    expect(uploadProgress(3, 10)).toBe(30);
    expect(uploadedBytesFromChunks([{ chunk_index: 0, size_bytes: 4, sha256: 'a' }], 10)).toBe(4);
    expect(
      overallUploadProgress([
        { uploadedBytes: 9, totalBytes: 10 },
        { uploadedBytes: 10, totalBytes: 90 },
      ]),
    ).toEqual({ uploadedBytes: 19, totalBytes: 100, percentage: 19 });
  });

  it('rejects a reselected file when an existing server chunk has different content', async () => {
    const file = new File(['abcdefgh'], 'fixture.rpm');
    const matchingSHA = await calculateFileSHA256(file.slice(0, 4));
    await expect(
      uploadChunkMatchesFile(file, { chunk_index: 0, size_bytes: 4, sha256: matchingSHA }, 4, file.size),
    ).resolves.toBe(true);
    await expect(
      uploadChunkMatchesFile(file, { chunk_index: 1, size_bytes: 4, sha256: matchingSHA }, 4, file.size),
    ).resolves.toBe(false);
  });

  it('maps server sessions to resumable queue states', () => {
    expect(queueStatusFromServer('RECEIVING')).toBe('PAUSED');
    expect(queueStatusFromServer('PAUSED')).toBe('PAUSED');
    expect(queueStatusFromServer('PROCESSING')).toBe('COMPLETED');
    expect(queueStatusFromServer('FAILED')).toBe('FAILED');
    expect(queueStatusFromServer('ABORTED')).toBe('CANCELLED');
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup2() {
  it('persists session metadata without persisting the browser File object', () => {
    const item: RepositoryUploadQueueItem = {
      key: 'fingerprint',
      fingerprint: 'fingerprint',
      fileName: 'fixture.rpm',
      totalBytes: 100,
      uploadedBytes: 40,
      status: 'PAUSED',
      uploadId: 'upload-id',
      taskId: '',
      sha256: '',
      errorMessage: '',
      restored: false,
      pauseRequested: false,
      cancelRequested: false,
      file: new File(['body'], 'fixture.rpm'),
    };
    const persisted = serializeUploadQueue([item]);
    expect(persisted).toHaveLength(1);
    expect(persisted[0]).not.toHaveProperty('file');
    expect(parsePersistedUploadQueue(JSON.stringify(persisted))).toEqual(persisted);
    expect(parsePersistedUploadQueue('{broken')).toEqual([]);
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup3() {
  const valid = {
    key: 'k',
    fingerprint: 'f',
    fileName: 'a.rpm',
    totalBytes: 10,
    uploadedBytes: 4,
    status: 'PAUSED',
    uploadId: 'u',
    taskId: '',
    sha256: '',
  };

  it('rejects persisted upload entries with invalid status or byte counters', () => {
    const parsed = parsePersistedUploadQueue(
      JSON.stringify([
        valid,
        { ...valid, key: 'bad-status', status: 'UNKNOWN' },
        { ...valid, key: 'cancelled', status: 'CANCELLED' },
        { ...valid, key: 'negative-total', totalBytes: -1 },
        { ...valid, key: 'negative-uploaded', uploadedBytes: -1 },
        { ...valid, key: 'over-total', uploadedBytes: 11 },
        { ...valid, key: 'string-total', totalBytes: '10' },
        { ...valid, key: 'empty-upload', uploadId: '' },
        null,
        'not-an-object',
      ]),
    );
    expect(parsed.map((item) => item.key)).toEqual(['k']);
  });

  it('keeps the first valid session and ignores unsafe counters, blank ids and duplicates', () => {
    const fromStorage = [
      { ...valid, totalBytes: Number.MAX_SAFE_INTEGER + 1 },
      { ...valid, uploadedBytes: 0.5 },
      { ...valid, uploadId: ' ' },
      valid,
      { ...valid, key: 'another' },
      { ...valid, uploadId: 'another' },
    ];
    expect(parsePersistedUploadQueue(JSON.stringify(fromStorage))).toEqual([valid]);
  });

  it('normalizes optional persisted fields and drops unknown properties', () => {
    const parsed = parsePersistedUploadQueue(
      JSON.stringify([
        {
          key: 'k',
          fingerprint: 'f',
          fileName: 'a.rpm',
          totalBytes: 10,
          status: 'QUEUED',
          uploadId: 'u',
          file: { name: 'secret' },
        },
      ]),
    );
    expect(parsed).toEqual([
      {
        key: 'k',
        fingerprint: 'f',
        fileName: 'a.rpm',
        totalBytes: 10,
        uploadedBytes: 0,
        status: 'QUEUED',
        uploadId: 'u',
        taskId: '',
        sha256: '',
      },
    ]);
  });
}

describe('repository upload helpers', () => {
  registerRepositoryContractGroup1();
  registerRepositoryContractGroup2();
  registerRepositoryContractGroup3();
});

describe('single-read chunk encoding', () => {
  it('reads the blob once for both fields, including binary data and unaligned tails', async () => {
    const bytes = Uint8Array.from({ length: 65539 }, (_, i) => i % 256);
    const chunk = new Blob([bytes]);
    const read = vi.spyOn(chunk, 'arrayBuffer');
    const part = vi.spyOn(chunk, 'slice');
    expect(await prepareUploadChunk(chunk)).toEqual({
      data: Buffer.from(bytes).toString('base64'),
      chunk_sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(part).not.toHaveBeenCalled();
  });

  it('uses the browser native base64 encoder when present', () => {
    const native = vi.fn(() => 'YWJj');
    /** 只在本例模拟原生编码能力，不修改内建对象的原型。 */
    class TestBytes extends Uint8Array {
      toBase64 = native;
    }
    vi.stubGlobal('Uint8Array', TestBytes);
    try {
      expect(arrayBufferToBase64(new TestBytes([97, 98, 99]).buffer)).toBe('YWJj');
      expect(native).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
