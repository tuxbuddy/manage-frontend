/**
 * manage 控制台会话模块（issue #3 迁移的第一阶段）。
 *
 * 目标：令牌访问全部收敛到本模块，并提供 feature flag 双模式：
 *   - storage（默认，现状）：JWT 存 localStorage（manage_token），请求带
 *     `Authorization: Bearer`。XSS 可直接读走令牌，仅作迁移期保留。
 *   - cookie（BFF 会话）：令牌永不落地前端。登录由 manage-service 签发
 *     HttpOnly + Secure + SameSite=Lax 会话 Cookie；浏览器自动携带
 *     （fetch 需 credentials: 'include'），CSRF 用「双提交令牌」——服务端
 *     另发一个非 HttpOnly 的 csrf_token Cookie，前端回显到 X-CSRF-Token。
 *
 * 后端（manage-service）配套接口已随 c86c20c 落地（登录签发会话 + CSRF Cookie、
 * /auth/logout 吊销、/auth/me 会话恢复），详见 docs/auth-cookie-migration.md。
 *
 * 默认值：生产构建（.env.release）已切 VITE_AUTH_MODE=cookie；开发环境保持
 * storage 便于本地直连未开会话开关的后端。切换的灰度与回滚均为构建期 env
 * 治理（process env 覆盖 .env 文件），见迁移文档第 4/5 节。
 */

import { shallowRef } from 'vue';

export type AuthMode = 'storage' | 'cookie';

/** 读取 VITE_AUTH_MODE；非法值一律回落 storage（不破坏现有流程）。 */
export function resolveAuthMode(raw: unknown): AuthMode {
  return raw === 'cookie' ? 'cookie' : 'storage';
}

/**
 * 读取构建期注入的环境变量：优先 Vite 注入的 import.meta.env，单测环境回落
 * process.env（vi.stubEnv 对动态重导入模块的 import.meta.env 不生效，见
 * auth.test.ts 的模式切换用法）。浏览器包体没有 Node 的 process，经
 * globalThis 间接读取（无则返回 undefined）。
 */
function readViteEnv(name: string): string | undefined {
  // 必须直接写 import.meta.env 成员访问（不能解构 import.meta）：Vite dev 的
  // importAnalysis 与生产构建 define 只识别字面 `import.meta.env`。
  const viteEnv = import.meta.env as Record<string, string> | undefined;
  if (viteEnv?.[name] !== undefined) return viteEnv[name];
  const proc = (globalThis as { process?: { env?: Record<string, string> } }).process;
  return proc?.env?.[name];
}

/** 读取 VITE_AUTH_MODE 原始值：优先 Vite 注入的 import.meta.env，单测环境回落 process.env。 */
function readRawAuthMode(): unknown {
  return readViteEnv('VITE_AUTH_MODE');
}

export const AUTH_MODE: AuthMode = resolveAuthMode(readRawAuthMode());

/** storage 模式专用键名（与旧控制面 token 完全隔离）。 */
export const TOKEN_KEY = 'manage_token';
export const USER_KEY = 'manage_user';

/**
 * cookie 模式契约锚点（与 manage-service internal/transport/http/middleware/session.go
 * 的 SessionCookieName / CSRFCookieName 逐字对齐，后端改名即前后端联动失配）：
 *   - manage_session：HttpOnly 会话，前端永不读取（JS 不可见），常量仅供契约测试锚定；
 *   - csrf_token：非 HttpOnly 双提交 Cookie，前端回显到请求头。
 */
export const SESSION_COOKIE_NAME = 'manage_session';
export const CSRF_COOKIE_NAME = 'csrf_token';
export const CSRF_HEADER_NAME = 'X-CSRF-Token';

/**
 * manage-service 根地址（与 api/client.ts 的 BASE_URL 读同一 VITE_SERVICE_API）。
 * auth.ts 处于 api 层下层（client.ts 反向依赖本模块），不能反向 import，这里
 * 用同一读取逻辑（readViteEnv 双通道）；auth.contract.test.ts 会锚定两者取值一致。
 */
