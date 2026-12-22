import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, downloadFile } from './client';

vi.mock('axios', () => {
  const get = vi.fn();
  const instance = {
    get,
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  };
  return { default: { create: () => instance } };
});

vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn() },
}));

vi.mock('../auth', () => ({
  AUTH_MODE: 'storage',
  CSRF_HEADER_NAME: 'X-CSRF-Token',
  manageSession: { token: () => '', clear: vi.fn() },
  readCsrfToken: () => '',
  redirectToLogin: vi.fn(),
}));

describe('downloadFile object URL lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('revokes the blob URL asynchronously after triggering the download', async () => {
    const blob = new Blob(['payload']);
    vi.mocked(http.get).mockResolvedValue(blob as never);
    const createURL = vi.fn(() => 'blob:download-test');
    const revokeURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeURL, configurable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await downloadFile('/api/v1/artifacts/1/download', 'fixture.bin');

    expect(createURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(999);
    expect(revokeURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(revokeURL).toHaveBeenCalledWith('blob:download-test');
  });
});
