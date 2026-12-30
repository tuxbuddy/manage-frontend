/**
 * ai-service v2 AI 客户端：路径保持相对（/api/v2/ai），dev 经 vite 代理转发
 * 到 ai-service（VITE_AI_TARGET，缺省 127.0.0.1:8000）；鉴权统一由
 * src/manage/auth.ts 提供——storage 模式带 manage-service 登录 JWT
 * （Authorization: Bearer，ai-service 以同密钥 HS256 校验）；cookie 模式
 * 带 credentials: include + CSRF 回显头，由网关/BFF 转换成服务间凭据。
 */
import { AUTH_FETCH_CREDENTIALS, authFetchOptions, buildAuthHeaders } from '@/manage/auth';
import { AiHttpError } from '@/pages/ai/utils/aiErrors';

/** v2 ai 接口前缀 */
export const AI_V2_PREFIX = '/api/v2/ai';

/** 流式对话 URL：Chat.vue 用原生 fetch 直读 ReadableStream */
export const AI_CHAT_STREAM_URL = `${AI_V2_PREFIX}/chat`;

// 历史 envelope 兼容：ai-service 响应统一 {code, message, data}，成功拆包取 data。
export function normalizeApiBody<T = unknown>(body: unknown): T {
  if (body !== null && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    if (typeof b.code === 'number' && b.code === 0 && 'data' in b && b.data !== undefined) {
      return b.data as T;
    }
  }
  return body as T;
}

function buildQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

