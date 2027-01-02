# manage-frontend · TuxBuddy 控制台

[简体中文](./README-zh_CN.md) | English

`tuxbuddy` 三件套的 Web 前端：`manage-service`（控制面后端）+ `manage-agent`（受管节点 agent）+ 本仓（Vue 3 + Vite + Element Plus 单页应用）。

> **产品定位**：**系统观测与诊断工作台**（TuxBuddy Manage 产品线交互面）。组织定位见 [TuxBuddy#8](https://github.com/TuxBuddy/TuxBuddy/issues/8)。

> **迁移现状（2026-12）**：旧控制面（tRPC / footstone / sysdiagnose 体系）页面已全部下线，路由表中所有旧路径（`/login`、`/instance`、`/repository` 等）仅做重定向。当前唯一在用的入口是 `/manage/*` 控制台，直接调用 `manage-service` API；AI 助手页经 `/api/v2/ai` 代理调用 ai-service。旧域源码仍在 `src/pages/` 下等待清理（见 issue #7）。

## 控制台入口

登录后从工作台进入主机与资产、观测与诊断、安全、运维或系统管理。顶栏只列出账号可访问的部门，切换后回到新部门的工作台。有合法登录回跳地址时优先返回原页面。部门资产台账由 [Ark CMDB](https://github.com/tuxbuddy/ark) 提供。安装与接入参见 [TuxBuddy Deploy](https://github.com/tuxbuddy/deploy)。

发布构建使用 HttpOnly Cookie。启用 Zeus 后，从 `/#/manage/login` 选择「统一身份登录」，也可以直接打开 `/#/manage/sso/redirect`。服务端校验当前站点的协议、域名和端口。新用户仍需由管理员分配部门，工作台支持分配后直接刷新权限。本地口令登录时，「退出登录」只结束 Manage 会话。Zeus 登录时，「统一退出」先吊销当前会话，再访问 Zeus。两端配置退出密钥后，完成浏览器跳转还会退出同一浏览器中相同身份的 Ark 会话。

在发布构建时设置 `VITE_ARK_CONSOLE_ORIGIN=https://ark.example.org:30743`，并先在 Ark 启用 Manage 授权。启用 SSO 后，部门成员、部门管理员和超级管理员可从顶栏「Ark CMDB」打开台账。链接用片段携带可选的 `project_id`。Ark 独立登录，每次请求向 Manage 校验权限。成员只读，部门管理员可维护本部门资产。省略该构建变量即可隐藏入口。[配置和验收](https://github.com/tuxbuddy/deploy/blob/main/docs/20-zeus-sso.md)。

| 路由 | 页面 |
|---|---|
| `/manage/login` | 登录（`/api/v1/auth/login`）；生产默认 HttpOnly Cookie 会话（`.env.release` 的 `VITE_AUTH_MODE=cookie`，刷新经 `/api/v1/auth/me` 恢复），开发默认 localStorage `manage_token` + Bearer，可按模式切换（见 [`docs/auth-cookie-migration.md`](./docs/auth-cookie-migration.md)） |
| `/manage/workbench` | 默认工作台，展示当前部门的告警、离线主机、任务与事件 |
| `/manage/dashboard`、`/overview/dashboard` | 旧书签转到主机列表，保留部门和筛选 |
| `/manage/instances?view=ownership` | 按当前页查看业务归属，可单独筛选资料待确认、同步待处理、受限或不可用的主机 |
| `/manage/instances`、`/manage/instances/by-ip/:ip`、`/manage/instances/:id` | 主机列表与详情 |
| `/manage/clusters` | 环境 |
| `/manage/plugins` | 插件管理 |
| `/manage/monitoring` | 系统健康总览（原整机监控） |
| `/manage/monitoring/bottleneck`、`/manage/monitoring/kernel-timeline` | 系统瓶颈分布 / 内核异常时间线（监控页分区直达） |
| `/manage/alerts` | 告警、故障队列与交接、同步证据曲线、历史复测和投递回执。项目管理员另管责任组策略与静默，超级管理员绑定通知渠道及查看全局导出统计 |
| `/manage/terminal` | 远程终端（会话式 shell，行级输入/输出轮询；不支持全屏交互程序） |
| `/manage/operations` | 运维任务 |
| `/manage/jobs` | 处置编排（脚本库 / 处置模板 / 执行记录 / 审批凭证 / 风险规则） |
| `/manage/patches` | 补丁修复（待修复清单 / 补丁目录 / 基线 / 合规评估 / 修复计划） |
| `/manage/artifacts` | 物料管理 |
| `/manage/organization` | 组织架构 |
| `/manage/audit` | 操作记录 |
| `/manage/projects`、`/manage/projects/list`、`/manage/projects/:id` | 部门信息 |
| `/manage/agents` | 节点准入 |
| `/manage/repositories`、`/manage/repositories/:id` | 仓库管理 |
| `/manage/repository-tasks`、`/manage/repository-nodes`、`/manage/repository-sources`、`/manage/repository-ops` | 仓库域子页 |
| `/manage/commands` | 命令助手 |
| `/manage/users` | 用户管理（仅超级管理员） |
| `/manage/ai` | AI 系统诊断（AI 智能助手聊天窗，ai-service，SSE） |
| `/manage/403` | 无权限页 |

### 复测记录的样本核对

打开告警详情，在当前复测或历史轮次下选择「核对同窗样本」。页面只在点击时查询，按原时间窗并排显示判定时与本次核对的摘要。没有样本、实测零值、覆盖不足和读取失败会分别显示。补传或清理可能改变统计值。核对结果只在当前页面展示，原证据和判定保留。要得到新结论，请在确认对象后重新复测。

### 复核 AI 引用

展开诊断卡片里的“核对引用”。先对照对象编号、指标、单位和 UTC 采样时间，再看数值。编号只在本次诊断内有效。采集异常、过期和不支持的记录保留状态。明确采到的零值会原样显示。卡片最多列出 12 条可展示的引用，进入详情可另查会话中的观测编号。

切换部门会关闭旧详情并终止本地对话流。再次打开历史时按当前用户、部门和主机核对权限。对话框只在当前页面内存中分部门保留未发送的文字，离开页面即清除。没有读数时，请确认当前部门和权限、诊断服务版本及原始观测是否完整。旧会话不会从近期数据回填读数。AI 关闭时仍可在告警中心交班和复测。

### 主机详情与 Ark

Ark 是 TuxBuddy 组织独立维护的轻量 CMDB（`tuxbuddy/ark`）。告警规则、通知渠道和处置入口继续使用 Manage 告警中心。

[主机详情](src/pages/manage/InstanceDetail.vue) 的「资产信息」继续编辑 Manage 的固资、主备维护人、业务线等字段。[页面术语](src/manage/terms.ts) 把项目称为部门，把集群称为环境。现有 `:id` 是 Manage 的 Agent 编号。

主机列表按页批量查询「业务归属」，点击关联状态可查看详情。在「主机与资产 → 业务归属」中，顶部数字只统计当前页，点击可筛选。已关联台账但缺少应用、主机负责人或任一应用负责人的主机计入「资料待确认」，每台只计一次。未关联、同步过期、受限和读取失败分别展示，不计入待确认。翻页会查询新一页的主机，点击「刷新归属」只重读当前页。手机端按主机展示明细。

主机详情和告警抽屉显示已确认的应用、负责人、近期变更和上次同步时间。数据仅通过 manage-service 按当前部门查询，未配置、过期或不可用时保留监控和运维功能。选择「带入 AI 诊断」后，可在发送提问前移除附件。发送时按当前权限重新读取摘要，不会自动提问。部署约定见组织仓 `TuxBuddy/docs/RFCs/RFC-0002-manage-ark.md`。

## `src/pages/` 各域现状

| 域 | 状态 | 后端 |
|---|---|---|
| `manage/` | **在用**（新控制台全部页面） | manage-service |
| `ai/` | **在用**（`/manage/ai`） | ai-service |
| `repository/` | 旧控制面残留，不在路由表；单测仍在维护（`npm run test:repository`） | 旧 tRPC |
| `instance/` `monitor/` `osportrait/` `permission_manage/` `plugin/` `project/` `setting/` `result/` `login/`（旧） | 旧控制面残留，不在路由表，等待清理 | 旧 tRPC |

## Tech stack

| Area | Choice |
|------|--------|
| Framework | Vue 3.5 (Composition API) |
| Build | Vite 8 + TypeScript 6.0 + vue-tsc 3.4 (Node.js 22.24) |
| UI | Element Plus 2 + TDesign Vue Next 1.21 |
| State | Pinia 4 + persistedstate |
| Router | Vue Router 5（hash 模式） |
| Charts | 自研 SVG 图表组件（`MetricChart` 等），无 ECharts 依赖 |
| Test | Vitest 5（vmThreads）+ Playwright（e2e） |
| Lint | ESLint 10 + Stylelint 18 + Husky + commitlint |

## Directory layout

```
src/
├── assets/          # images / fonts / svg
├── components/      # shared components
├── config/          # env / global / style constants
├── hooks/           # composables
├── layouts/         # 旧控制面布局骨架（仅残留页引用，等待清理）
├── manage/          # manage-service API 客户端、格式化、通知、页面上下文
├── pages/           # feature pages（见上表各域现状）
├── router/          # 路由表（旧路径集中重定向到 /manage/*）
├── service/         # 旧控制面 HTTP/TRPC 封装（残留）
├── store/           # Pinia stores
├── style/           # global less / tokens
└── utils/           # http、crypto、charts、color helpers
scripts/             # 构建辅助、测试配置、README 一致性检查
deploy/              # Dockerfile + nginx.conf.tpl
vite.config.mts      # dev server 代理与构建分包
vitest.*.config.mts  # 单元测试配置（unified / operations / repository）
```

## Scripts

| Command | Purpose |
|---------|---------|
| `make deps` | `npm ci` (locked dependencies, strict peer checks) |
| `make build` | Production build → `dist/` |
| `npm run dev` / `dev:linux` | Dev server on `0.0.0.0:3070` with backend proxies |
| `npm test` | 全量单元测试（Vitest 统一入口，失败非零退出） |
| `npm run test:operations` / `test:repository` | 按域运行单元测试 |
| `npm run test:coverage` | 单元测试 + 覆盖率报告 |
| `npm run test:e2e` | Playwright E2E（需浏览器环境，不随 `npm test` 运行） |
| `npm run test:e2e:duty` | 启动隔离的本地控制面与 Vite。用两个独立浏览器会话验证值班交接、历史证据、归并与拆分、重开、静默和渠道编辑。需同级目录下带故障记录接口的 manage-service 和本机 Chrome。测试用例生成独立项目和模拟节点 |
| `npm run test:e2e:alerts` | 验证告警评估、诊断与信号恢复独立、单容器复测和人工关闭 |
| `npm run test:release` | 先执行 `npm run build`。离线检查实际发布包里的 AI、部门切换和仓库详情。使用 Playwright Chromium 或设置 `E2E_BROWSER_CHANNEL=chrome`，无须启动后端或连接模型 |
| `npm run lint[:fix]` | ESLint with `--max-warnings 0` |
| `npm run stylelint[:fix]` | Stylelint on .vue/.less |
| `npm run typecheck` / `typecheck:manage` | vue-tsc 类型检查 |
| `npm run check:docs` | README 页面清单/链接/scripts 与实现一致性检查 |
| `npm run preview` | Preview a built `dist/` |

首次诊断试用请参阅[离线观察表与任务卡](./scripts/first-diagnosis/README.md)。浏览器测试使用临时数据，执行 `npm run test:release` 时一并检查。

## Local development

```bash
nvm use 22.24         # recommended Node.js version, see engines
npm ci

# 终端 1：后端（默认 admin / admin123，SQLite）
cd ../manage-service && make run

# 终端 2：前端
npm run dev        # 打开 http://127.0.0.1:3070/#/manage/login
```

Dev-server proxies (override in `.env.development`):

| Proxy | Default target | Env var |
|---|---|---|
| `/api/v1`（manage-service，经 `VITE_SERVICE_API` 直连） | `http://127.0.0.1:8080` | `VITE_SERVICE_API` |
| `/api/v2/ai`（ai-service，SSE） | `http://127.0.0.1:8000` | `VITE_AI_TARGET` |
| `/trpc`（旧控制面 footstone） | `http://127.0.0.1:21000` | `VITE_FOOTSTONE_TARGET` |
| `/trpc.旧系统.sysdiagnose` | `http://127.0.0.1:21006` | `VITE_SYSDIAGNOSE_TARGET` |

## Browser compatibility

Chromium-based browsers (Chrome, Edge) ≥ 84, Firefox ≥ 83, Safari ≥ 14.1. Internet Explorer is not supported.

## License

First-party code in this repository is licensed under **GNU General Public License v2.0 only**
(SPDX: `GPL-2.0-only`, see [`LICENSE`](./LICENSE)); it derives from OpenCloudOS OCManager's
`manager/frontend` (GPL-2.0) — see [`NOTICE`](./NOTICE) for attribution and third-party terms.

The frontend embeds **TDesign** artifacts under **MIT** (see
[`THIRD-PARTY-NOTICES.md`](./THIRD-PARTY-NOTICES.md)).
