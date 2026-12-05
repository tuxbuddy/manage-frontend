
import { fetchApi } from '@/utils/http';
import { getUserStore } from '@/store/modules/user';

/** v2 ai 接口前缀 */
export const AI_V2_PREFIX = '/api/v2/ai';

/** 流式对话 URL：Chat.vue 用原生 fetch 直读 ReadableStream */
export const AI_CHAT_STREAM_URL = `${AI_V2_PREFIX}/chat`;

function call<T = unknown>(opts: {
  url: string;
  method: 'get' | 'post' | 'delete';
  params?: Record<string, unknown>;
  showError?: boolean;
  other?: { showLoading?: boolean; isBlob?: boolean };
  headers?: Record<string, unknown>;
  timeout?: number;
}): Promise<T> {
  const merged = {
    showError: false,
    ...opts,
    params: opts.params ?? {},
    other: { showLoading: false, isBlob: false, ...(opts.other ?? {}) },
  };
  return fetchApi(merged as unknown as Parameters<typeof fetchApi>[0]) as unknown as Promise<T>;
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

  /** 确认对话 */
  confirmChat(data: {
    confirm_id: string;
    session_id: string;
    selected_values: string[];
    input_text: string | null;
    cancelled: boolean;
  }) {
    return call({ url: `${AI_V2_PREFIX}/confirm`, method: 'post', params: data });
  },
};

/**
 * SSE 流式对话需要原生 fetch 直读 ReadableStream，无法走 axios。
 * 把主项目鉴权 header（动态字段名 + token）拼一份，供 Chat.vue 直接拼 fetch 请求。
 */
export function buildAiAuthHeaders(): Record<string, string> {
  try {
    const { token, requestHeader } = getUserStore();
    if (token && requestHeader) {
      return { [requestHeader]: token };
    }
  } catch {
  }
  return {};
}

// 历史 envelope 兼容
export function normalizeApiBody<T = unknown>(body: unknown): T {
  if (body !== null && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    if (typeof b.code === 'number' && b.code === 0 && 'data' in b && b.data !== undefined) {
      return b.data as T;
    }
  }
  return body as T;
}

export default aiApi;