async function call<T = unknown>(opts: {
  url: string;
  method: 'get' | 'post' | 'delete';
  params?: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<T> {
  // 参数位置按 ai-service 契约区分：GET 与 DELETE 从 query 取参（DELETE
  // /attachments 只读 query.attachment_id，放 body 会抛 MISSING_ATTACHMENT_ID），
  // POST（rename/pin/delete/cancel/confirm）从 JSON 请求体取参。
  const useQuery = opts.method === 'get' || opts.method === 'delete';
  const params = opts.params ?? {};
  const response = await fetch(useQuery ? `${opts.url}${buildQuery(params)}` : opts.url, {
    ...authFetchOptions({
      method: opts.method.toUpperCase(),
      signal: opts.signal,
      headers: opts.method === 'delete' ? {} : { 'Content-Type': 'application/json' },
    }),
    ...(useQuery ? {} : { body: JSON.stringify(params) }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // ai-service envelope 用 msg，兼容历史 message 字段；否则真实原因会被吞成通用文案。
    const envelope = body as { msg?: string; message?: string } | null;
    const message = envelope?.msg || envelope?.message || `请求失败（${response.status}）`;
    throw new AiHttpError(response.status, message);
  }
  return normalizeApiBody<T>(body);
}

const aiApi = {
  /** 分页会话列表 */
  getSessionsList(params: { page: number; limit: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Number(params.limit) || 30);
    const offset = (page - 1) * limit;
    return call({
      url: `${AI_V2_PREFIX}/sessions`,
      method: 'get',
      params: { limit, offset },
    });
  },

  /** 关键词搜索会话 */
  searchSessions(params: { keyword: string; limit: number }) {
    return call({ url: `${AI_V2_PREFIX}/sessions/search`, method: 'get', params });
  },

  /** 会话详情 */
  getSession(sessionId: string, signal?: AbortSignal, projectId?: number) {
    return call({
      url: `${AI_V2_PREFIX}/sessions/detail`,
      signal,
      method: 'get',
      params: { session_id: sessionId, project_id: projectId && projectId > 0 && Number.isSafeInteger(projectId) ? projectId : undefined },
    });
  },

  /** 删除会话 */
  deleteSession(sessionId: string) {
    return call({
      url: `${AI_V2_PREFIX}/sessions/delete`,
      method: 'post',
      params: { session_id: sessionId },
    });
  },

  /** 会话摘要 */
  getSessionSummary(sessionId: string) {
    return call({
      url: `${AI_V2_PREFIX}/sessions/summary`,
      method: 'get',
      params: { session_id: sessionId },
    });
  },

  /** 模型分类 */
  getModels() {
    return call({ url: `${AI_V2_PREFIX}/models`, method: 'get' });
  },

  /** 首页建议问题：后端返回 {questions: [{question, category}]} */
  getSuggestedQuestions() {
    return call({ url: `${AI_V2_PREFIX}/suggested-questions`, method: 'get' });
  },

  /** 取消会话 */
  cancelChat(data: { session_id: string }) {
    return call({ url: `${AI_V2_PREFIX}/chat/cancel`, method: 'post', params: data });
  },

  /**
   * 确认对话：同时送两套契约——
   * approved（现行二元）与 selected_values/input_text/cancelled（原版多选/自由输入）。
   * 后端以 selected_values/cancelled 为准，老控制台只发 approved 也能工作。
   */
  confirmChat(data: {
    confirm_id: string;
    approved?: boolean;
    selected_values?: string[];
    input_text?: string | null;
    cancelled?: boolean;
  }) {
    return call({ url: `${AI_V2_PREFIX}/confirm`, method: 'post', params: data });
  },

  /** 工具目录：内置 + MCP，供"工具"面板渲染开关与风险标记 */
  getTools() {
    return call({ url: `${AI_V2_PREFIX}/tools`, method: 'get' });
  },

  /** 会话置顶（服务端持久化，跨设备一致；localStorage 只作降级） */
  pinSession(data: { session_id: string; pinned: boolean }) {
    return call({ url: `${AI_V2_PREFIX}/sessions/pin`, method: 'post', params: data });
  },

  /** 知识库语料清单（引用溯源面板用） */
  getRagDocuments() {
    return call({ url: `${AI_V2_PREFIX}/rag/documents`, method: 'get' });
  },

  /** 某文档某块全文：引用卡「查看原文」 */
  getRagChunk(params: { doc: string; index: number }) {
    return call({ url: `${AI_V2_PREFIX}/rag/chunk`, method: 'get', params });
  },

  /** 会话重命名（标题 ≤64 字，空标题后端拒绝） */
  renameSession(data: { session_id: string; title: string }) {
    return call({ url: `${AI_V2_PREFIX}/sessions/rename`, method: 'post', params: data });
  },

  /** 用户偏好：启用的 MCP 工具 */
  getPreferences() {
    return call({ url: `${AI_V2_PREFIX}/preferences`, method: 'get' });
  },

  setPreferences(data: { enabled_mcp_tools: string[] }) {
    return call({ url: `${AI_V2_PREFIX}/preferences`, method: 'post', params: data });
  },

  /** 附件上传：multipart 走原生 fetch（axios/JSON 封装不适用） */
  async uploadAttachment(file: File): Promise<{ attachment: { id: string; name: string; size: number; kind: string; mime: string }; preview: string }> {
    const form = new FormData();
    form.append('file', file);
    const response = await fetch(`${AI_V2_PREFIX}/attachments`, {
      ...authFetchOptions({ method: 'POST' }),
      body: form,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const envelope = body as { msg?: string; message?: string } | null;
      throw new Error(envelope?.msg || envelope?.message || `上传失败（${response.status}）`);
    }
    return normalizeApiBody<{ attachment: { id: string; name: string; size: number; kind: string; mime: string }; preview: string }>(body);
  },

  deleteAttachment(attachmentId: string) {
    return call({ url: `${AI_V2_PREFIX}/attachments`, method: 'delete', params: { attachment_id: attachmentId } });
  },
};

/**
 * SSE 流式对话需要原生 fetch 直读 ReadableStream，无法走 axios。
 * 头部与 credentials 由 src/manage/auth.ts 按当前 AUTH_MODE 统一给出：
 * storage 模式仍是 manage-service 登录 JWT 的 Authorization: Bearer；
 * cookie 模式返回 CSRF 回显头，调用方需携带 credentials: AI_FETCH_CREDENTIALS。
 */
export function buildAiAuthHeaders(): Record<string, string> {
  try {
    return buildAuthHeaders();
  } catch {
    // manageSession 读取失败时按未登录处理，交由后端 401 兜底。
  }
  return {};
}

/** fetch credentials 取值随 AUTH_MODE 变化（cookie 模式必须 include 才带 HttpOnly 会话）。 */
export const AI_FETCH_CREDENTIALS = AUTH_FETCH_CREDENTIALS;

export default aiApi;
