import type { AlertInstance, VerifySelector } from '@/manage/api';

export function containerMetric(name: string) {
  const metric = name.trim().toLowerCase();
  return metric.startsWith('container_') && metric !== 'container_series_dropped';
}

export const targetLabels = [
  { value: 'container_id', label: '容器 ID' },
  { value: 'pod_uid', label: 'Pod UID' },
  { value: 'device', label: '设备' },
  { value: 'name', label: '名称' },
];

export function targetText(label?: string, value?: string) {
  if (!label) return '节点范围';
  const readable = targetLabels.find(item => item.value === label)?.label || label;
  return value ? `${readable} · ${value}` : `缺少${readable}，无法确认对象`;
}

export function selectorKey(sel: VerifySelector) {
  const scope = sel.target_label ? `:${sel.target_label}=${sel.target_value}` : '';
  return `${sel.source}:${sel.name}${scope}:${sel.agg}`;
}

export function severityLabel(severity?: string): string {
  switch (severity) {
  case 'critical':
    return '严重';
  case 'warning':
    return '警告';
  case 'info':
    return '提示';
  default:
    return severity || '-';
  }
}

export function severityTheme(severity?: string): 'danger' | 'warning' | 'primary' | 'info' {
  switch (severity) {
  case 'critical':
    return 'danger';
  case 'warning':
    return 'warning';
  case 'info':
    return 'primary';
  default:
    return 'info';
  }
}

export function evaluationText(status?: string) {
  const names: Record<string, string> = {
    evaluated: '已评估',
    breached: '条件仍命中',
    healthy: '本轮样本正常',
    stale: '无新样本',
    insufficient: '证据不足',
    no_data: '窗口内缺测',
    no_agents: '无可评估节点',
    error: '评估失败',
    not_evaluated: '未评估',
  };
  return names[status || ''] || '尚无评估记录';
}

export function diagnosisText(status?: string) {
  const names: Record<string, string> = {
    pending: '等待执行', running: '执行中', succeeded: '执行成功', failed: '执行失败',
    canceled: '已取消', unknown: '等待卸载确认', missing: '任务不存在', unavailable: '状态查询失败',
  };
  return names[status || ''] || status || '暂无结果';
}

export function stateLabel(alert: AlertInstance) {
  switch (alert.state) {
  case 'firing': return '告警触发';
  case 'diagnosing': return '诊断中';
  case 'closed': return '人工关闭';
  case 'resolved':
    if (alert.resolution_reason === 'observed') return '已恢复';
    if (alert.resolution_reason === 'upstream') return '上游已恢复';
    return '历史结案，恢复未核实';
  case 'failed': return '历史处理失败';
  default: return alert.state || '-';
  }
}

export function stateTheme(alert: AlertInstance) {
  switch (alert.state) {
  case 'firing': return 'danger';
  case 'diagnosing': return 'primary';
  case 'resolved': return ['observed', 'upstream'].includes(alert.resolution_reason || '') ? 'success' : 'info';
  case 'failed': return 'warning';
  default: return 'info';
  }
}
