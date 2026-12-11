// 统一的操作失败提示：全局拦截器已经提示过的（5xx/断网/超时）不再重复弹。
//
// 改造前每个页面都在 catch 里 MessagePlugin.error(error?.message || 'xxx')，
// 与拦截器新增的全局提示叠成两条（同一故障两个气泡）。这里用 error.notified
// 标记让页面提示"让位"，但页面仍然决定失败后的兜底文案。
import { MessagePlugin } from 'tdesign-vue-next';

/** 跨页面通用的后端英文错误→中文；页面自己的表（更具体）优先。 */
const DEFAULT_ERROR_TEXT: Record<string, string> = {
  'authorization required': '登录已失效，请重新登录',
  'permission denied': '没有权限执行该操作',
  'project admin required': '需要项目管理员权限',
  'super admin required': '需要超级管理员权限',
  'not found': '资源不存在或已被删除',
  'internal server error': '服务内部错误，请稍后重试',
  'bad request': '请求参数有误',
  'conflict': '数据已变化，请刷新后重试',
  'project name already exists': '已存在同名部门，请换一个名称',
  'project en_name already exists': '已存在相同部门标识，请换一个',
  'name and url_template are required': '名称与地址模板均为必填',
  'timeout': '请求超时，请稍后重试',
  'network error': '网络异常，请检查网络后重试',
};

interface NotifiedError {
  notified?: boolean;
  message?: unknown;
}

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
  const raw = String(e.message ?? '').trim();
  const text = (textMap && textMap[raw]) || DEFAULT_ERROR_TEXT[raw] || raw || fallback;
  MessagePlugin.error(text);
}