const SERVICE_BASE = (readViteEnv('VITE_SERVICE_API') ?? '').replace(/\/$/, '');

export interface ManageUser {
  id: number;
  username: string;
  display_name: string;
  is_super_admin: boolean;
  status: number;
  created_at: number;
  /** 是否已绑定当前统一身份（Zeus）；超管在用户管理中显式绑定。 */
  oidc_bound?: boolean;
  /** 统一身份 subject（Zeus 用户编号），仅已绑定时返回。 */
  oidc_sub?: string;
}

export interface ManageSession {
  /** storage 模式返回 JWT；cookie 模式恒为 ''（令牌对 JS 不可见）。 */
  token(): string;
  user(): ManageUser | null;
  /** 登录/会话恢复时调用。cookie 模式忽略 token（令牌只存在 HttpOnly Cookie）。 */
  save(token: string | undefined, user: ManageUser): void;
  /** 仅清理前端可读状态；cookie 模式的登出须经 manageApi.logout() 让服务端吊销会话。 */
  clear(): void;
  /** 前端可判断的“已登录”口径：storage 看 token，cookie 看内存中的用户。 */
  isAuthenticated(): boolean;
}

// ---------------- storage 模式（现状行为，原样迁移自 api.ts） ----------------

const storageSession: ManageSession = {
  token: (): string => localStorage.getItem(TOKEN_KEY) || '',
  user: (): ManageUser | null => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as ManageUser) : null;
    } catch {
      return null;
    }
  },
  save(token: string | undefined, user: ManageUser): void {
    if (typeof token === 'string' && token) {
      localStorage.setItem(TOKEN_KEY, token);
    }
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  isAuthenticated: (): boolean => !!localStorage.getItem(TOKEN_KEY),
};

// ---------------- cookie 模式（BFF 会话脚手架） ----------------

// 内存缓存用户信息：仅运行期可读，不落 localStorage/sessionStorage。
// 使用 shallowRef 而非普通变量：cookie 模式下 restoreSession 是异步的，
// 布局/侧栏/页面里的 computed(() => manageSession.user()) 必须能在 /auth/me
// 恢复用户后自动重新求值，否则整页刷新后超管菜单与权限判断会被缓存为 null。
const cookieUser = shallowRef<ManageUser | null>(null);

const cookieSession: ManageSession = {
  token: (): string => '',
  user: (): ManageUser | null => cookieUser.value,
  save(_token: string | undefined, user: ManageUser): void {
    cookieUser.value = user;
  },
  clear(): void {
    cookieUser.value = null;
  },
  isAuthenticated: (): boolean => cookieUser.value !== null,
};

export const manageSession: ManageSession = AUTH_MODE === 'cookie' ? cookieSession : storageSession;

// ---------------- fetch/axios 共用的鉴权注入 ----------------

