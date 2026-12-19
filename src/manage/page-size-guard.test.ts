/**
 * page_size 字面量守卫（issue #24）。
 *
 * manage-service 各域分页上限 100（normalizePaging / maxPageSize=100），
 * page_size 传 200/500/999 会被服务端静默截断到 100——第 101 条起下拉/列表
 * 静默缺数据。这里扫描 src/manage 与 src/pages/manage 源码，禁止 page_size
 * 字面量 > 100；「取全量」一律走 src/manage/fetchAll.ts 的 fetchAllPages
 * （100/页循环 + cap + capped 标志）。
 *
 * 扫描逻辑在 scripts/check-page-size.mjs（node:fs 等内建模块收敛在
 * scripts/*.mjs，tsconfig.manage 的 types 不含 node，参考 repository.idl-drift.test.ts）。
 */
import { describe, expect, it } from 'vitest';

import { findPageSizeOffenders } from '../../scripts/check-page-size.mjs';

describe('page_size 字面量守卫（issue #24）', () => {
  it('src/manage 与 src/pages/manage 不出现 page_size > 100 的字面量', () => {
    // tsconfig.manage 的 types 不含 node（无 process 全局类型），经 globalThis 取运行时 cwd；
    // vitest 以仓库根为 cwd（npm test / npx vitest run 均同）。
    const runtime = globalThis as { process?: { cwd(): string } };
    const root = runtime.process?.cwd() || '.';
    const offenders = findPageSizeOffenders(root);
    expect(
      offenders,
      `以下调用点的 page_size 超过服务端上限 100（会被静默截断），请改走 fetchAllPages：\n${offenders.join('\n')}`,
    ).toEqual([]);
  });
});
