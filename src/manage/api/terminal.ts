// ==================== 远程终端（会话式 shell） ====================
//
// 对接 manage-service internal/transport/http/parity/terminal.go：
//   POST /api/v1/terminal/sessions            创建会话（需节点所属项目权限）
//   GET  /api/v1/terminal/sessions/:id        会话状态
//   POST /api/v1/terminal/sessions/:id/input  提交一行输入（1..4096 字节）
//   GET  /api/v1/terminal/sessions/:id/output 轮询输出片段（after_id 游标）
//   POST /api/v1/terminal/sessions/:id/close  关闭会话
import { get, post } from './client';

export interface TerminalSession {
  id: number;
  project_id: number;
  agent_id: number;
  operator_id: number;
  operator_name?: string;
  state: string;
  created_at: string;
  updated_at: string;
  closed_at?: string;
}

export interface TerminalOutputChunk {
  id: number;
  session_id: number;
  data: string;
  created_at: string;
}

export interface TerminalOutputData {
  list: TerminalOutputChunk[];
  state: string;
}

export const terminalApi = {
  createSession: (agentId: number) =>
    post<{ session: TerminalSession }>('/api/v1/terminal/sessions', { agent_id: agentId }),
  getSession: (sessionId: number) =>
    get<{ session: TerminalSession }>(`/api/v1/terminal/sessions/${sessionId}`),
  input: (sessionId: number, data: string) =>
    post<{ ok: boolean }>(`/api/v1/terminal/sessions/${sessionId}/input`, { data }),
  output: (sessionId: number, afterId = 0, waitMs?: number) =>
    get<TerminalOutputData>(`/api/v1/terminal/sessions/${sessionId}/output`, {
      after_id: afterId,
      limit: 200,
      // 服务端 wait_ms 长轮询尚未上线（parity/terminal.go 只有 after_id/limit）；
      // 支持后由调用方传 waitMs > 0 即自动带上，空轮询归零（issue #23）。
      ...(waitMs && waitMs > 0 ? { wait_ms: waitMs } : {}),
    }),
  close: (sessionId: number) =>
    post<{ ok: boolean }>(`/api/v1/terminal/sessions/${sessionId}/close`),
};
