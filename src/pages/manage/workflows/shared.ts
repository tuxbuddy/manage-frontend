import { onBeforeUnmount, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';

export function useAction() {
  const busy = ref(false);
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  async function run(fn: () => Promise<void>) {
    if (busy.value || !active) return;
    busy.value = true;
    try {
      await fn();
    } catch (error) {
      if (active && !(error as { notified?: boolean })?.notified && error !== 'cancel' && error !== 'close') {
        ElMessage.error(error instanceof Error ? error.message : '请求失败，请刷新后核对当前状态');
      }
    } finally {
      busy.value = false;
    }
  }
  async function confirm(body: string, title: string, action: string) {
    await ElMessageBox.confirm(body, title, {
      type: 'warning',
      confirmButtonText: action,
      cancelButtonText: '返回',
      closeOnClickModal: false,
    });
    if (!active) throw new Error('项目已切换');
  }
  return { busy, run, confirm };
}

export function pretty(value: unknown) {
  return JSON.stringify(value, null, 2);
}
export function parseFields(input: string): Record<string, unknown> {
  const fields = JSON.parse(input.trim() || '{}');
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('参数需要使用 JSON 对象');
  return fields;
}
export function formatTime(value?: string) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
}

export function requestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
}
export const states: Record<string, string> = {
  pending: '等待执行',
  denied: '已拒绝',
  installing: '安装中',
  done: '已完成',
  missing: '缺失',
  satisfied: '满足要求',
  requested: '已请求',
  draft: '草稿',
  running: '执行中',
  succeeded: '成功',
  failed: '失败',
  unknown: '待核实',
  partial: '部分成功',
  canceled: '已取消',
  pending_approval: '等待审批',
  approved: '已审批',
  pending_reboot: '待重启',
  reboot_pending: '待重启',
  rebooting: '正在重启',
  completed: '已完成',
  verified: '复核通过',
  compliant: '合规',
  noncompliant: '不合规',
  not_applicable: '不适用',
  no_data: '暂无数据',
  unassessed: '未评估',
  skipped: '已跳过',
  queued: '排队中',
  dispatched: '已下发',
  success: '成功',
  applied: '已安装',
  blocked: '已阻止',
  waiting: '等待中',
  verifying: '正在复核',
};
export function tone(value: string) {
  if (['failed', 'denied', 'missing', 'noncompliant', 'blocked', 'L3', 'critical', 'high'].includes(value))
    return 'danger';
  if (['pending_reboot', 'reboot_pending', 'partial', 'unknown', 'L2', 'medium', 'pending_approval'].includes(value))
    return 'warning';
  if (['completed', 'satisfied', 'done', 'compliant', 'verified', 'succeeded', 'success', 'L0', 'low'].includes(value))
    return 'success';
  return ['running', 'dispatched', 'verifying', 'rebooting', 'approved', 'L1'].includes(value) ? 'primary' : 'info';
}
