import { describe, expect, it } from 'vitest';
import Progress from './progress.vue';
import Result from './result.vue';

describe('monitor agent component modules', () => {
  it('resolve through the frontend build pipeline', () => {
    expect(Progress).toBeDefined();
    expect(Result).toBeDefined();
  });
});
