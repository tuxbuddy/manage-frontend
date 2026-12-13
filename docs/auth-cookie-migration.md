# 登录令牌迁移设计：localStorage → HttpOnly Cookie / BFF 会话

> 对应 issue #3（P1 security）。本文档描述前端已就位的能力、manage-service 需要配套实现的接口、以及灰度切换与回滚步骤。
> 前端侧代码入口：`src/manage/auth.ts`（会话策略）、`src/manage/api.ts`（请求封装）、`VITE_AUTH_MODE` 环境开关。

## 1. 现状与风险

现状（storage 模式，默认保持不变）：

- 登录成功后 manage-service 返回 `{ token, user }`，前端把 JWT 存进 `localStorage`（键 `manage_token`）。
- 之后所有请求带 `Authorization: Bearer <JWT>`；令牌对同源任意 JS 可读。

风险（issue #3 列出）：

1. localStorage 中的令牌对同源任意 XSS 可读，一旦泄露即可长期冒用身份。
2. 令牌以 JS 可读形式注入请求，缺少 HttpOnly / Secure / SameSite 等浏览器侧保护。
3. 无空闲超时与主动吊销能力：登出只能删本地副本，服务端令牌仍然有效。

## 2. 目标架构（cookie 模式 / BFF 会话）

```
浏览器                     同源入口（nginx/BFF 或 manage-service）        manage-service
  │  POST /api/v1/auth/login     │                                            │
  │─────────────────────────────>│ 校验账号密码                                 │
  │  Set-Cookie: manage_session=…; HttpOnly; Secure; SameSite=Lax; Path=/   │
  │  Set-Cookie: csrf_token=…; Secure; SameSite=Lax  （非 HttpOnly，供双提交）│
  │<─────────────────────────────│                                            │
  │  后续请求自动携带会话 Cookie（credentials: 'include'）                      │
  │  写请求附加 X-CSRF-Token: <csrf_token Cookie 值>（双提交校验）              │
```

要点：

| 项 | 取值 | 说明 |
|---|---|---|
| 会话 Cookie 名 | `manage_session` | 值为服务端会话 ID（非 JWT 明文也可，推荐不透明 ID + 服务端存储） |
| HttpOnly | 必须 | 令牌对 JS 不可读（验收标准 #1） |
| Secure | 必须（生产） | 仅 HTTPS 传输 |
| SameSite | Lax（可按需 Strict） | 阻断跨站自动携带 |
| 空闲超时 | 建议默认 30 分钟滑动 + 12 小时绝对过期 | 服务端会话可吊销、可过期（验收标准 #2 的前提） |
| CSRF | `csrf_token` Cookie（非 HttpOnly）+ `X-CSRF-Token` 回显（双提交），叠加 SameSite=Lax | 覆盖越权与 CSRF 场景（验收标准 #3） |

前端在 cookie 模式下的行为（已实现）：

- `manageSession.token()` 恒为 `''`，`save()` 只把用户信息放进内存变量，**不写任何 storage**；
- axios 实例 `withCredentials: true`，写请求自动回显 `X-CSRF-Token`；
- 原生 fetch（AI 聊天 SSE、附件上传、`aiRequest`）经 `authFetchOptions()` 统一注入
  `credentials: 'include'` 与 CSRF 头，不再手拼 `Authorization`；
- 刷新页面后用户态通过 `GET /api/v1/auth/me` 恢复（HttpOnly 会话前端读不到）；
- 登出必须调 `POST /api/v1/auth/logout`，由服务端吊销会话并下发清除 Cookie（仅清前端副本不够——复制的 Cookie 仍有效，这是验收标准 #2）。

## 3. manage-service 需要配套实现的接口

| 接口 | 行为 |
|---|---|
| `POST /api/v1/auth/login` | 校验成功后 `Set-Cookie` 会话 + `csrf_token`，响应体 `{ user }`（不再返回 token） |
| `POST /api/v1/auth/logout` | 吊销服务端会话，`Set-Cookie` 过期两条 Cookie；幂等 |
| `GET /api/v1/auth/me` | 已实现；cookie 模式下作为「会话恢复」入口，401 表示未登录 |
| 全部受保护接口 | 改为从会话 Cookie 鉴权；校验 `X-CSRF-Token` 与 `csrf_token` Cookie 一致（仅写方法） |
| 会话存储 | 服务端可吊销（登出/管理员踢出）、空闲超时滑动续期、绝对过期 |

迁移期兼容：login 在过渡版本可**同时**返回 token 并 `Set-Cookie`，前端按模式取用，便于灰度。

## 4. 前端切换步骤（后端就绪后）

1. 部署具备会话能力的 manage-service；
2. 前端构建注入 `VITE_AUTH_MODE=cookie`，并置空 `VITE_SERVICE_API`（同源部署；如跨域，由反向代理收敛为同源）；
3. 观察 `POST /api/v1/auth/logout` 调用率与 `/auth/me` 401 率确认会话生命周期正常；
4. 全量稳定一个迭代后，进入清理阶段。

> **默认值现状（manage-service c86c20c 落地后）**：生产构建（`.env.release`，
> `npm run build`）已把 `VITE_AUTH_MODE=cookie` 作为默认值，`VITE_SERVICE_API`
> 置空走同源；开发环境（`.env.development`）保持 `storage`，便于本地直连未开
> `AUTH_COOKIE_ENABLED` 的后端。切换仍是 env 治理：服务端开关
> `AUTH_COOKIE_ENABLED` 默认关闭，未开启前须以 `VITE_AUTH_MODE=storage` 覆盖
> 构建（Vite 中 process env 优先于 .env 文件），否则登录拿不到会话 Cookie 会
> 循环 401。

清理阶段（切换完成后单独提交）：

- 删除 `src/manage/auth.ts` 中 `storageSession` 分支与 `TOKEN_KEY`/`USER_KEY` 常量；
- 删除 `Authorization: Bearer` 注入逻辑与 `buildAiAuthHeaders` 的 Bearer 分支；
- 登录页提示用户「旧会话已失效，请重新登录」——旧 localStorage 令牌在服务端对应会话不存在时自然失效，前端不主动读取即可完成 localStorage 的“逻辑下线”（不主动清用户本地存储也可，键将永不再被读取）。

## 5. 回滚

`VITE_AUTH_MODE` 改回 `storage` 重新构建（以 process env 覆盖 `.env.release` 的 cookie 默认值）即可回到现状流程；服务端保留 Bearer 兼容期内两种模式可并存。

## 6. 验收对照（issue #3）

- [x] 浏览器中令牌不再出现在 localStorage / sessionStorage / 可读 JS 变量中 —— cookie 模式下令牌只在 HttpOnly Cookie，用户信息仅内存；
- [ ] 登出后原 Cookie 即使被复制也无法再调用受保护接口 —— 需服务端会话吊销（第 3 节），前端已接 `logout` 接口；
- [ ] 越权与 CSRF 场景有测试覆盖 —— 前端已覆盖 CSRF 回显与双模式单测（`src/manage/auth.test.ts`）；服务端 CSRF/越权测试随 manage-service 实现。
