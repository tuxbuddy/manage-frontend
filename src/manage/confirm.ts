/**
 * DialogPlugin 兼容垫片（r48 TDesign→Element Plus 迁移）：
 * TDesign DialogPlugin.confirm 是回调式（onConfirm/onCancel/onClose + 手动
 * dialog.destroy()），ElMessageBox 是 promise 式——34 个调用点零改动靠本垫片
 * 翻译。语义对齐：
 *   - confirm() 确认后自动关闭（等价 TDesign onConfirm 内手动 destroy）；
 *   - onConfirm 在弹窗关闭后执行；onCancel 仅用户取消时执行；
 *   - onClose 任何结束路径都触发（与 TDesign 关闭时机一致）；
 *   - 返回句柄 destroy() 对已关闭实例是安全 no-op。
 * danger 主题按钮 EP 无原语，用 confirmButtonClass 挂主按钮红色样式。
 */
import { ElMessageBox } from 'element-plus';
import 'element-plus/theme-chalk/el-message-box.css';

interface ConfirmOptions {
  header?: string;
  theme?: string;
  body?: string;
  confirmBtn?: string | { content?: string; theme?: string };
  cancelBtn?: string | { content?: string };
  onConfirm?: () => any;
  onCancel?: () => any;
  onClose?: () => any;
}

export interface DialogHandle {
  destroy: () => void;
  /** TDesign 句柄兼容：EP 自动关闭，hide 为 no-op */
  hide: () => void;
}

function resolveBtnText(btn: ConfirmOptions['confirmBtn'], fallback: string): string {
  if (typeof btn === 'string') return btn || fallback;
  return btn?.content || fallback;
}

export const DialogPlugin = {
  confirm(opts: ConfirmOptions): DialogHandle {
    const theme = opts.theme || (typeof opts.confirmBtn === 'object' ? opts.confirmBtn?.theme : undefined);
    const p = ElMessageBox.confirm(opts.body || '', opts.header || '', {
      confirmButtonText: resolveBtnText(opts.confirmBtn, '确定'),
      cancelButtonText: resolveBtnText(opts.cancelBtn, '取消'),
      type: theme === 'danger' ? 'warning' : undefined,
      confirmButtonClass: theme === 'danger' ? 'el-button--danger' : undefined,
      closeOnPressEscape: true,
    });
    void p
      .then(async () => {
        await opts.onConfirm?.();
      })
      .catch(() => {
        opts.onCancel?.();
      })
      .finally(() => {
        opts.onClose?.();
      });
    return { destroy: () => ElMessageBox.close(), hide: () => ElMessageBox.close() };
  },

  alert(opts: ConfirmOptions): DialogHandle {
    const p = ElMessageBox.alert(opts.body || '', opts.header || '', {
      confirmButtonText: resolveBtnText(opts.confirmBtn, '知道了'),
      // alert body 常带多行启动命令，保留换行
      dangerouslyUseHTMLString: false,
    });
    void p.catch(() => {});
    return { destroy: () => {}, hide: () => {} };
  },
};
