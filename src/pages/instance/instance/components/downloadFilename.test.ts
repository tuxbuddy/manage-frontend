import { describe, expect, it } from 'vitest';

import getDownloadFilename from './downloadFilename';

describe('getDownloadFilename', () => {
  it('parses an unquoted filename parameter', () => {
    expect(getDownloadFilename('attachment; filename=instances.zip')).toBe('instances.zip');
  });

  it('decodes and prefers a UTF-8 filename* parameter', () => {
    expect(getDownloadFilename("attachment; filename=instances.zip; filename*=UTF-8''%E5%AE%9E%E4%BE%8B.zip")).toBe(
      '实例.zip',
    );
  });

  it('falls back when Content-Disposition is missing', () => {
    expect(getDownloadFilename(undefined)).toBe('instances.zip');
  });

  it('handles quoted filenames and case-insensitive parameter names', () => {
    expect(getDownloadFilename('attachment; FILENAME="instance export.zip"')).toBe('instance export.zip');
  });

  it('falls back to filename when filename* cannot be decoded', () => {
    expect(getDownloadFilename("attachment; filename=legacy.zip; FILENAME*=UTF-8''%E0%A4%A")).toBe('legacy.zip');
  });

  it('preserves semicolons and escaped quotes inside a quoted filename', () => {
    expect(getDownloadFilename(`attachment; filename="instance; export\\".zip"`)).toBe('instance; export".zip');
  });

  it.each([['attachment; filename=../secret.zip'], ["attachment; filename*=UTF-8''%E0%A4%A"]])(
    'uses the safe fallback for an unsafe or malformed filename: %s',
    (header) => {
      expect(getDownloadFilename(header)).toBe('instances.zip');
    },
  );
});
