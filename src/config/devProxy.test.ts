import { describe, expect, it } from 'vitest';

import resolveDevProxyTargets from './devProxy';

describe('resolveDevProxyTargets', () => {
  it('defaults backend proxies to local development ports', () => {
    expect(resolveDevProxyTargets({})).toEqual({
      footstone: 'http://127.0.0.1:21000',
      sysdiagnose: 'http://127.0.0.1:21006',
      service: 'http://127.0.0.1:18080',
    });
  });

  it('uses explicit backend proxy targets', () => {
    expect(resolveDevProxyTargets({
      VITE_FOOTSTONE_TARGET: 'http://footstone.example:31000',
      VITE_SYSDIAGNOSE_TARGET: 'http://sysdiagnose.example:31006',
    })).toEqual({
      footstone: 'http://footstone.example:31000',
      sysdiagnose: 'http://sysdiagnose.example:31006',
      service: 'http://127.0.0.1:18080',
    });
  });
});
