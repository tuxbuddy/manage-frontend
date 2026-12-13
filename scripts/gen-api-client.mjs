#!/usr/bin/env node
/**
 * gen-api-client.mjs — 从 manage-service IDL 生成 repository 域 API 契约（issue #1）。
 *
 * 产出（已提交到仓库，禁止手改）：
 *   src/manage/api/generated/repository/
 *     types.ts      IDL message → interface（JSON 线格式；键名与 hz api.* 注解一致）
 *     endpoints.ts  RepositoryService 全部 rpc 的 method/path 模板、字段绑定分类，
 *                   以及请求体 / 查询参数 / 路径参数的 Pick 类型别名
 *     manifest.ts   生成输入（IDL 文件清单 + sha256，溯源用）
 *     index.ts      barrel
 *
 * 契约漂移守卫（「契约变更能在前端类型检查中报错」的运行时兜底）：
 *   src/manage/api/repository.idl-drift.test.ts 把 IDL 重新生成到临时目录，与
 *   已提交的 generated/ 逐字节比对；manage-service 的 IDL 变了而前端没有重新
 *   生成并适配时，test:repository / npm test 直接红灯。未检出 manage-service
 *   （如浅克隆前端单仓、部分 CI）时优雅跳过，输出里说明跳过原因。
 *   CLI 侧等价命令：node scripts/gen-api-client.mjs --check（CI 可用，退出码非零 = 有漂移）。
 *
 * 工具链：protobufjs（纯 npm devDependency）直接解析 .proto，包括 hz 的 api.* 自定义
 *   注解（idl/api/api.proto 扩展 google/protobuf/descriptor.proto，protobufjs 包内自带
 *   该文件）。macOS 开发机与 ubuntu CI 都不需要系统 protoc，生成完全可复现。
 *
 * 数据来源 / 输入定位：
 *   manage-service 检出（默认仓库同级 ../manage-service，可用环境变量
 *   MANAGE_SERVICE_DIR 指定；本仓库不含该 IDL）。输入为 idl/http/repository.proto
 *   及其 import 的 idl/api/api.proto（均只读），生成输入不取 gen/http 的 Go 代码。
 *
 * 映射约定（与 hz 的 JSON 序列化对齐）：
 *   - 字段键名 = api.body / api.query / api.path 注解值（缺省即 proto 字段名，keepCase）；
 *   - proto3 标量 → number（int64/uint64 同样映射 number，与既有手写契约一致；
 *     超过 2^53 会失精，当前后端 id 类字段不在此范围）；bytes → string（JSON base64）；
 *   - proto3 显式 optional → `?:`，其余字段视为必填。Go 侧 json omitempty 可能在
 *     零值时省略字段，手写层（src/manage/api/repository.ts）以「实体 extends 生成类型 +
 *     契约锚点」吸收这部分宽松语义；
 *   - repeated → T[]；map<K,V> → Record<string, V>；enum → number（repository 域暂无枚举）。
 *
 * 与手写层的边界：本脚本只生成类型与路由绑定描述（types + contract-typing），
 *   不生成运行时请求函数；repository.ts 继续承载信封解包与会话逻辑，其 IDL 覆盖的
 *   入参类型已改为从生成别名派生，IDL 改名/改型会在 typecheck:manage 直接报错。
 *
 * 用法：
 *   node scripts/gen-api-client.mjs                     # 生成到 src/manage/api/generated/repository/
 *   MANAGE_SERVICE_DIR=/path/to/manage-service node scripts/gen-api-client.mjs
 *   node scripts/gen-api-client.mjs --out-dir /tmp/gen  # 输出到指定目录（漂移守卫测试即用此模式）
 *   node scripts/gen-api-client.mjs --check             # 重新生成到临时目录与已提交产物比对
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import protobuf from 'protobufjs';
import prettier from 'prettier';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTTP_VERBS = ['get', 'post', 'put', 'delete', 'patch'];
const FIELD_BINDINGS = ['path', 'query', 'raw_body', 'header', 'cookie', 'form', 'body'];

/** IDL 标量 → TS 类型（bytes 走 JSON base64 → string，见文件头映射约定）。 */
const SCALAR_TS_TYPES = {
  double: 'number',
  float: 'number',
  int32: 'number',
  int64: 'number',
  uint32: 'number',
  uint64: 'number',
  sint32: 'number',
  sint64: 'number',
  fixed32: 'number',
  fixed64: 'number',
  sfixed32: 'number',
  sfixed64: 'number',
  bool: 'boolean',
  string: 'string',
  bytes: 'string',
};