/** 读取非 HttpOnly 的 CSRF Cookie（document.cookie 中不含 HttpOnly 项）。 */
export function readCsrfToken(cookieStr: string = document.cookie): string {
  const entry = cookieStr
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CSRF_COOKIE_NAME}=`));
  return entry ? decodeURIComponent(entry.slice(CSRF_COOKIE_NAME.length + 1)) : '';
}

/**
 * 为原生 fetch 请求注入当前模式的鉴权配置：
 *   - storage：Authorization: Bearer（无令牌时不注入，行为同 service/ai.ts 现状）；
 *   - cookie：credentials: 'include' 让浏览器携带 HttpOnly 会话，
 *     非 GET/HEAD 附加 X-CSRF-Token（双提交）。
 */
export function authFetchOptions(init: RequestInit = {}): RequestInit {
  if (AUTH_MODE === 'cookie') {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
    const method = (init.method || 'GET').toUpperCase();
    const csrf = readCsrfToken();
    if (csrf && method !== 'GET' && method !== 'HEAD') {
      headers[CSRF_HEADER_NAME] = csrf;
    }
    return { ...init, credentials: 'include', headers };
  }
  const token = manageSession.token();
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return { ...init, headers };
}

/**
 * SSE/手动 fetch 专用的请求头与 credentials 组合（供调用方自行展开）。
 * storage 模式行为与 buildAiAuthHeaders 现状一致；cookie 模式返回 CSRF 头，
 * 调用方还需设置 credentials: AUTH_FETCH_CREDENTIALS。
 */
export const AUTH_FETCH_CREDENTIALS: RequestCredentials = AUTH_MODE === 'cookie' ? 'include' : 'same-origin';

export function buildAuthHeaders(): Record<string, string> {
  if (AUTH_MODE === 'cookie') {
    const csrf = readCsrfToken();
    return csrf ? { [CSRF_HEADER_NAME]: csrf } : {};
  }
  const token = manageSession.token();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ---------------- 会话恢复与登录跳转（cookie 模式收尾） ----------------

/**
 * 跳转登录页（hash 路由）。401 / 会话恢复失败统一落到这里；
 * 已在登录页时不重复触发，避免与路由守卫互相踩踏。
 * 当前位于站内深链（如 #/manage/instances/1?tab=x）时把路径写入 redirect
 * query，本地登录与统一身份登录成功后都回到原页面。
 */
export function redirectToLogin(): void {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash.startsWith('/manage/login')) return;
  const redirect = hash.startsWith('/') && !hash.startsWith('//') ? hash : '';
  window.location.hash = redirect
    ? `#/manage/login?redirect=${encodeURIComponent(redirect)}`
    : '#/manage/login';
}

/**
 * 会话恢复（应用启动/页面刷新时由布局层调用）：
 *   - storage 模式：令牌与用户都在 localStorage，直接同步取用，缺失即跳登录；
 *   - cookie 模式：HttpOnly 会话前端读不到，唯一恢复入口是
 *     GET /api/v1/auth/me（manage-service 以会话 Cookie 鉴权，401 表示
 *     未登录/空闲超时/绝对过期/被吊销）。成功把 user 放回内存（不写任何
 *     storage）；401、业务失败或网络异常一律按未登录处理——清内存用户并跳
 *     登录页。残留的过期 csrf_token Cookie 无需 JS 清理：会话已失效时双提交
 *     值本身无意义（写请求仍被 401/403 拒绝），下次登录服务端会重新签发覆盖；
 *     manage_session 是 HttpOnly，JS 本就清不掉。
 *
 * 返回恢复出的用户；失败返回 null（跳转已在函数内完成，调用方无需重复处理）。
 */
export interface RestoreSessionOptions {
  /** 失败时是否自动跳转登录页；默认 true。SSO 回调页传 false 以自行展示错误态。 */
  redirectOnFail?: boolean;
}

export async function restoreSession(options: RestoreSessionOptions = {}): Promise<ManageUser | null> {
  const redirectOnFail = options.redirectOnFail !== false;
  if (AUTH_MODE !== 'cookie') {
    const user = manageSession.user();
    if (!user && redirectOnFail) redirectToLogin();
    return user;
  }
  if (manageSession.isAuthenticated()) return manageSession.user();
  try {
    // authFetchOptions 注入 credentials: 'include'，浏览器自动携带会话 Cookie。
    const response = await fetch(`${SERVICE_BASE}/api/v1/auth/me`, authFetchOptions({ method: 'GET' }));
    const body = (await response.json().catch(() => null)) as
      | { code?: number; data?: { user?: ManageUser } }
      | null;
    if (response.ok && body && body.code === 0 && body.data?.user) {
      // cookie 模式 save 忽略 token，仅写内存；此处本就无 token（GET /auth/me 不回传）。
      manageSession.save(undefined, body.data.user);
      return manageSession.user();
    }
  } catch {
    // 网络异常与 401 同样按未登录处理，走统一清理 + 跳登录。
  }
  manageSession.clear();
  if (redirectOnFail) redirectToLogin();
  return null;
}
