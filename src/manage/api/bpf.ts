// ==================== BPF 遥测（直方图 / 内核事件） ====================
//
// manage-service#8 交付的 bpf-event/v1 查询面（issue #5/#6 前端接入）：
//   GET /api/v1/projects/:project_id/bpf/histograms   按 kind 归并的桶分布 + 分位数
//   GET /api/v1/projects/:project_id/bpf/kernel-events 幂等去重后的内核事件流
//   GET /api/v1/projects/:project_id/bpf/kinds        窗口内出现过的直方图 kind 清单
// 路径与后端 internal/transport/http/parity/bpf_telemetry.go 的注册一一对应；
// 字段名与存储模型 internal/repo/db/model/bpf_telemetry.go 的 JSON tag 逐字一致。
//
// 时间语义：observed_at 是事件在节点侧发生的原始时间（断链补发保持不变），
// ingested_at 是服务端入库时间；两者由 Go time.Time 序列化为 RFC3339 字符串，
// 查询参数 from/to 接受秒级时间戳或 RFC3339（这里统一传秒级时间戳）。
// 质量语义（Evidence Contract）：valid / stale / unsupported / error——
// stale / unsupported 必须如实标注，绝不能渲染成 0 值。
import { get } from './client';

/** 直方图单个桶：le=累计桶上界，count=窗口内累计计数（跨批次按同一 le 求和）。 */
export interface BPFHistogramBucketPoint {
  le: number;
  count: number;
}

/** 直方图分布汇总（窗口内按 kind 归并后的分位数与桶分布，桶上界升序）。 */
export interface BPFHistogramDistribution {
  granularity?: 'raw' | '1m' | '5m' | '1h';
  truncated?: boolean;
  incomplete_samples?: number;
  /** 选中范围含旧版累计行，可能缺少中间分桶。 */
  legacy_rollup?: boolean;
  kind: string;
  unit: string;
  /** 参与归并的直方图批次数。 */
  sample_count: number;
  /** 全部批次的事件总数（分位数计算分母）。 */
  total_count: number;
  sum: number;
  min: number;
  max: number;
  /** 桶上界近似分位数（与节点侧 HistogramSummaryOf 同口径）。 */
  p50: number;
  p95: number;
  p99: number;
  buckets: BPFHistogramBucketPoint[];
  /** 各质量标记的批次数（valid/stale/...），看板据此做降级提示。 */
  quality_counts?: Record<string, number>;
}

/** 内核事件（OOM / TCP 重传 / 丢包 / 延迟类直方图代表值等）。 */
export interface BPFKernelEvent {
  id: number;
  /** 事件内容指纹，幂等去重键（agent 重试/补发产生相同指纹，不重复告警）。 */
  event_id: string;
  agent_id: number;
  resource_id?: string;
  kind: string;
  severity: string;
  /** 代表值（直方图批次为 p99 桶上界近似；事件为计数值）。 */
  value: number;
  unit: string;
  /** 标签 JSON 字符串（后端 LabelsJSON 原样落库，需要前端自行解析）。 */
  labels: string;
  /** 原始事件载荷 JSON 字符串。 */
  payload_json: string;
  artifact_ref?: string;
  source?: string;
  quality: string;
  reason?: string;
  plugin?: string;
  version?: string;
  observed_at: string;
  ingested_at: string;
}

/** kind 目录行：/bpf/kinds 返回窗口内出现过的直方图摘要行（看板下拉用）。 */
export interface BPFHistogramSample {
  id: number;
  event_id: string;
  agent_id: number;
  resource_id?: string;
  kind: string;
  unit: string;
  bucket_count: number;
  total_count: number;
  sum: number;
  min: number;
  max: number;
  p50: number;
  p99: number;
  labels: string;
  artifact_ref?: string;
  source?: string;
  quality: string;
  reason?: string;
  plugin?: string;
  version?: string;
  observed_at: string;
  ingested_at: string;
}

export interface BPFHistogramParams {
  agent_id?: number;
  resource_id?: string;
  kind?: string;
  /** 标签过滤，形如 k=v,k2=v2（AND 语义，作用于摘要行）。 */
  label?: string;
  from?: number;
  to?: number;
  limit?: number;
}

export interface BPFEventParams {
  agent_id?: number;
  resource_id?: string;
  kind?: string;
  severity?: string;
  quality?: string;
  from?: number;
  to?: number;
  limit?: number;
}

export const bpfApi = {
  /** 窗口内按 kind 归并的直方图分位数 / 桶分布（kind 缺省返回全部 kind）。 */
  histograms: (projectId: number, params: BPFHistogramParams = {}) =>
    get<{ list: BPFHistogramDistribution[] }>(
      `/api/v1/projects/${projectId}/bpf/histograms`,
      params as Record<string, unknown>,
    ),
  /** 内核事件列表（支持 kind/severity/quality/时间窗过滤）。 */
  kernelEvents: (projectId: number, params: BPFEventParams = {}) =>
    get<{ list: BPFKernelEvent[] }>(
      `/api/v1/projects/${projectId}/bpf/kernel-events`,
      params as Record<string, unknown>,
    ),
  /** 窗口内出现过的直方图 kind 清单。 */
  kinds: (projectId: number, params: { from?: number; to?: number } = {}) =>
    get<{ list: BPFHistogramSample[] }>(
      `/api/v1/projects/${projectId}/bpf/kinds`,
      params as Record<string, unknown>,
    ),
};
