#!/usr/bin/env node
/**
 * gen-api-client.mjs — 从 manage-service IDL 生成 API 客户端的脚手架（issue #1）。
 *
 * 背景：
 *   manage-frontend 的 src/manage/api/* 目前是手写契约（类型 + 路径 + 信封解包）。
 *   目标形态是「生成产物与手写层分离」：
 *     src/manage/api/generated/   ← 由本脚本从 IDL 生成，禁止手改
 *     src/manage/api/*.ts         ← 手写层（信封解包、会话、领域封装）逐步迁移到生成层
 *
 * 数据来源：
 *   manage-service 使用 CloudWeGo hz 生成 REST 服务，契约是其仓库 idl/ 下的
 *   protobuf 文件（message + hz 的 api.body/api.query 注解，见 http/*.proto）。
 *   本仓库不含该 IDL，需要本地有 manage-service 检出，通过环境变量
 *   MANAGE_SERVICE_DIR 指定（默认取仓库同级 ../manage-service）。
 *
 * 本脚本当前是【输入探针 + 迁移说明】，不做生成（诚实的 stub）：
 *   - 探测 manage-service 检出与 idl/ 目录是否存在，列出可生成的契约文件；
 *   - 生成器本体等依赖落位后接入（候选：protoc + ts-proto 产 TS message 类型，
 *     http 绑定则从 api 注解生成路径/参数描述；也可让 manage-service 导出
 *     OpenAPI 后用 openapi-typescript 生成，二者都只需 devDependency）。
 *
 * 用法：node scripts/gen-api-client.mjs（失败非零退出，供 CI/本地调用）
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 依次探测 manage-service 检出：环境变量优先，其次仓库同级目录。 */
function locateManageService() {
  const candidates = [];
  if (process.env.MANAGE_SERVICE_DIR) candidates.push(path.resolve(process.env.MANAGE_SERVICE_DIR));
  candidates.push(path.resolve(root, '..', 'manage-service'));
  return candidates.find((dir) => existsSync(dir)) || null;
}

/** 递归收集 idl/ 下的 thrift/proto 文件（生成器的输入清单）。 */
function collectIdlFiles(idlDir) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(thrift|proto)$/i.test(name)) out.push(path.relative(idlDir, full));
    }
  };
  walk(idlDir);
  return out.sort();
}

const serviceDir = locateManageService();
if (!serviceDir) {
  console.error(`gen-api-client: 未找到 manage-service 检出。
  请 git clone 后通过环境变量指定：
    MANAGE_SERVICE_DIR=/path/to/manage-service node scripts/gen-api-client.mjs
  生成输入是其仓库内的 idl/ 目录（hz 生成的 Thrift/protobuf 契约）。`);
  process.exit(1);
}

const idlDir = path.join(serviceDir, 'idl');
if (!existsSync(idlDir)) {
  console.error(`gen-api-client: ${serviceDir} 下没有 idl/ 目录（hz 契约尚未提交到该仓库）。`);
  process.exit(1);
}

const files = collectIdlFiles(idlDir);
console.log(`gen-api-client: 探测到 manage-service idl/（${files.length} 个契约文件）：`);
for (const file of files) console.log(`  - ${file}`);
console.log(`
迁移路径（与 typecheck:repository / typecheck:manage 的分域思路对齐）：
  1. 生成器按域消费 idl/http/*.proto（auth/agent/command/project/repository…）；
  2. 产出 src/manage/api/generated/{types}.ts（message → interface）与路径绑定；
  3. src/manage/api/ 领域模块改为 re-export 生成类型，请求实现逐步切换；
  4. 契约变更从此在 npm run typecheck:manage 编译期暴露。
（当前生成器尚未接入：此脚本只做输入探测与路径说明，不做任何写入。）`);
