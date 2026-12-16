import { afterEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);
import aiApi from './ai';

afterEach(() => {
  fetchMock.mockReset();
});

function okResponse(data: unknown) {
  return { ok: true, status: 200, json: async () => ({ code: 0, data }) };
}

describe('aiApi deleteAttachment', () => {
  it('passes attachment_id as query parameter for DELETE (ai-service contract)', async () => {
    fetchMock.mockResolvedValueOnce(okResponse({ deleted: true }));
    await aiApi.deleteAttachment('att/123');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v2/ai/attachments?attachment_id=att%2F123');
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });
});
