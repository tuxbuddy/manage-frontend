/** AI 原生 fetch 失败时携带 HTTP 状态，便于生成友好提示 */
export class AiHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`请求失败: ${status}`);
    this.name = 'AiHttpError';
    this.status = status;
  }
}

const BACKEND_UNAVAILABLE_STATUSES = new Set([404, 405, 502, 503, 504]);

/** 判断是否为「未配置 / 不可达」类错误（非业务层报错） */
export function isAiBackendUnavailable(status?: number, error?: unknown): boolean {
  if (status != null && BACKEND_UNAVAILABLE_STATUSES.has(status)) {
    return true;
  }
  if (error instanceof TypeError) {
    return true;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('load failed')
    );
  }
  return false;
}

function buildBackendSetupMessage(status?: number): string {
  const statusHint = status != null ? `（HTTP ${status}）` : '';
  return `AI 后端未接入或配置不正确${statusHint}。

旧系统 仅集成前端，AI 推理需由部署方自行接入：
• **生产环境**：在 \`nginx.conf.tpl\` 为 \`/api/v2/ai/\` 配置反向代理到 AI 服务
• **本地开发**：在 \`.env.development\` 设置 \`VITE_AI_TARGET\`（默认 \`http://127.0.0.1:8000\`）`;
}

/** 将 fetch / SSE 错误转为面向用户的展示文案 */
export function formatAiChatError(error: unknown, httpStatus?: number): string {
  const status = httpStatus ?? (error instanceof AiHttpError ? error.status : undefined);
  if (isAiBackendUnavailable(status, error)) {
    return buildBackendSetupMessage(status);
  }
  const msg = error instanceof Error ? error.message : String(error);
  return msg.startsWith('发生错误:') ? msg : `发生错误: ${msg}`;
}
