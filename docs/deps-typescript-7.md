# TypeScript 7 升级跟踪（manage-frontend#35）

> 跟踪项：依赖升级批次里 `typescript` 只能停留在 6.x。本文记录阻塞原因与
> 解锁条件，避免每轮依赖升级重复排查。

## 现状

- `package.json`：`typescript: ~6.0.3`、`vue-tsc: ^3.4.4`。
- 最新 TypeScript 7.1.2 是原生编译器（tsgo）：npm 包内**没有
  `lib/typescript.js`**（unpkg 404，只有 `bin/tsc`）。
- `vue-tsc`（经 `@vue/language-core`）依赖 TypeScript 的 **JS API**
  （`lib/typescript.js`）做 `.vue` 文件的程序构建 —— 原生包无此入口，
  升到 7 会让三条 typecheck 全挂。

## 解锁条件（升级前逐项验证）

1. 跟踪 vue-tsc / @vue/language-core 对 TS 7（tsgo 原生 API）的适配：
   - `npm view vue-tsc peerDependencies`（出现 typescript@7 容忍即信号）；
   - vue-tsc releases：原生编译器接入公告。
2. 升级后必须全绿的三套配置：
   ```bash
   npm run typecheck            # tsconfig.json
   npm run typecheck:manage     # tsconfig.manage.json
   npm run typecheck:repository # tsconfig.repository.json
   ```
3. CI 的 `build` + `test`（Node 22/24/26 矩阵，manage-frontend#34）通过。

## 检查方法（下次依赖升级批次直接引用本节）

```bash
npm view typescript version          # 最新版号
npm view typescript@7 files 2>/dev/null | grep typescript.js || echo "仍无 JS API"
npm view vue-tsc peerDependencies
```

若 `lib/typescript.js` 仍缺失且 vue-tsc 未发适配版，维持 6.x 并把本文件
顶部日期更新到当次检查日。
