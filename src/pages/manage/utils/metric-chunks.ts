/**
 * counter 原始点查询的分片规划（issue #22）。
 *
 * 原始采样点接口（/metrics/query）单次最多返回 1 万行，长窗口必须分片；
 * 但原始采样点不可变，Monitoring.vue 按「片 start+end+节点」缓存已完成
 * 的分片，自动刷新只重取尾部片。缓存要命中，分片边界就不能随窗口整体
 * 前移而漂移——这里把分片锚定到 chunkLength 对齐的固定栅格：
 *   - chunkLength 在 chunkSeconds 栅格上取整：窗口需要的栅格片数超过
 *     maxChunks 时拉长每片（如 7d → 50400s），保持每片行数口径与旧版
 *     「上限 12 片」一致；短窗口 chunkLength = chunkSeconds 不变；
 *   - 边界取 anchor + i*chunkLength（anchor 为 from 所在栅格起点），
 *     窗口前移不足一个栅格时除尾片外边界完全不变（缓存命中）；
 *   - 尾片对齐 to，跨栅格时（每 chunkLength 一次）边界整体迁移一次，
 *     缓存由调用方的淘汰逻辑兜底；
 *   - 片数上界 = ceil(span/chunkLength) + 1 ≤ maxChunks + 1，覆盖区间
 *     恒为 [anchor, to] ⊇ [from, to]（不丢最旧片，起点不缩水）。
 */
export interface CounterChunkPlan {
  start: number;
  end: number;
}

export function planCounterChunks(
  from: number,
  to: number,
  chunkSeconds: number,
  maxChunks: number,
): CounterChunkPlan[] {
  const span = Math.max(to - from, 1);
  const chunkLength = chunkSeconds * Math.max(1, Math.ceil(span / chunkSeconds / maxChunks));
  const anchor = Math.floor(from / chunkLength) * chunkLength;
  const count = Math.max(1, Math.ceil((to - anchor) / chunkLength));
  const plans: CounterChunkPlan[] = [];
  for (let i = 0; i < count; i += 1) {
    const start = anchor + i * chunkLength;
    plans.push({ start, end: Math.min(start + chunkLength, to) });
  }
  return plans;
}
