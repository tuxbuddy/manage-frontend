import { afterEach, describe, expect, it, vi } from 'vitest';
import aiApi from './ai';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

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

describe('aiApi history details', () => {
  it('retains the HTTP status and server error code on a missing session', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ msg: 'SESSION_NOT_FOUND' }) });
    await expect(aiApi.getSession('missing')).rejects.toMatchObject({ status: 404, message: 'SESSION_NOT_FOUND' });
  });

  it('limits operator readings to an explicitly selected project', async () => {
    fetchMock.mockResolvedValue(okResponse({ history: [] }));
    await aiApi.getSession('a+b', undefined, 3);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/ai/sessions/detail?session_id=a%2Bb&project_id=3');
    await aiApi.getSession('a+b', undefined, 0);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v2/ai/sessions/detail?session_id=a%2Bb');
  });

  it('passes the selection abort signal through fetch without serializing it', async () => {
    fetchMock.mockResolvedValueOnce(okResponse({ history: [] }));
    const controller = new AbortController();
    await aiApi.getSession('a+b', controller.signal);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v2/ai/sessions/detail?session_id=a%2Bb');
    expect(init.signal).toBe(controller.signal);
    expect(init.method).toBe('GET');
  });
});
