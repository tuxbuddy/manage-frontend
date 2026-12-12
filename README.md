# manage-frontend · 旧系统 Web 管理台

> `tuxmanger` 三件套的前端：`manage-service`（控制面）+ `manage-agent`（受管节点 agent）+ `manage-frontend`（本仓）。
>
> **迁移现状**：Vue 3 + Vite + TDesign 单页应用已整体迁入本仓，`npm ci && npm run build` 可构建通过。页面目前仍调用旧 `manager/backend` 的接口；第一阶段后端（`manage-service`）已提供受管节点资产域 API，前端页面到新 API 的逐页迁移还没开始。
>
> - 新后端地址通过 `.env.development` 的 `VITE_SERVICE_API`（默认 `http://127.0.0.1:18080`）预留，页面迁移时接入。
> - 原 README 描述的是旧仓目录结构，`../../README.md` 等相对链接在独立仓中不再适用，页面迁移时一并整理。

## manage-service 控制台（已接入）

`/manage/*` 是一套与旧控制面完全隔离的控制台页面（独立令牌、独立 API 客户端、独立布局）：

| 路由 | 页面 | 说明 |
|---|---|---|
| `/manage/login` | 登录 | 调用 `manage-service` 的 `/api/v1/auth/login`；默认令牌存于 localStorage `manage_token`，`VITE_AUTH_MODE=cookie` 可切换 HttpOnly Cookie / BFF 会话（见 [`docs/auth-cookie-migration.md`](./docs/auth-cookie-migration.md)） |
| `/manage/projects` | 项目 | 列表/新建/改名、成员查看与添加（按项目角色显示操作） |
| `/manage/agents` | 节点 | 列表/过滤/封禁/解禁，15 秒自动刷新 |
| `/manage/repositories` | 仓库 | 按项目查看/新建仓库（rpm/deb）、管理上游源、触发可达性检查与 RPM 同步、查看包索引 |
| `/manage/users` | 用户 | 仅超级管理员可见，创建用户 |

启动方式（两个进程）：

```bash
# 终端 1：后端（默认 admin / admin123，SQLite）
cd ../manage-service && make run

# 终端 2：前端（Vite，3070 端口）
npm run dev
# 打开 http://127.0.0.1:3070/#/manage/login
```

实现位置：`src/manage/api.ts`（axios 客户端 + 会话）、`src/manage/format.ts`、`src/pages/manage/*.vue`；路由在 `src/router/index.js` 注册，`src/permission.js` 对 `/manage/*` 提前放行以跳过旧控制面守卫。

[简体中文](./README-zh_CN.md) | English

The web console of [**旧系统**](../../README.md): a Vue 3 + Vite + TDesign single-page
application that talks to the backend services in `manager/backend/`.

> Looking for the repo overview? See the root [`README.md`](../../README.md).
> First-run end-to-end walkthrough: [`docs/QUICKSTART.md`](../../docs/QUICKSTART.md).
> Where the frontend fits in the system: [`docs/architecture/frontend-app.md`](../../docs/architecture/frontend-app.md).

## Tech stack

| Area | Choice |
|------|--------|
| Framework | Vue 3 (Composition API) |
| Build tool | Vite 6 (requires Node.js 20+) |
| UI | TDesign for Vue 3 |
| State | Pinia |
| Router | Vue Router 4 |
| Charts | ECharts 5 |
| Lint / Style | ESLint 8 + Stylelint + Husky + commitlint |

## Directory layout (inside `manager/frontend/`)

```
src/
├── assets/          # images / fonts / svg
├── components/      # shared components
├── config/          # global / color / host / style constants
├── layouts/         # layout skeletons
├── pages/           # feature pages (routed)
├── router/          # route modules (auto-loaded)
├── service/         # HTTP/TRPC API wrappers
├── store/           # Pinia stores
├── style/           # global less / tokens
└── utils/           # request, charts, color helpers
deploy/              # Dockerfile + nginx.conf.tpl for container image
vite.config.mts      # dev server proxies backend services to 127.0.0.1
```

## Scripts

| Command | Purpose |
|---------|---------|
| `make deps` | `npm install` (honours `.npmrc`, uses `legacy-peer-deps`) |
| `make build` | Production build → `dist/` |
| `npm run dev` / `dev:linux` | Dev server on `0.0.0.0:3070` with backend proxy |
| `npm run lint[:fix]` | ESLint with `--max-warnings 0` |
| `npm run stylelint[:fix]` | Stylelint on .vue/.less |
| `npm run preview` | Preview a built `dist/` |

## Local development

```bash
cd manager/frontend
nvm use 18        # if using nvm
make deps         # npm ci / npm install
npm run dev:linux # dev server, opens http://127.0.0.1:3070
```

The Vite dev server proxies TRPC/HTTP to `127.0.0.1:21000` (footstone) and
`127.0.0.1:21006` (sysdiagnose) by default — start the corresponding backend
services first, see [`docs/QUICKSTART.md`](../../docs/QUICKSTART.md).

Override either target in `.env.development` when the backend runs elsewhere:

```dotenv
VITE_FOOTSTONE_TARGET=http://127.0.0.1:21000
VITE_SYSDIAGNOSE_TARGET=http://127.0.0.1:21006
```

## Browser compatibility

Chromium-based browsers (Chrome, Edge) ≥ 84, Firefox ≥ 83, Safari ≥ 14.1.
Internet Explorer is not supported.

## License

The frontend subtree embeds **TDesign** artifacts under **MIT**
(see [`LICENSE`](./LICENSE)). Other first-party code inherits the repo-root
GNU General Public License v2.0 (see [`../../LICENSE`](../../LICENSE)).
