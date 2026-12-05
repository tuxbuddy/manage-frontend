import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(path.resolve('src/pages/instance/cluster/index.vue'), 'utf8');

describe('cluster request ids', () => {
  it('passes rename and delete ids without number conversion', () => {
    expect(source.match(/project_id: (?:renameItem|deleteItem)\.value\.project_id/g) ?? []).toHaveLength(2);
    expect(source.match(/cluster_id: (?:renameItem|deleteItem)\.value\.id/g) ?? []).toHaveLength(2);
  });
});
