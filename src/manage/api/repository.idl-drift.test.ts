/**
 * repository IDL 契约漂移守卫（issue #1）。
 *
 * 「契约变更能在前端类型检查中报错」的机制分两层：
 *   - 编译期：src/manage/api/repository.ts 的实体 extends 生成类型 + 入参从
 *     generated/repository 的 Body/Query 别名派生 + RepositoryContractAnchors
 *     锚点，IDL 改名/删改字段时 typecheck:manage 直接报错；
 *   - 本测试（运行期兜底）：调用 scripts/gen-api-client.mjs 的
 *     verifyRepositoryContract()，把 ../manage-service/idl 重新生成到临时目录，
 *     与已提交的 src/manage/api/generated/repository/ 逐字节比对。后端改了
 *     IDL 而前端没有重新生成并适配时，test:repository / npm test 在这里红灯。
 *
 * manage-service 检出不存在时（如浅克隆前端单仓、部分 CI），本测试优雅跳过，
 * 跳过原因写在用例名里；CLI 侧等价命令：node scripts/gen-api-client.mjs --check。
 * 说明：node:fs 等内建模块全部收敛在 gen-api-client.mjs 里 —— tsconfig.manage
 * 的 types 不含 node，src/manage 下的 .ts 不直接 import 内建模块。
 */
import { describe, expect, it } from 'vitest';

import { locateRepositoryIdl, verifyRepositoryContract } from '../../../scripts/gen-api-client.mjs';

const hasIdl = locateRepositoryIdl() !== null;
const skipReason =
  '未检出 manage-service（默认找仓库同级 ../manage-service，或用 MANAGE_SERVICE_DIR 指定），IDL 输入不存在；浅克隆前端单仓时属预期，守卫在本地/有 IDL 的 CI 上执行';

// 有 IDL 时是真实的漂移比对；没有 IDL 时用例名自带跳过原因，流水线里一眼可见。
const guard = hasIdl ? describe : describe.skip;

guard(`repository 生成契约与 IDL 再生成结果一致（跳过原因：${skipReason}）`, () => {
  it('提交的 generated/repository 与 manage-service idl 再生成的产物逐字节一致', async () => {
    const { inputFiles, report } = await verifyRepositoryContract();
    // 输入闭包必须包含契约入口与 hz 注解定义，防止生成器悄悄丢输入。
    expect(inputFiles.map((file) => file.path)).toEqual(['api/api.proto', 'http/repository.proto']);
    expect(
      report,
      'IDL 契约漂移：已提交的 generated/repository 与再生成结果不一致。\n' +
        '请运行 npm run gen:api-client 同步产物，并让 src/manage/api/repository.ts 适配新契约\n' +
        '（typecheck:manage 会暴露手写层与新契约的类型冲突）。',
    ).toEqual([]);
  });

  it('生成产物存在且带禁止手改的生成头（防止绕过生成器直接编辑提交）', async () => {
    const { missingHeaders } = await verifyRepositoryContract();
    expect(missingHeaders).toEqual([]);
  });
});
