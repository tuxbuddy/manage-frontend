// manage-service HTTP 客户端（issue #1 从 api.ts 拆出的公共底层）。
//
// 约定：
//   - 后端响应统一为 { code, message, data }；code === 0 成功；
//   - 会话由 src/manage/auth.ts 统一管理（issue #3）：默认 storage 模式沿用
//     localStorage manage_token + Bearer 头；VITE_AUTH_MODE=cookie 切换为
//     HttpOnly Cookie / BFF 会话（credentials + CSRF 双提交），令牌不再落地前端；
//   - 401 / code 1002 时清理会话并跳转 /manage/login。
//   - 各领域模块（同目录 *.ts）只经这里的 get/post/patch/put/del 发请求，
//     不各自 axios.create，保证拦截器与会话行为全站一致。
import axios from 'axios';
import { ElMessage as MessagePlugin } from 'element-plus';
import { AUTH_MODE, CSRF_HEADER_NAME, manageSession, readCsrfToken, redirectToLogin } from '../auth';

// 服务根路径：ai.ts（ai-service 反代）与命令执行 SSE 也用它拼绝对地址。
// 与 auth.ts 的 readViteEnv 同一读取逻辑（优先 import.meta.env，单测环境回落
// process.env；浏览器包体无 Node process，回落通道恒为 undefined 不生效）。
function readServiceBase(): string {
  // 注意必须直接写 import.meta.env 成员访问：Vite dev 的 importAnalysis 与
  // 生产构建的 define 只识别字面形态；解构 `const { env } = import.meta`
  // 会被原样保留导致运行时 env 恒 undefined。
  const viteEnv = import.meta.env as Record<string, string> | undefined;
  if (viteEnv?.VITE_SERVICE_API !== undefined) return viteEnv.VITE_SERVICE_API;
  const proc = (globalThis as { process?: { env?: Record<string, string> } }).process;
  return proc?.env?.VITE_SERVICE_API ?? '';
}
export const BASE_URL = readServiceBase();


interface Envelope<T> {
  code: number;
  message: string;
  data?: T;
  trace_id?: string;
}

// 401 / code 1002 的登录页跳转收敛到 auth.ts（restoreSession 同源逻辑共用一份）。

export const http = axios.create({
  baseURL: BASE_URL,
  timeout: 20000,
  // cookie 模式：会话在 HttpOnly Cookie 里，跨域访问 manage-service 时必须携带。
  // 同源（BFF）部署下该开关无副作用；storage 模式保持 axios 默认。
  withCredentials: AUTH_MODE === 'cookie',
});

/** 同一错误在 2 秒内只弹一次：一个页面常并发拉多个列表，5xx 会同时失败。 */
let lastToast = { text: '', at: 0 };
function toastOnce(text: string): boolean {
  const now = Date.now();
  if (lastToast.text === text && now - lastToast.at < 2000) return false;
  lastToast = { text, at: now };
  MessagePlugin.error(text);
  return true;
}

http.interceptors.request.use((config) => {
  if (AUTH_MODE === 'cookie') {
    // CSRF 双提交：回显非 HttpOnly 的 csrf_token Cookie（GET/HEAD 不需要）。
    const method = (config.method || 'get').toLowerCase();
    const csrf = readCsrfToken();
    if (csrf && method !== 'get' && method !== 'head') {
      config.headers[CSRF_HEADER_NAME] = csrf;
    }
    return config;
  }
  const token = manageSession.token();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (response) => {
    const body = response.data as Envelope<unknown>;
    if (body && typeof body === 'object' && 'code' in body && typeof body.code === 'number') {
      if (body.code !== 0) {
        if (body.code === 1002) {
          manageSession.clear();
          redirectToLogin();
        }
        return Promise.reject(new Error(body.message || '请求失败'));
      }
      return body.data as never;
    }
    // 文件下载（blob/arraybuffer）不是统一 envelope，原样返回。
    return body as never;
  },
  (error) => {
    if (error?.code === 'ERR_CANCELED') return Promise.reject(error);
    const status = error?.response?.status;
    const message = error?.response?.data?.message || error?.message || '网络错误';
    const url = String(error?.config?.url || '');
    const isLogin = url.includes('/api/v1/auth/login');
    if (status === 401) {
      if (!isLogin) {
        manageSession.clear();
        redirectToLogin();
      }
    }
    // Let read-only views distinguish revoked access from a transient failure
    // without passing Axios request headers or response bodies to the UI.
    const rejected = new Error(message) as Error & { notified?: boolean; status?: number; bizCode?: number };
    if (typeof status === 'number') rejected.status = status;
    const code = error?.response?.data?.code;
    if (Number.isSafeInteger(code)) rejected.bizCode = code;
    if (!isLogin && status !== 401 && error?.config?.manageInlineFailure !== true) {
      // 列表页原来把 5xx 吞成"暂无数据"，用户分不清"没有"和"加载失败"。
      // 这里统一提示一次，并给 Error 打标记，页面 catch 里的提示会自动让位。
      if (status >= 500) {
        rejected.notified = toastOnce(`服务暂时不可用（HTTP ${status}），请稍后重试`);
      } else if (!error?.response) {
        const isTimeout =
          error?.code === 'ECONNABORTED' || String(error?.message || '').toLowerCase().includes('timeout');
        rejected.notified = toastOnce(
          isTimeout ? '请求超时（超过 20 秒），请稍后重试' : '网络异常，请检查网络后重试',
        );
      }
    }
    return Promise.reject(rejected);
  },
);

// 响应拦截器已把 data 解包出来，这里收窄类型。
export function get<T>(url: string, params?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  return http.get(url, { params, signal }) as unknown as Promise<T>;
}
export function post<T>(url: string, data?: unknown, config?: { timeout?: number; manageInlineFailure?: boolean }): Promise<T> {
  return http.post(url, data ?? {}, config) as unknown as Promise<T>;
}
export function patch<T>(url: string, data?: unknown): Promise<T> {
  return http.patch(url, data ?? {}) as unknown as Promise<T>;
}
export function put<T>(url: string, data?: unknown): Promise<T> {
  return http.put(url, data ?? {}) as unknown as Promise<T>;
}
export function del<T>(url: string): Promise<T> {
  return http.delete(url) as unknown as Promise<T>;
}

// downloadFile 用带鉴权的请求下载文件，避免 <a href> 直链丢失凭据
// （storage 模式为 Authorization 头，cookie 模式为 HttpOnly Cookie）。
export async function downloadFile(url: string, filename: string): Promise<void> {
  const blob = (await http.get(url, { responseType: 'blob' })) as unknown as Blob;
  const objectURL = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectURL;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari/iOS 在 click 后同步 revokeObjectURL 可能取消下载；延迟释放对象 URL。
  window.setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
}
