/**
 * ai-service v2 AI 客户端：路径保持相对（/api/v2/ai），dev 经 vite 代理转发
 * 到 ai-service（VITE_AI_TARGET，缺省 127.0.0.1:8000）；鉴权统一用 manage-service
 * 登录签发的 JWT（Authorization: Bearer），ai-service 以同密钥 HS256 校验。
 */
import { manageSession } from '@/manage/api';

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
}): Promise<T> {
  const token = manageSession.token();
  // 读写分离：ai-service 的 GET 从 query 取参，POST（delete/cancel/confirm）
  // 一律 json.Unmarshal 请求体。此前统一拼 query，导致三个写接口恒 400。
  const isRead = opts.method === 'get';
  const params = opts.params ?? {};
  const response = await fetch(isRead ? `${opts.url}${buildQuery(params)}` : opts.url, {
    method: opts.method.toUpperCase(),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(isRead ? {} : { body: JSON.stringify(params) }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // ai-service envelope 用 msg，兼容历史 message 字段；否则真实原因会被吞成通用文案。
    const envelope = body as { msg?: string; message?: string } | null;
    const message = envelope?.msg || envelope?.message || `请求失败（${response.status}）`;
    throw new Error(message);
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
  getSession(sessionId: string) {
    return call({
      url: `${AI_V2_PREFIX}/sessions/detail`,
      method: 'get',
      params: { session_id: sessionId },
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

  /** 确认对话：后端 contract 为 confirm_id + approved，批准后由服务端执行挂起的工具调用 */
  confirmChat(data: { confirm_id: string; approved: boolean }) {
    return call({ url: `${AI_V2_PREFIX}/confirm`, method: 'post', params: data });
  },
};

/**
 * SSE 流式对话需要原生 fetch 直读 ReadableStream，无法走 axios。
 * 这里把 manage-service 登录 JWT 以 Authorization: Bearer 提供给 Chat.vue 拼 fetch 请求。
 */
export function buildAiAuthHeaders(): Record<string, string> {
  try {
    const token = manageSession.token();
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // manageSession 读取失败时按未登录处理，交由后端 401 兜底。
  }
  return {};
}

export default aiApi;
