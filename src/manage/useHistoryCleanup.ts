import { ElMessage } from 'element-plus';
import { onDeactivated, onScopeDispose, watch, type Ref } from 'vue';

import { commandApi, opsApi } from '@/manage/api';
import { DialogPlugin, type DialogHandle } from '@/manage/confirm';
import { notifyError } from '@/manage/notify';

export type CleanupDomain = 'command' | 'ops';

const scopes = {
  command: {
    label: '命令执行记录',
    failed: { statuses: ['failed', 'timeout'], detail: '执行失败、超时或未执行' },
    all: { statuses: ['success', 'failed', 'timeout'], detail: '已完成、执行失败、超时或未执行' },
  },
  ops: {
    label: '运维任务',
    failed: { statuses: ['failed', 'partial_success'], detail: '失败、部分成功' },
    all: { statuses: ['success', 'partial_success', 'failed', 'canceled'], detail: '已完成、部分成功、失败或已取消' },
  },
};

/** 预览与确认共用同一部门和状态集合。即使切回原部门，也必须重新预览。 */
export function useHistoryCleanup(
  projectId: Readonly<Ref<number>>,
  projectName: Readonly<Ref<string>>,
  refresh: () => Promise<void>,
) {
  let pending: { dialog?: DialogHandle } | undefined;
  function invalidate() {
    const previous = pending;
    pending = undefined;
    previous?.dialog?.destroy();
  }
  watch(projectId, invalidate, { flush: 'sync' });
  onDeactivated(invalidate);
  onScopeDispose(invalidate);

  return async (domain: CleanupDomain, range: 'all' | 'failed') => {
    const id = projectId.value;
    if (!id || pending) return;
    const operation: { dialog?: DialogHandle } = {};
    pending = operation;
    const current = () => pending === operation && projectId.value === id;
    const name = projectName.value;
    const { label } = scopes[domain];
    const { statuses, detail } = scopes[domain][range];
    const cleanup = domain === 'command' ? commandApi.cleanupActions : opsApi.cleanup;
    const request = (dryRun: boolean) => cleanup(id, { statuses, dry_run: dryRun });
    try {
      const { matched } = await request(true);
      if (!current()) return;
      if (!matched) {
        pending = undefined;
        ElMessage.info(`没有可清理的${label}。执行中、等待执行和结果未知的记录会保留。`);
        return;
      }
      operation.dialog = DialogPlugin.confirm({
        header: `清理${label}`,
        body:
          `部门「${name}」（ID ${id}）将永久删除 ${matched} 条${label}（${detail}）及其${domain === 'command' ? '输出' : '执行明细'}。` +
          '等待执行、执行中和结果未知的记录会保留。此操作不可恢复。',
        theme: 'danger',
        confirmBtn: '删除',
        onConfirm: async () => {
          if (!current() || !operation.dialog) return;
          operation.dialog = undefined;
          try {
            const { deleted } = await request(false);
            if (!current()) return;
            ElMessage.success(`已清理 ${deleted} 条${label}`);
            await refresh();
          } catch (error) {
            if (current()) notifyError(error, '清理失败');
          }
        },
        onClose: () => {
          if (current()) pending = undefined;
        },
      });
    } catch (error) {
      if (!current()) return;
      pending = undefined;
      notifyError(error, '统计可清理记录失败');
    }
  };
}
