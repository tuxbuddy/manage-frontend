import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get, post } from './client';
import { diagnosticAsset, readAssets } from './assetContext';

vi.mock('./client', () => ({ get: vi.fn(), post: vi.fn() }));

describe('Ark context', () => {
  beforeEach(() => vi.clearAllMocks());
  it('requests the current page once, without a browser supplied resource UUID', async () => {
    vi.mocked(post).mockResolvedValue({ list: [{ agent_id: '2', state: 'linked' }] });
    const page = await readAssets(1, [2, 5]);
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/v1/projects/1/asset-context/batch', { agent_ids: [2, 5] });
    expect(page[2].state).toBe('linked');
    expect(page[5]).toBeUndefined();
  });
  it('only shares authorized facts, never people or unscoped notes', async () => {
    vi.mocked(get).mockResolvedValue({ state: 'linked', resource_id: 'stable', host_owners: ['secret'],
      applications: [{ name: 'orders', owners: ['secret'] }], note: 'secret' });
    const asset = await diagnosticAsset(1, 2, 'stable');
    expect(asset?.applications).toEqual(['orders']);
    expect(JSON.stringify(asset)).not.toContain('secret');
    expect(await diagnosticAsset(1, 2, 'other')).toBeUndefined();
    vi.mocked(get).mockResolvedValue({ state: 'stale', resource_id: 'stable' });
    expect(await diagnosticAsset(1, 2, 'stable')).toBeUndefined();
    vi.mocked(get).mockRejectedValue(new Error('offline'));
    expect(await diagnosticAsset(1, 2, 'stable')).toBeUndefined();
  });
});