/** 域配置：新增域时在此登记（IDL 入口 / 生成包名 / 输出目录）。 */
const DOMAINS = {
  repository: {
    entrypoint: 'http/repository.proto',
    packageName: 'http.repository',
    serviceName: 'RepositoryService',
    outDir: path.join('src', 'manage', 'api', 'generated', 'repository'),
    endpointsConstName: 'REPOSITORY_SERVICE_ENDPOINTS',
    descriptorTypeName: 'RepositoryEndpointDescriptor',
    manifestConstName: 'REPOSITORY_IDL_MANIFEST',
  },
};

/** 依次探测 manage-service 检出：环境变量优先，其次仓库同级目录。 */
export function locateManageService() {
  const candidates = [];
  if (process.env.MANAGE_SERVICE_DIR) candidates.push(path.resolve(process.env.MANAGE_SERVICE_DIR));
  candidates.push(path.resolve(root, '..', 'manage-service'));
  return candidates.find((dir) => existsSync(dir)) || null;
}

/** 递归收集 idl/ 下的 proto 文件（相对路径，POSIX 分隔符，排序稳定）。 */
export function collectIdlFiles(idlDir) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.proto$/i.test(name)) out.push(path.relative(idlDir, full).split(path.sep).join('/'));
    }
  };
  walk(idlDir);
  return out;
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * 入口 proto 的本地 import 闭包（跳过 google/protobuf/* —— 由 protobufjs 内置提供），
 * 作为生成的真实输入清单写入 manifest.ts，保证「哪些 IDL 文件喂了生成」可追溯。
 */
