/**
 * 内核事件工作台区（issue #6）：规划契约 + 功能开关 + 展示文案。
 *
 * 现状：manage-service 还没有内核事件查询接口——事件摄取/存储在
 * tuxbuddy/manage-service#8（eBPF 直方图与内核事件摄取）推进中，该 issue 只定义了
 * 存储模型与时间/质量语义，没有约定 REST 路径。因此这里【不发明接口地址】，
 * 只固化规划契约（字段名与其存储模型一致），UI 提供占位卡片 + 明确的
 * 「等待后端」标记；等 manage-service 交付接口后，把 kernelEventsApi 落到
 * src/manage/api/ 再替换占位区。
 *
 * 字段依据 manage-service#8 的存储模型：
 *   独立事件表（event_id、agent_id/resource_id、kind、severity、payload_json、
 *   observed_at、ingested_at、quality、reason），按 event_id 幂等去重，
 *   observed_at 为事件在节点侧发生时间（断链补发保持不变）。
 */

/** 内核事件初始覆盖类型（manage-service#8 列举的四类）。 */
export type KernelEventKind = 'oom_kill' | 'process_exit' | 'tcp_reset' | 'slow_io' | string;

export type KernelEventSeverity = 'info' | 'warning' | 'critical' | string;

/** quality 与 system-monitor Evidence Contract 对齐：区分「不支持」和「正常 0 值」。 */
export type KernelEventQuality = 'valid' | 'stale' | 'unsupported' | 'error' | string;

/** 规划契约（尚未有接口返回；仅用于占位区示例与后续接空的类型锚点）。 */
export interface KernelEvent {
  event_id: string;
  agent_id?: number;
  resource_id?: string;
  kind: KernelEventKind;
  severity: KernelEventSeverity;
  payload?: Record<string, unknown>;
  /** 事件在内核/节点发生的时间（秒级 epoch；补发时保持不变）。 */
  observed_at: number;
  /** 服务端入库时间（秒级 epoch）。 */
  ingested_at: number;
  quality: KernelEventQuality;
  reason?: string;
}

export const KERNEL_EVENT_KIND_LABEL: Record<string, string> = {
  oom_kill: 'OOM Kill',
  process_exit: '进程异常退出',
  tcp_reset: 'TCP Reset',
  slow_io: '慢 IO',
};

export const KERNEL_EVENT_SEVERITY_LABEL: Record<string, string> = {
  info: '提示',
  warning: '警告',
  critical: '严重',
};

export const KERNEL_EVENT_QUALITY_LABEL: Record<string, string> = {
  valid: '有效',
  stale: '过期（节点断链期间补发）',
  unsupported: '不支持（节点未开启采集）',
  error: '采集异常',
};

/** 功能开关：VITE_KERNEL_EVENTS=1 表示「接受接入内核事件区」。
 *  后端接口就绪前，即使开关打开也只展示契约占位（不会发任何请求）。 */
export const KERNEL_EVENTS_FLAG_KEY = 'VITE_KERNEL_EVENTS';

export function kernelEventsEnabled(): boolean {
  const { env } = import.meta as unknown as { env?: Record<string, string> };
  const { [KERNEL_EVENTS_FLAG_KEY]: flag = '' } = env || {};
  return String(flag) === '1';
}

/** 占位区的契约说明行（字段 / 含义 / 示例值），示例值明确标注为「规划示例」。 */
export const KERNEL_EVENT_CONTRACT_ROWS: Array<{ field: string; label: string; sample: string }> = [
  { field: 'event_id', label: '事件唯一 ID，按其幂等去重（agent 重试补发不重复告警）', sample: 'evt-9f31c2…' },
  { field: 'kind', label: '事件类型，首期覆盖 OOM Kill / 进程异常退出 / TCP Reset / 慢 IO', sample: 'oom_kill' },
  { field: 'severity', label: '严重级别（info / warning / critical）', sample: 'critical' },
  { field: 'agent_id / resource_id', label: '来源节点；逐步从 agent_id+ip 过渡到稳定 resource_id（#6 Resource Contract）', sample: '42' },
  { field: 'observed_at', label: '事件在内核发生的时间；断链 30 分钟后补发也保持不变', sample: '2026-12-13 10:02:11' },
  { field: 'ingested_at', label: '服务端入库时间，与发生时间分开', sample: '2026-12-13 10:33:40' },
  { field: 'quality', label: '质量标记（valid / stale / unsupported / error），对齐 Evidence Contract', sample: 'stale' },
  { field: 'reason', label: '质量原因 / 事件摘要', sample: '节点离线期间本地 spool 补发' },
];

/** 占位示例行：演示「事件 → 资源 → 时间线」的目标形态（页面会明确标注非真实数据）。 */
export const KERNEL_EVENT_PLACEHOLDER_ROWS: KernelEvent[] = [
  {
    event_id: 'demo-oom-0001',
    agent_id: 42,
    resource_id: 'res-demo-node-1',
    kind: 'oom_kill',
    severity: 'critical',
    payload: { pid: 31024, process: 'java', oom_score: 890 },
    observed_at: 1765591331,
    ingested_at: 1765593220,
    quality: 'stale',
    reason: '节点离线期间本地 spool 补发',
  },
  {
    event_id: 'demo-io-0002',
    agent_id: 57,
    resource_id: 'res-demo-node-2',
    kind: 'slow_io',
    severity: 'warning',
    payload: { device: 'vdb', latency_ms: 820 },
    observed_at: 1765592340,
    ingested_at: 1765592341,
    quality: 'valid',
  },
];
