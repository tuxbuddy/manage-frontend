/**
 * OIDC 统一身份登录的前端辅助单源：错误码文案、return_to 校验与跳转地址。
 * 与 manage-service internal/app/auth/oidc_errors.go / parity/oidc.go 保持同一口径。
 */

/** 统一错误码文案映射（账号/认证无关的通用文案；与设计文档 §4.3 逐字对齐）。 */
export const OIDC_ERROR_MESSAGES: Record<string, string> = {
  sso_disabled: '统一身份登录未启用，请使用本地账号',
  state_invalid: '登录请求已过期或无效，请重新登录',
  idp_error: '统一身份认证未完成（拒绝 / 取消），请重试',
  exchange_failed: '统一身份校验失败，请重新登录；持续失败请联系管理员',
  id_token_invalid: '统一身份返回的凭据无效',
  provider_unavailable: '统一身份服务暂时不可用，请稍后再试',
  account_disabled: '账号已停用，请联系管理员',
  account_link_denied: '该统一身份尚未绑定本地账号，请联系管理员',
  internal_error: '登录失败，请稍后再试',
};

/** 把 URL 里的 sso_error code 映射为中文文案；未知/空值回落 internal_error。 */
export function oidcErrorMessage(code: unknown): string {
  if (typeof code === 'string' && Object.prototype.hasOwnProperty.call(OIDC_ERROR_MESSAGES, code)) {
    return OIDC_ERROR_MESSAGES[code];
  }
  return OIDC_ERROR_MESSAGES.internal_error;
}

/**
 * 校验站内回跳路径（以 / 开头、非 //、无反斜杠/控制字符、长度 ≤512）；
 * 额外排除登录和过渡页，避免回调后重新发起授权。
 */
export function sanitizeReturnTo(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.includes('\\') || v.length > 512) {
    return '';
  }
  for (let i = 0; i < v.length; i += 1) {
    const c = v.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return '';
  }
  const path = v.split(/[?#]/, 1)[0];
  if (/^\/(?:login|manage\/(?:login|sso))(?:\/|$)/i.test(path)) return '';
  return v;
}

/** 只把当前已授权的部门编号放进 fragment。Ark 独立核对登录身份、部门和角色。 */
export function arkConsoleLink(origin: unknown, enabled: boolean, allowed: boolean, projectId = 0): string {
  if (!enabled || !allowed || !Number.isSafeInteger(projectId) || projectId < 0 || typeof origin !== 'string' || !/^https:\/\/[^\s/@?#\\]+\/?$/i.test(origin)) {
    return '';
  }
  try {
    const url = new URL(origin);
    if (!url.hostname || url.port === '0') return '';
    const scope = projectId ? `?project_id=${projectId}` : '';
    return `${url.origin}/#/sso/redirect${scope}`;
  } catch {
    return '';
  }
}

/** 发起统一身份登录的全页 302 地址（可带站内回跳路径 redirect）。 */
export function oidcLoginUrl(returnTo?: unknown): string {
  const redirect = sanitizeReturnTo(returnTo);
  return `/api/v1/auth/oidc/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}`;
}

/** SSO 发起过渡页 / 回调落地页（hash 路由路径）。 */
export const SSO_REDIRECT_PATH = '/manage/sso/redirect';
export const SSO_CALLBACK_PATH = '/manage/sso/callback';
/** 默认登录落地页。 */
export const DEFAULT_LOGIN_TARGET = '/manage/workbench';

/** 回调成功后要进入的站内目标（非法值回落默认落地）。 */
export function safePostLoginTarget(raw: unknown): string {
  return sanitizeReturnTo(raw) || DEFAULT_LOGIN_TARGET;
}

/** 进入 SSO 发起过渡页的路由位置（保留 redirect query）。 */
export function ssoRedirectLocation(returnTo?: unknown): { path: string; query: Record<string, string> } {
  const redirect = sanitizeReturnTo(returnTo);
  return { path: SSO_REDIRECT_PATH, query: redirect ? { redirect } : {} };
}

/** 发起统一身份登出的全页 302 地址（服务端清本地会话后跳 zeus endsession）。 */
export const OIDC_LOGOUT_URL = '/api/v1/auth/oidc/logout';
