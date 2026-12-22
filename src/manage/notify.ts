// 统一的操作失败提示：全局拦截器已经提示过的（5xx/断网/超时）不再重复弹。
//
// 改造前每个页面都在 catch 里 MessagePlugin.error(error?.message || 'xxx')，
// 与拦截器新增的全局提示叠成两条（同一故障两个气泡）。这里用 error.notified
// 标记让页面提示"让位"，但页面仍然决定失败后的兜底文案。
import { ElMessage as MessagePlugin } from 'element-plus';

/** 跨页面通用的后端英文错误→中文；页面自己的表（更具体）优先。 */
const DEFAULT_ERROR_TEXT: Record<string, string> = {
  'authorization required': '登录已失效，请重新登录',
  'authentication required': '登录已失效，请重新登录',
  'login required': '登录已失效，请重新登录',
  'missing bearer token': '登录已失效，请重新登录',
  'invalid token': '登录已失效，请重新登录',
  'unauthorized': '登录已失效，请重新登录',
  'permission denied': '没有权限执行该操作',
  'forbidden': '没有权限执行该操作',
  'project admin required': '需要项目管理员权限',
  'super admin required': '需要超级管理员权限',
  'not found': '资源不存在或已被删除',
  'repository not found': '仓库不存在或已被删除',
  'agent not found': '主机不存在或已被删除',
  'project not found': '部门不存在或已被删除',
  'cluster not found': '环境不存在或已被删除',
  'user not found': '用户不存在或已被删除',
  'task not found': '任务不存在或已被删除',
  'storage node not found': '存储节点不存在或已被删除',
  'event subscription not found': '事件订阅不存在或已被删除',
  'event delivery not found': '投递记录不存在或已被删除',
  'route not found': '接口不存在或暂未开放',
  'method not allowed': '请求方式不支持',
  'internal server error': '服务内部错误，请稍后重试',
  'bad request': '请求参数有误',
  'conflict': '数据已变化，请刷新后重试',
  'project name already exists': '已存在同名部门，请换一个名称',
  'project en_name already exists': '已存在相同部门标识，请换一个',
  'name and url_template are required': '名称与地址模板均为必填',
  'timeout': '请求超时，请稍后重试',
  'request timeout': '请求超时，请稍后重试',
  'network error': '网络异常，请检查网络后重试',
};

interface NotifiedError {
  notified?: boolean;
  message?: unknown;
  msg?: unknown;
}

const CJK_RE = /[\u4e00-\u9fff]/;

/**
 * resolveErrorMessage：把异常解析成面向用户的中文提示。
 *   - 页面自定义映射 > 全局英文映射；
 *   - 后端已返回中文消息时原样展示（保留具体校验原因）；
 *   - 未映射的英文消息带具体兜底动作（如「保存失败：xxx」），不只剩一串英文。
 */
export function resolveErrorMessage(
  error: unknown,
  fallback = '操作失败',
  textMap?: Record<string, string>,
): string {
  const detail = error as NotifiedError | null;
  const raw = String(detail?.message || detail?.msg || '').trim();
  const mapped = (textMap && Object.hasOwn(textMap, raw) && textMap[raw])
    || (Object.hasOwn(DEFAULT_ERROR_TEXT, raw) && DEFAULT_ERROR_TEXT[raw]);
  if (mapped) return mapped;
  if (!raw) return fallback;
  if (CJK_RE.test(raw)) return raw;
  return `${fallback}：${raw}`;
}

// 同一提示 1.5 秒内只弹一次：一个页面并发加载多个资源失败时不再刷出重复气泡。
let lastShown = { text: '', at: 0 };
const DEDUPE_WINDOW_MS = 1500;

/**
 * notifyError 提示一次可行动的错误。
 *
 * @param error  catch 到的异常；若拦截器已提示过（error.notified）则静默
 * @param fallback 没有 message 时的兜底文案
 * @param textMap 可选的错误码→中文映射（部分页面有 ERROR_TEXT 表）
 */
export function notifyError(
  error: unknown,
  fallback = '操作失败',
  textMap?: Record<string, string>,
): void {
  const e = (error ?? {}) as NotifiedError;
  if (e.notified) return;
  const text = resolveErrorMessage(e, fallback, textMap);
  const now = Date.now();
  if (text === lastShown.text && now - lastShown.at < DEDUPE_WINDOW_MS) return;
  lastShown = { text, at: now };
  MessagePlugin.error(text);
}
