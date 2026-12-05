# 旧系统 · Web 前端

简体中文 | [English](./README.md)

[**旧系统**](../../README.md) 的 Web 控制台：基于 Vue 3 + Vite + TDesign 的单页应用，与
`manager/backend/` 下的后端服务交互。

> 仓库总览见根目录 [`README.md`](../../README.md)；10 分钟上手见
> [`docs/QUICKSTART.md`](../../docs/QUICKSTART.md)；
> 前端在整体架构中的定位见
> [`docs/architecture/frontend-app.md`](../../docs/architecture/frontend-app.md)。

## 技术栈

| 模块 | 选型 |
|------|------|
| 框架 | Vue 3（Composition API） |
| 构建 | Vite 6（需要 Node.js 20+） |
| UI | TDesign for Vue 3 |
| 状态 | Pinia |
| 路由 | Vue Router 4 |
| 图表 | ECharts 5 |
| 规范 | ESLint 8 + Stylelint + Husky + commitlint |

## 目录结构（`manager/frontend/` 内）

```
src/
├── assets/          # 图片 / 字体 / svg
├── components/      # 公共组件
├── config/          # 全局常量 / 主题 / host
├── layouts/         # 布局骨架
├── pages/           # 业务页面（按路由组织）
├── router/          # 路由模块（自动装载）
├── service/         # HTTP / TRPC 接口封装
├── store/           # Pinia 数据
├── style/           # 全局 less / tokens
└── utils/           # request / charts / color 工具
deploy/              # 容器镜像 Dockerfile 与 nginx.conf.tpl
vite.config.mts      # dev server 将后端接口代理到 127.0.0.1
```

## 脚本一览

| 命令 | 说明 |
|------|------|
| `make deps` | `npm install`（沿用 `.npmrc` 中的 `legacy-peer-deps`） |
| `make build` | 生产构建 → `dist/` |
| `npm run dev` / `dev:linux` | 开发服务器，默认 `0.0.0.0:3070`，含后端代理 |
| `npm run lint[:fix]` | ESLint（`--max-warnings 0`） |
| `npm run stylelint[:fix]` | Stylelint 检查 .vue/.less |
| `npm run preview` | 预览已构建的 `dist/` |

## 本地开发

```bash
cd manager/frontend
nvm use 18         # 如使用 nvm
make deps          # npm ci / npm install
npm run dev:linux  # 开发服务器，浏览器打开 http://127.0.0.1:3070
```

Vite 开发服务器默认将 TRPC/HTTP 请求代理到 `127.0.0.1:21000`（footstone）与
`127.0.0.1:21006`（sysdiagnose）。请先按
[`docs/QUICKSTART.md`](../../docs/QUICKSTART.md) 启动对应后端服务。

后端运行在其他地址时，可在 `.env.development` 中覆盖任一目标：

```dotenv
VITE_FOOTSTONE_TARGET=http://127.0.0.1:21000
VITE_SYSDIAGNOSE_TARGET=http://127.0.0.1:21006
```

## 浏览器兼容

Chromium 系（Chrome、Edge）≥ 84，Firefox ≥ 83，Safari ≥ 14.1，不支持 IE。

## 许可

前端子目录 **TDesign** 相关资源遵循 **MIT** 协议（见 [`LICENSE`](./LICENSE)）；本目录其余
第一方代码继承仓库根目录的 GNU General Public License v2.0（见 [`../../LICENSE`](../../LICENSE)）。
