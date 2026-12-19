/**
 * 内核事件展示辅助（issue #5/#6）：kind 命名表、级别/质量文案与主题映射。
 *
 * 数据来自 src/manage/api/bpf.ts（bpfApi.kernelEvents / histograms），查询面由
 * manage-service#8 交付。kind 命名表与 manage-service internal/app/bpfevent 的
 * 共享命名表（bpf-event/v1，与 manage-agent 同序同文）保持一致：15 类，单位固定，
 * 前端只做展示映射，不发明 kind、不改单位。
 *
 * 质量语义对齐 Evidence Contract：valid / stale / unsupported / error。
 * stale（断链补发/超历史窗口）与 unsupported（节点内核不支持或未启用探针）
 * 必须明确标注，绝不能当作 0 值或正常数据渲染。
 */

/** 一类事件的 kind 与固定单位（bpf-event/v1 契约：nanoseconds / microseconds / count）。 */
export interface KernelKindInfo {
  kind: string;
  unit: string;
  /** 中文名（与 manage-service 命名表同文）。 */
  label: string;
}

/** 共享 kind 命名表（与 manage-service internal/app/bpfevent EventKinds 同序同文）。 */
export const KERNEL_KIND_CATALOG: KernelKindInfo[] = [
  { kind: 'sched.runqlat', unit: 'nanoseconds', label: '运行队列等待延迟' },
  { kind: 'blockio.latency', unit: 'microseconds', label: '块 I/O 延迟' },
  { kind: 'net.tcp_retrans', unit: 'count', label: 'TCP 重传' },
  { kind: 'memory.oom', unit: 'count', label: 'OOM Kill' },
  { kind: 'vfs.read', unit: 'microseconds', label: 'VFS 读延迟' },
  { kind: 'vfs.write', unit: 'microseconds', label: 'VFS 写延迟' },
  { kind: 'vfs.open', unit: 'microseconds', label: '文件打开延迟' },
  { kind: 'vfs.fsync', unit: 'microseconds', label: 'fsync 延迟' },
  { kind: 'memory.major_fault', unit: 'count', label: 'Major Page Fault' },
  { kind: 'memory.direct_reclaim', unit: 'microseconds', label: '直接内存回收耗时' },
  { kind: 'net.skb_drop', unit: 'count', label: '内核丢包(kfree_skb)' },
  { kind: 'irq.hardirq', unit: 'microseconds', label: '硬中断耗时' },
  { kind: 'irq.softirq', unit: 'microseconds', label: '软中断耗时' },
  { kind: 'sched.wakeup_latency', unit: 'nanoseconds', label: '进程唤醒延迟' },
  { kind: 'sched.migrations', unit: 'count', label: 'CPU 迁移次数' },
];

/**
 * 完整 bpf-event kind 命名表（issue #20：告警规则 evidence_kind 下拉的全集）。
 * 真相源：manage-service internal/app/bpfevent/bpfevent.go EventKinds
 * （与 manage-agent internal/bpfevent 同序同文）——服务端 validateRule 用
 * bpfevent.KindOf 校验 evidence_kind，前端选项必须覆盖全表，否则合法 kind
 * 在下拉里选不到。服务端扩表时同步更新这里（目前 26 类）。
 */