function idlImportClosure(idlDir, entryRel) {
  const seen = new Map();
  const visit = (rel) => {
    const source = readFileSync(path.join(idlDir, rel), 'utf8');
    seen.set(rel, sha256(source));
    for (const match of source.matchAll(/^\s*import\s+"([^"]+)"/gm)) {
      const imp = match[1];
      if (imp.startsWith('google/protobuf/')) continue;
      if (!seen.has(imp)) visit(imp);
    }
  };
  visit(entryRel);
  return [...seen.entries()]
    .map(([file, hash]) => ({ path: file, sha256: hash }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** 字段的 hz 绑定类别：显式注解优先，未注解字段按 hz 默认进 body。 */
function fieldBinding(field) {
  const options = field.options || {};
  for (const kind of FIELD_BINDINGS) {
    if (`(api.${kind})` in options) return kind;
  }
  return 'body';
}

/** 字段的线格式键名：任一 api.* 注解值优先，否则 proto 字段名（keepCase）。 */
function wireKey(field) {
  const options = field.options || {};
  for (const kind of FIELD_BINDINGS) {
    const annotated = options[`(api.${kind})`];
    if (typeof annotated === 'string' && annotated.length > 0) return annotated;
  }
  return field.name;
}

/** proto3 显式 optional（合成字段带 proto3_optional 标记）→ TS `?:`。 */
function isProto3Optional(field) {
  return field.options?.proto3_optional === true;
}

function tsFieldType(field) {
  if (field instanceof protobuf.MapField) {
    // proto map 的 key 在 JSON 里一律是 string。
    const value = field.resolvedType instanceof protobuf.Enum ? 'number' : SCALAR_TS_TYPES[field.type] || field.type.name;
    return `Record<string, ${value}>`;
  }
  let inner;
  if (field.resolvedType instanceof protobuf.Enum) inner = 'number';
  else if (field.resolvedType) inner = field.resolvedType.name;
  else inner = SCALAR_TS_TYPES[field.type];
  if (!inner) throw new Error(`无法映射字段类型: ${field.type}（字段 ${field.name}）`);
  return field.repeated ? `${inner}[]` : inner;
}

function emitMessageInterfaces(messages) {
  const blocks = messages.map((msg) => {
    const lines = [`export interface ${msg.name} {`];
    for (const field of Object.values(msg.fields)) {
      const optionalMark = isProto3Optional(field) ? '?' : '';
      lines.push(`  ${wireKey(field)}${optionalMark}: ${tsFieldType(field)};`);
    }
    lines.push('}');
    return lines.join('\n');
  });
  return blocks.join('\n\n');
}

/** 解析 rpc 的 HTTP 注解 → { verb, template }。 */
function httpBinding(method, rpcName) {
  const options = method.options || {};
  for (const verb of HTTP_VERBS) {
    const template = options[`(api.${verb})`];
    if (typeof template === 'string') return { verb: verb.toUpperCase(), template };
  }
  throw new Error(`rpc ${rpcName} 缺少 api.get/post/put/delete/patch 注解，无法生成端点`);
}

function groupFieldsByBinding(reqType) {
  const groups = { path: [], query: [], raw_body: [], header: [], cookie: [], form: [], body: [] };
  for (const field of Object.values(reqType.fields)) {
    groups[fieldBinding(field)].push(wireKey(field));
  }
  return groups;
}

function endpointData(serviceDef, root) {
  const result = [];
  for (const [rpcName, method] of Object.entries(serviceDef.methods)) {
    const binding = httpBinding(method, rpcName);
    const req = root.lookupType(method.requestType);
    const resp = root.lookupType(method.responseType);
    if (!req || !resp) throw new Error(`rpc ${rpcName} 的请求/响应 message 无法解析`);
    result.push({
      rpc: rpcName,
      verb: binding.verb,
      template: binding.template,
      request: req.name,
      response: resp.name,
      bindings: groupFieldsByBinding(req),
    });
  }
  return result;
}

function emitEndpointDescriptors(endpoints, cfg) {
  const lines = [];
  lines.push(`export interface ${cfg.descriptorTypeName} {`);
  lines.push('  rpc: string;');
  lines.push("  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';");
  lines.push('  /** hz 路径模板，`:name` 为路径参数占位（与 IDL service 注解逐字一致）。 */');
  lines.push('  path: string;');
  lines.push('  request: string;');
  lines.push('  response: string;');
  lines.push('  pathFields: string[];');
  lines.push('  queryFields: string[];');
  lines.push('  bodyFields: string[];');
  lines.push('  rawBodyFields: string[];');
  lines.push('  headerFields: string[];');
  lines.push('}');
  lines.push('');
  lines.push(`export const ${cfg.endpointsConstName}: readonly ${cfg.descriptorTypeName}[] = [`);
  for (const endpoint of endpoints) {
    lines.push('  {');
    lines.push(`    rpc: '${endpoint.rpc}',`);
    lines.push(`    method: '${endpoint.verb}',`);
    lines.push(`    path: '${endpoint.template}',`);
    lines.push(`    request: '${endpoint.request}',`);
    lines.push(`    response: '${endpoint.response}',`);
    lines.push(`    pathFields: [${endpoint.bindings.path.map((k) => `'${k}'`).join(', ')}],`);
    lines.push(`    queryFields: [${endpoint.bindings.query.map((k) => `'${k}'`).join(', ')}],`);
    lines.push(`    bodyFields: [${endpoint.bindings.body.map((k) => `'${k}'`).join(', ')}],`);
    lines.push(`    rawBodyFields: [${endpoint.bindings.raw_body.map((k) => `'${k}'`).join(', ')}],`);
    lines.push(`    headerFields: [${endpoint.bindings.header.map((k) => `'${k}'`).join(', ')}],`);
    lines.push('  },');
  }
  lines.push('];');
  return lines.join('\n');
}

/** 每个端点的请求体 / 查询参数 / 路径参数 Pick 别名（手写层入参类型的派生源）。 */
function emitEndpointAliases(endpoints) {
  const lines = [];
  for (const endpoint of endpoints) {
    const { rpc, request, bindings } = endpoint;
    if (bindings.path.length > 0) {
      lines.push(`export type ${rpc}PathParams = Pick<${request}, ${bindings.path.map((k) => `'${k}'`).join(' | ')}>;`);
    }
    if (bindings.query.length > 0) {
      lines.push(`export type ${rpc}Query = Pick<${request}, ${bindings.query.map((k) => `'${k}'`).join(' | ')}>;`);
    }
    if (bindings.body.length > 0) {
      lines.push(`export type ${rpc}Body = Pick<${request}, ${bindings.body.map((k) => `'${k}'`).join(' | ')}>;`);
    }
    if (bindings.raw_body.length > 0) {
      lines.push(`// rpc ${rpc} 使用 raw_body 绑定（字段 ${bindings.raw_body.join(', ')}），整包请求体即该字段类型。`);
    }
    lines.push(`export type ${rpc}Response = ${endpoint.response};`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

function emitTypesFile(messages, inputFiles) {
  const header = [
    '// 由 scripts/gen-api-client.mjs 从 manage-service idl/http/repository.proto 生成，禁止手改。',
    '// 生成产物标记：GENERATED-BY-GEN-API-CLIENT（漂移守卫与 lint/格式化豁免依赖此注释块）。',
    '// 再生成：npm run gen:api-client（需要本地检出 manage-service，或用 MANAGE_SERVICE_DIR 指定）。',
    '// 漂移守卫：src/manage/api/repository.idl-drift.test.ts（IDL 变更未同步再生成时，test:repository / npm test 失败）。',
    `// 输入清单（sha256 见 manifest.ts）：${inputFiles.map((f) => f.path).join(', ')}`,
    '// 映射约定：proto3 标量 → number（含 int64/uint64，见脚本头部说明）；显式 optional → `?:`；repeated → T[]。',
    '',
    '// eslint-disable',
    '',
  ].join('\n');
  return `${header}${emitMessageInterfaces(messages)}\n`;
}

function emitEndpointsFile(endpoints, cfg, messageNames) {
  const referenced = [...new Set(endpoints.flatMap((e) => [e.request, e.response]))].sort();
  const missing = referenced.filter((name) => !messageNames.includes(name));
  if (missing.length > 0) throw new Error(`端点引用了未知 message: ${missing.join(', ')}`);
  const header = [
    '// 由 scripts/gen-api-client.mjs 从 manage-service idl/http/repository.proto 生成，禁止手改。',
    '// 生成产物标记：GENERATED-BY-GEN-API-CLIENT（漂移守卫与 lint/格式化豁免依赖此注释块）。',
    '// 再生成：npm run gen:api-client；漂移守卫见 src/manage/api/repository.idl-drift.test.ts。',
    '',
    '// eslint-disable',
    '',
    `import type { ${referenced.join(', ')} } from './types';`,
    '',
  ].join('\n');
  const parts = [emitEndpointDescriptors(endpoints, cfg), '', emitEndpointAliases(endpoints)];
  return `${header}${parts.join('\n')}\n`;
}

function emitManifestFile(cfg, inputFiles) {
  const fileLines = inputFiles
    .map((f) => `    { path: '${f.path}', sha256: '${f.sha256}' },`)
    .join('\n');
  const body = [
    `export const ${cfg.manifestConstName} = {`,
    `  domain: '${Object.keys(DOMAINS).find((key) => DOMAINS[key] === cfg)}',`,
    `  entrypoint: '${cfg.entrypoint}',`,
    "  generator: 'scripts/gen-api-client.mjs',",
    "  toolchain: 'protobufjs',",
    '  idlFiles: [',
    fileLines,
    '  ],',
    '} as const;',
  ].join('\n');
  const header = [
    '// 由 scripts/gen-api-client.mjs 生成，禁止手改。生成输入的溯源清单（内容 sha256）。',
    '// 生成产物标记：GENERATED-BY-GEN-API-CLIENT（漂移守卫与 lint/格式化豁免依赖此注释块）。',
    '',
    '// eslint-disable',
    '',
  ].join('\n');
  return `${header}${body}\n`;
}

function emitIndexFile() {
  return [
    '// 由 scripts/gen-api-client.mjs 生成，禁止手改。',
    '// 生成产物标记：GENERATED-BY-GEN-API-CLIENT（漂移守卫与 lint/格式化豁免依赖此注释块）。',
    '',
    "export * from './types';",
    "export * from './endpoints';",
    "export * from './manifest';",
    '',
  ].join('\n');
}

/** prettier 按仓库 .prettierrc.cjs 规范化，保证输出字节稳定（与 lockfile 里的 prettier 版本绑定）。 */
async function formatTs(source, filename) {
  const config = (await prettier.resolveConfig(path.join(root, '.prettierrc.cjs'), {
    filepath: path.join(root, filename),
  })) || {};
  return prettier.format(source, { ...config, parser: 'typescript' });
}

function writeGenerated(outDir, filename, content) {
  mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, filename);
  writeFileSync(target, content, 'utf8');
  return target;
}

/**
 * 生成 repository 域契约到 outDir（默认 src/manage/api/generated/repository）。
 * 返回 { outDir, files, inputFiles }；IDL 输入缺失时抛错（CLI 侧打印指引后退出码 1）。
 */
export async function generateRepositoryClient({ serviceDir, outDir } = {}) {
  const service = serviceDir || locateManageService();
  if (!service) {
    throw new Error(
      '未找到 manage-service 检出。请 git clone 后通过环境变量指定：\n' +
        '  MANAGE_SERVICE_DIR=/path/to/manage-service npm run gen:api-client\n' +
        '生成输入是其仓库内的 idl/http/repository.proto（hz REST 契约，只读）。',
    );
  }
  const idlDir = path.join(service, 'idl');
  const cfg = DOMAINS.repository;
  const entryAbs = path.join(idlDir, cfg.entrypoint);
  if (!existsSync(entryAbs)) {
    throw new Error(`${service} 下没有 idl/${cfg.entrypoint}（hz REST 契约尚未提交到该仓库）。`);
  }

  const inputFiles = idlImportClosure(idlDir, cfg.entrypoint);
  const parsed = protobuf.parse(readFileSync(entryAbs, 'utf8'), {
    keepCase: true,
    includeDirs: [idlDir],
  });
  parsed.root.resolveAll(); // 前向引用的 message 字段需要显式解析出 resolvedType
  const pkg = parsed.root.lookup(cfg.packageName);
  if (!pkg) throw new Error(`IDL 包 ${cfg.packageName} 解析失败`);
  const messages = Object.values(pkg.nested).filter((t) => t instanceof protobuf.Type);
  const serviceDef = pkg.nested[cfg.serviceName];
  if (!(serviceDef instanceof protobuf.Service)) {
    throw new Error(`IDL 包 ${cfg.packageName} 中找不到 service ${cfg.serviceName}`);
  }
  const messageNames = messages.map((m) => m.name);
  const endpoints = endpointData(serviceDef, parsed.root);

  const manifest = inputFiles.map((f) => ({ path: f.path, sha256: f.sha256 }));
  const files = [
    ['types.ts', emitTypesFile(messages, inputFiles)],
    ['endpoints.ts', emitEndpointsFile(endpoints, cfg, messageNames)],
    ['manifest.ts', emitManifestFile(cfg, manifest)],
    ['index.ts', emitIndexFile()],
  ];

  const targetDir = outDir || path.join(root, cfg.outDir);
  const written = [];
  for (const [filename, raw] of files) {
    written.push(await writeGenerated(targetDir, filename, await formatTs(raw, filename)));
  }
  return { outDir: targetDir, files: written, inputFiles: manifest };
}

/** repository 域 IDL 输入是否可用；可用时返回 idl 目录（漂移守卫的跳过开关）。 */
export function locateRepositoryIdl() {
  const service = locateManageService();
  const idlDir = service ? path.join(service, 'idl') : null;
  return idlDir && existsSync(path.join(idlDir, DOMAINS.repository.entrypoint)) ? idlDir : null;
}

/**
 * 漂移守卫核心：把 IDL 重新生成到临时目录，与已提交的
 * src/manage/api/generated/repository/ 比对，并检查产物带生成头。
 * 返回 { inputFiles, diff, report, missingHeaders }；report/missingHeaders 为空 = 无漂移。
 * 临时目录无论如何都会清理。被 vitest 漂移守卫与 --check CLI 共用。
 */
export async function verifyRepositoryContract() {
  const cfg = DOMAINS.repository;
  const committedDir = path.join(root, cfg.outDir);
  const tempDir = rmAndMakeTempDir();
  try {
    const { inputFiles } = await generateRepositoryClient({ outDir: tempDir });
    const diff = compareTrees(committedDir, tempDir);
    const report = [
      ...diff.differing.map((file) => `modified: ${file}`),
      ...diff.onlyInCommitted.map((file) => `missing in regeneration: ${file}`),
      ...diff.onlyInRegenerated.map((file) => `new in regeneration: ${file}`),
    ];
    const missingHeaders = ['types.ts', 'endpoints.ts', 'manifest.ts', 'index.ts'].filter((filename) => {
      try {
        return !readFileSync(path.join(committedDir, filename), 'utf8').includes('GENERATED-BY-GEN-API-CLIENT');
      } catch {
        return true;
      }
    });
    return { inputFiles, diff, report, missingHeaders };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

/** 递归列出目录下文件的相对路径（POSIX 分隔符，排序稳定）。 */
function listTree(dir) {
  const out = [];
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const full = path.join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(path.relative(dir, full).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out;
}

/** 比较两棵产物树：返回仅存在于已提交侧 / 仅存在于再生成侧 / 内容不一致的文件。 */
export function compareTrees(committedDir, regeneratedDir) {
  const committed = new Set(listTree(committedDir));
  const regenerated = new Set(listTree(regeneratedDir));
  const onlyInCommitted = [...committed].filter((f) => !regenerated.has(f));
  const onlyInRegenerated = [...regenerated].filter((f) => !committed.has(f));
  const differing = [...committed].filter(
    (f) =>
      regenerated.has(f) &&
      readFileSync(path.join(committedDir, f), 'utf8') !== readFileSync(path.join(regeneratedDir, f), 'utf8'),
  );
  return { onlyInCommitted, onlyInRegenerated, differing };
}

async function checkCommittedOutput() {
  const cfg = DOMAINS.repository;
  const committedDir = path.join(root, cfg.outDir);
  if (!existsSync(committedDir)) {
    console.error(`gen-api-client --check: ${path.relative(root, committedDir)} 不存在，先运行 npm run gen:api-client。`);
    process.exit(1);
  }
  const { inputFiles, report, missingHeaders } = await verifyRepositoryContract();
  if (report.length + missingHeaders.length === 0) {
    console.log(`gen-api-client --check: OK（${inputFiles.length} 个 IDL 输入，产物与提交一致）`);
    return;
  }
  console.error('gen-api-client --check: 检测到契约漂移，已提交产物与 IDL 再生成结果不一致：');
  for (const line of [...report, ...missingHeaders.map((file) => `missing generated header: ${file}`)]) {
    console.error(`  ${line}`);
  }
  console.error('请运行 npm run gen:api-client 同步产物，并让 src/manage/api/repository.ts 适配新契约。');
  process.exit(1);
}

function rmAndMakeTempDir() {
  const dir = path.join(os.tmpdir(), `repository-idl-gen-${process.pid}-${Date.now()}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    await checkCommittedOutput();
    return;
  }
  const outDirFlag = args.indexOf('--out-dir');
  const outDir = outDirFlag >= 0 ? path.resolve(args[outDirFlag + 1]) : undefined;
  try {
    const { outDir: target, files, inputFiles } = await generateRepositoryClient({ outDir });
    console.log(`gen-api-client: repository 域契约已生成（输入 ${inputFiles.map((f) => f.path).join(', ')}）：`);
    for (const file of files) console.log(`  - ${path.relative(root, file)}`);
  } catch (error) {
    console.error(`gen-api-client: ${error.message}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await main();
}
