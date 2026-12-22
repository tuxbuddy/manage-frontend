/**
 * 聊天窗内 Toast：基于 TDesign MessagePlugin，固定 attach 到 #chat-window-toast-anchor，
 * 配合 ChatToastHost 样式将列表改为 position:absolute，仅在 #chat-window 可视区域内展示。
 */
import { isVNode, type VNode } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import type { MessageInfoOptions } from 'tdesign-vue-next/es/message/type';

/** 与 ChatToastHost.vue 中 id 一致 */
export const CHAT_TOAST_ATTACH_SELECTOR = '#chat-window-toast-anchor';

type ToastParam = string | VNode | MessageInfoOptions;

function toMessageOptions(
  params: ToastParam,
  duration?: number,
): MessageInfoOptions {
  const attach = CHAT_TOAST_ATTACH_SELECTOR;

  if (typeof params === 'string') {
    const o: MessageInfoOptions = {
      content: params,
      attach,
    };
    if (duration !== undefined) o.duration = duration;
    return o;
  }

  if (isVNode(params)) {
    const o: MessageInfoOptions = {
      content: () => params,
      attach,
    };
    if (duration !== undefined) o.duration = duration;
    return o;
  }

  /* 始终挂到聊天窗锚点，忽略调用方传入的 attach（避免误挂到 body） */
  return {
    ...params,
    attach,
  };
}

/**
 * 聊天窗内消息提示（封装 MessagePlugin，默认 attach 到 chat-window）
 *
 * 用法与原 MessagePlugin 一致，例如：
 * - ChatToast.success('保存成功')
 * - ChatToast.success('保存成功', 2000)
 * - ChatToast.error({ content: '失败', duration: 0 })
 */
export const ChatToast = {
  info: (params: ToastParam, duration?: number) =>
    MessagePlugin.info(toMessageOptions(params, duration)),

  success: (params: ToastParam, duration?: number) =>
    MessagePlugin.success(toMessageOptions(params, duration)),

  warning: (params: ToastParam, duration?: number) =>
    MessagePlugin.warning(toMessageOptions(params, duration)),

  error: (params: ToastParam, duration?: number) =>
    MessagePlugin.error(toMessageOptions(params, duration)),

  question: (params: ToastParam, duration?: number) =>
    MessagePlugin.question(toMessageOptions(params, duration)),

  loading: (params: ToastParam, duration?: number) =>
    MessagePlugin.loading(toMessageOptions(params, duration)),

  /** 关闭某条消息（入参为各方法返回的 Promise） */
  close: (...args: Parameters<typeof MessagePlugin.close>) => MessagePlugin.close(...args),

  /**
   * 关闭所有 Message（含曾挂到 body 的实例，与 MessagePlugin 行为一致）
   */
  closeAll: () => MessagePlugin.closeAll(),
};

/** 若极少数场景仍需直接使用 MessagePlugin，可 spread 此对象以带上聊天窗 attach */
export function ChatToastAttachOptions(): Pick<MessageInfoOptions, 'attach'> {
  return { attach: CHAT_TOAST_ATTACH_SELECTOR };
}
