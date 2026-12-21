// ==================== AI ====================
//
// issue #1 从 api.ts 拆出。两代 AI 客户端都在这里：
//   - aiLegacyApi：manage-service 内置 AI（/api/v1/ai/*），含仓库 AI 分析入口
//     与 SSE 流式对话（repository.ts 的分析接口共用 LegacyAISession 契约）；
//   - aiApi：ai-service 独立部署（控制台经 Nginx /ai/ 反代，/api/v2/ai），
//     信封为 { code, msg, data }；JWT 与 manage-service 共用同一密钥签发，
//     直接透传 manage_token。
import { authFetchOptions } from '../auth';
import { BASE_URL, http, del, get, post } from './client';

export interface LegacyAISession {
  id: number;
  title: string;
  project_id: number;
  created_at: number;
  updated_at: number;
}

export interface LegacyAIAttachment {
  id: number;
  session_id: number;
  message_id: number;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  created_at: number;
}

export interface LegacyAIMessage {
  id: number;
  role: string;
  content: string;
  created_at: number;
  attachments?: LegacyAIAttachment[];
}

type SSEParser = {
  feed: (chunk: string) => void;
  finish: () => void;
};

/**
 * 增量 SSE 解析器：跨网络分片缓存行、按空行派发事件、支持多行 data，
 * 流结束时冲刷末尾无换行事件。此前每个 data: 行立即解析，丢掉末尾
 * 无换行事件且无法处理标准多行 data。
 */
function createSSEParser(onEvent: (event: string, data: string) => void): SSEParser {
  let buffer = '';
  let event = '';
  let dataLines: string[] = [];

  const dispatch = () => {
    if (dataLines.length > 0) {
      onEvent(event, dataLines.join('\n'));
    }
    event = '';
    dataLines = [];
  };

  const processLine = (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return; // 心跳注释行
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
      return;
    }
    if (line.startsWith('data:')) {
      const value = line.slice(5);
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
    }
  };

  return {
    feed(chunk: string) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.forEach(processLine);
    },
    finish() {
      if (buffer) {
        processLine(buffer);
        buffer = '';
      }
      dispatch();
    },
  };
}

