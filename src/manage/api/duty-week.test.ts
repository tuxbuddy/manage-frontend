import { describe, expect, it, vi } from 'vitest';
import { weeklyApi } from './duty-week';

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('./client', () => mocks);

describe('weekly duty API', () => {
  it('passes project, UTC week and cursor with cancellation', async () => {
    const { signal } = new AbortController();
    await weeklyApi.list(12, '2026-12-21', 'signal', 0, signal);
    expect(mocks.get).toHaveBeenCalledWith('/api/v1/projects/12/duty-weekly', {
      start: '2026-12-21', kind: 'signal', before: undefined, limit: 20,
    }, signal);
    await weeklyApi.list(13, '2026-12-14', 'handoff', 29);
    expect(mocks.get).toHaveBeenCalledWith('/api/v1/projects/13/duty-weekly', {
      start: '2026-12-14', kind: 'handoff', before: 29, limit: 20,
    }, undefined);
  });
  it('sends an explicit cleared observation and original version', async () => {
    const input = {
      kind: 'signal', id: 9, occurred_at: '2026-12-21T00:00:01Z', first_evidence_utc: '', outcome: 'unclear', version: 2,
    } as const;
    await weeklyApi.save(4, input);
    expect(mocks.put).toHaveBeenCalledWith('/api/v1/projects/4/duty-weekly/review', input);
  });
});
