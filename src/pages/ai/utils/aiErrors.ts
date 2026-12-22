/** AI 原生 fetch 失败时携带 HTTP 状态，便于生成友好提示 */
export class AiHttpError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message || `请求失败: ${status}`);
    this.name = 'AiHttpError';
    this.status = status;
  }
}

const BACKEND_UNAVAILABLE_STATUSES = new Set([404, 502, 503]);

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
  return [
    `**AI 服务暂时不可用**${statusHint}`,
    '- 请确认 ai-service 已启动，且网关把 `/api/v2/ai/` 转发到它（本地开发用 `VITE_AI_TARGET`）。',
    '- 若服务在运行，请检查上游 LLM 配置（`LLM_BASE_URL` / `LLM_API_KEY`）。',
  ].join('\n');
}

/**
 * 把 fetch / SSE 错误转成"用户能据此行动"的文案。
 * 原来所有异常都落成"发生错误: xxx"，401 和超时看起来一模一样。
 */
export function formatAiChatError(error: unknown, httpStatus?: number): string {
  const status = httpStatus ?? (error instanceof AiHttpError ? error.status : undefined);

  // 按状态码给"能据此行动"的文案：401 重登、410 重新确认、413 换文件……
  const statusMessages: Record<number, string> = {
    400: '**请求参数有误**：附件或选项可能不合法，请调整后重试。',
    401: '**登录已过期**：请重新登录后再试（本次输入已保留在输入框）。',
    403: '**没有权限**：当前账号无权执行这次操作，请联系管理员。',
    408: '**AI 服务响应超时**：可直接重试；长任务建议拆成几个小问题。',
    410: '**确认已过期**（有效期 10 分钟）：请重新发起本次操作。',
    413: '**附件过大**：单个文件上限 10MB，请压缩后重试。',
    429: '**请求过于频繁**：请稍等片刻再试。',
    500: '**AI 服务内部错误**（HTTP 500）：请稍后重试；若持续失败，请联系管理员查看 ai-service 日志。',
    504: '**AI 服务响应超时**：可直接重试；长任务建议拆成几个小问题。',
  };
  if (status != null && statusMessages[status]) {
    return statusMessages[status];
  }

  if (isAiBackendUnavailable(status, error)) {
    return buildBackendSetupMessage(status);
  }

  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    return '已取消本次回答。';
  }

  const msg = error instanceof Error ? error.message : String(error);
  return msg.startsWith('发生错误:') ? msg : `发生错误: ${msg}`;
}