export const aiLegacyApi = {
  config: () => get<{ configured: boolean; model: string }>('/api/v1/ai/config'),
  listSessions: () => get<{ list: LegacyAISession[] }>('/api/v1/ai/sessions'),
  createSession: (data: { project_id?: number; title?: string }) =>
    post<{ session: LegacyAISession }>('/api/v1/ai/sessions', data),
  searchSessions: (keyword: string) =>
    get<{ list: LegacyAISession[] }>('/api/v1/ai/sessions/search', { keyword }),
  cancelSession: (id: number) => post<{ cancelled: boolean }>(`/api/v1/ai/sessions/${id}/cancel`),
  getSession: (id: number) =>
    get<{ session: LegacyAISession; messages: LegacyAIMessage[] }>(`/api/v1/ai/sessions/${id}`),
  summary: (id: number) =>
    get<{ session: LegacyAISession; message_count: number; last_message: string }>(
      `/api/v1/ai/sessions/${id}/summary`),
  suggestions: () => get<{ list: string[] }>('/api/v1/ai/suggestions'),
  deleteSession: (id: number) => del<{ ok: boolean }>(`/api/v1/ai/sessions/${id}`),
  uploadAttachment: (sessionId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return http.post(`/api/v1/ai/sessions/${sessionId}/attachments`, form) as unknown as Promise<{
      attachment: LegacyAIAttachment;
    }>;
  },
  listAttachments: (sessionId: number) =>
    get<{ list: LegacyAIAttachment[] }>(`/api/v1/ai/sessions/${sessionId}/attachments`),
  deleteAttachment: (attachmentId: number) =>
    del<{ ok: boolean }>(`/api/v1/ai/attachments/${attachmentId}`),
  downloadAttachment: async (attachmentId: number): Promise<Blob> => {
    const response = await http.get(`/api/v1/ai/attachments/${attachmentId}/download`, {
      responseType: 'blob',
    });
    return response as unknown as Blob;
  },
  // AI 分析由上游模型生成，单次调用 20~60s，必须放宽超时，否则会被全局 20s 打断。
  analyzeRepository: (repositoryId: number) =>
    post<{ session: LegacyAISession; answer: string }>(`/api/v1/repositories/${repositoryId}/ai-analysis`, {}, { timeout: 180000 }),
  chatStream: async (
    payload: {
      session_id: number;
      project_id?: number;
      title?: string;
      message: string;
      attachment_ids?: number[];
    },
    handlers: {
      onSession?: (id: number) => void;
      onDelta: (delta: string) => void;
      onError?: (message: string) => void;
    },
  ) => {
    const response = await fetch(`${BASE_URL}/api/v1/ai/chat`, {
      ...authFetchOptions({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
      body: JSON.stringify(payload),
    });
    if (!response.ok || !response.body) {
      const text = await response.text();
      throw new Error(text || `HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSSEParser((event, data) => {
      if (data.trim() === '[DONE]') return;
      try {
        const parsed = JSON.parse(data);
        if (event === 'session' && parsed.session_id) {
          handlers.onSession?.(parsed.session_id);
        } else if (event === 'error') {
          handlers.onError?.(parsed.error || 'AI 调用失败');
        } else if (parsed.delta) {
          handlers.onDelta(parsed.delta);
        }
      } catch {
        // ignore malformed keep-alive lines
      }
    });
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.feed(decoder.decode(value, { stream: true }));
    }
    parser.feed(decoder.decode());
    parser.finish();
  },
};

// ==================== AI 助手（ai-service，/api/v2/ai）====================

export interface AISession {
  session_id: string;
  user_id?: string;
  user_full_name?: string;
  summary?: string;
  status?: number;
  created_at?: string;
  updated_at?: string;
}

export interface AIMessage {
  id: number;
  session_id?: string;
  message_id?: string;
  role: string;
  content: string;
  reasoning?: string;
  timestamp?: number;
}

const AI_BASE = `${BASE_URL}/ai/api/v2/ai`;

async function aiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${AI_BASE}${path}`, {
    ...authFetchOptions({
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    }),
  });
  const text = await response.text();
  let parsed: { code?: number; msg?: string; data?: T } = {};
  try {
    parsed = JSON.parse(text) as { code?: number; msg?: string; data?: T };
  } catch {
    throw new Error(text || `HTTP ${response.status}`);
  }
  if (!response.ok || (parsed.code !== 0 && parsed.code !== undefined)) {
    throw new Error(parsed.msg || `HTTP ${response.status}`);
  }
  return parsed.data as T;
}

export const aiApi = {
  models: () => aiRequest<{ models?: unknown[] }>('/models'),
  suggestions: () => aiRequest<{ questions: string[] }>('/suggested-questions'),
  listSessions: (limit = 30) => aiRequest<{ sessions: AISession[] }>(`/sessions?limit=${limit}`),
  searchSessions: (keyword: string) =>
    aiRequest<{ sessions: AISession[] }>(`/sessions/search?keyword=${encodeURIComponent(keyword)}`),
  sessionDetail: (sessionId: string) =>
    aiRequest<{ session: AISession; messages: AIMessage[] }>(
      `/sessions/detail?session_id=${encodeURIComponent(sessionId)}`,
    ),
  sessionSummary: (sessionId: string) =>
    aiRequest<{ session_id: string; summary?: string }>(
      `/sessions/summary?session_id=${encodeURIComponent(sessionId)}`,
    ),
  deleteSession: (sessionId: string) =>
    aiRequest<{ ok?: boolean }>('/sessions/delete', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
  cancelChat: (sessionId: string) =>
    aiRequest<{ cancel_requested?: boolean }>('/chat/cancel', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
  chatStream: (
    payload: {
      session_id?: string;
      messages: { role: string; content: string }[];
      stream: boolean;
    },
    handlers: {
      onSession?: (id: string) => void;
      onDelta: (delta: string) => void;
      onThinking?: (delta: string) => void;
      onTool?: (name: string) => void;
      onError?: (message: string) => void;
    },
  ): Promise<void> =>
    new Promise<void>((resolve) => {
      void (async () => {
        try {
          const response = await fetch(`${AI_BASE}/chat`, {
            ...authFetchOptions({
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
            }),
            body: JSON.stringify(payload),
          });
          if (!response.ok || !response.body) {
            const text = await response.text();
            handlers.onError?.(text || `HTTP ${response.status}`);
            return;
          }
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          const parser = createSSEParser((event, data) => {
            let parsed: Record<string, unknown> = {};
            try {
              parsed = JSON.parse(data) as Record<string, unknown>;
            } catch {
              return;
            }
            if (event === 'data' && typeof parsed.session_id === 'string') {
              handlers.onSession?.(parsed.session_id);
            } else if (event === 'text' && typeof parsed.delta === 'string') {
              handlers.onDelta(parsed.delta);
            } else if (event === 'thinking' && typeof parsed.delta === 'string') {
              handlers.onThinking?.(parsed.delta);
            } else if (event === 'tool_call' && typeof parsed.tool_name === 'string') {
              handlers.onTool?.(parsed.tool_name);
            } else if (event === 'error') {
              handlers.onError?.(String(parsed.message ?? '对话失败'));
            }
          });
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parser.feed(decoder.decode(value, { stream: true }));
          }
          parser.feed(decoder.decode());
          parser.finish();
        } catch (error) {
          // 网络异常 / 读取中断 / 中止：必须回调 onError 并 resolve，
          // 此前异步 IIFE 未捕获拒绝，Promise 永不结束导致界面一直加载。
          handlers.onError?.(error instanceof Error ? error.message : String(error));
        } finally {
          resolve();
        }
      })();
    }),
};