export const BPF_EVENT_KINDS: KernelKindInfo[] = [
  { kind: 'sched.runqlat', unit: 'nanoseconds', label: '运行队列等待延迟' },
  { kind: 'blockio.latency', unit: 'microseconds', label: '块 I/O 延迟' },
  { kind: 'blockio.error', unit: 'count', label: '块 I/O 错误' },
  { kind: 'net.tcp_retrans', unit: 'count', label: 'TCP 重传次数' },
  { kind: 'memory.oom', unit: 'count', label: 'OOM 事件次数' },
  { kind: 'vfs.read', unit: 'microseconds', label: 'VFS 读延迟' },
  { kind: 'vfs.write', unit: 'microseconds', label: 'VFS 写延迟' },
  { kind: 'vfs.open', unit: 'microseconds', label: '文件打开延迟' },
  { kind: 'vfs.fsync', unit: 'microseconds', label: 'fsync/fdatasync 延迟' },
  { kind: 'memory.major_fault', unit: 'count', label: 'Major Page Fault 次数' },
  { kind: 'memory.direct_reclaim', unit: 'microseconds', label: '直接内存回收耗时' },
  { kind: 'net.skb_drop', unit: 'count', label: '内核协议栈丢包(kfree_skb)次数' },
  { kind: 'irq.hardirq', unit: 'microseconds', label: '硬中断耗时' },
  { kind: 'irq.softirq', unit: 'microseconds', label: '软中断耗时' },
  { kind: 'sched.wakeup_latency', unit: 'nanoseconds', label: '进程唤醒延迟' },
  { kind: 'sched.migrations', unit: 'count', label: 'CPU 迁移次数' },
  { kind: 'disk.smart', unit: 'count', label: '磁盘 SMART 劣化计数' },
  { kind: 'memory.edac', unit: 'count', label: 'EDAC 内存纠错计数' },
  { kind: 'cpu.throttling', unit: 'percent', label: 'CPU 节流占比' },
  { kind: 'blockio.q2g', unit: 'microseconds', label: '块 I/O 延迟 Q2G' },
  { kind: 'blockio.q2d', unit: 'microseconds', label: '块 I/O 延迟 Q2D' },
  { kind: 'blockio.d2c', unit: 'microseconds', label: '块 I/O 延迟 D2C' },
  { kind: 'blockio.io_size', unit: 'bytes', label: '块 I/O 大小分布' },
  { kind: 'kernel.hung_task', unit: 'count', label: '内核 hung_task 事件次数' },
  { kind: 'kernel.softlockup', unit: 'count', label: '内核 softlockup 事件次数' },
  { kind: 'profile.oncpu', unit: 'count', label: 'On-CPU 采样样本数' },
];

export const KERNEL_KIND_LABEL: Record<string, string> = Object.fromEntries(
  KERNEL_KIND_CATALOG.map((item) => [item.kind, item.label]),
);

/** kind 中文名；未知 kind 原样返回（契约允许未知字段向前兼容）。 */
export function kernelKindLabel(kind: string): string {
  return KERNEL_KIND_LABEL[kind] || kind;
}

/** TDesign Tag 主题的可选值。 */
export type KernelTagTheme = 'default' | 'primary' | 'success' | 'warning' | 'danger';

export const KERNEL_SEVERITY_LABEL: Record<string, string> = {
  critical: '严重',
  warning: '警告',
  info: '提示',
};

export const KERNEL_QUALITY_LABEL: Record<string, string> = {
  valid: '有效',
  stale: '过期补发',
  unsupported: '不支持',
  error: '采集异常',
};

/** 质量标记的补充说明（tooltip / 提示条用），说明为什么不能当作 0 值。 */
export const KERNEL_QUALITY_HINT: Record<string, string> = {
  valid: '',
  stale: '节点断链或超出历史窗口期间的补发数据，observed_at 保留原始发生时间，仅供参考',
  unsupported: '节点内核不支持该探针或未启用采集，这里不渲染成 0 值',
  error: '采集链路异常，数据可能不完整，仅供参考',
};

export function severityTagTheme(severity: string): KernelTagTheme {
  if (severity === 'critical') return 'danger';
  if (severity === 'warning') return 'warning';
  return 'default';
}

export function qualityTagTheme(quality: string): KernelTagTheme {
  if (quality === 'valid') return 'success';
  if (quality === 'stale') return 'warning';
  if (quality === 'error') return 'danger';
  return 'default';
}

/** 级别图标（时间线用；tdesign-icons 中实际存在的名称）。 */
export function severityIcon(severity: string): string {
  if (severity === 'critical') return 'error-circle';
  if (severity === 'warning') return 'alarm';
  return 'info-circle';
}

/** kind 大类图标：net / 存储 / 内存 / 中断 / 调度。 */
export function kindIcon(kind: string): string {
  if (kind.startsWith('net.')) return 'internet';
  if (kind.startsWith('vfs.') || kind.startsWith('blockio.')) return 'save';
  if (kind.startsWith('memory.')) return 'cpu';
  if (kind.startsWith('irq.')) return 'layers';
  if (kind.startsWith('sched.')) return 'time';
  return 'info-circle';
}

/**
 * 安全解析 JSON 文本（labels / payload_json 落库为字符串，需要前端自行解析）。
 * 解析失败或非对象时返回 null，调用方按「无数据」呈现，不抛错。
 */
export function parseJSONObject(text?: string | null): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}
