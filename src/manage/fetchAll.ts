/**
 * 「取全量」分页循环（issue #24）。
 *
 * manage-service 各域分页上限 100（normalizePaging / maxPageSize=100），
 * page_size 传 200/500 会被服务端静默截断——此前多处按 200/500 一次拉
 * 「全量」，第 101 条起静默丢失。所有要整机群/全项目视图的调用点统一走
 * fetchAllPages：按 100/页顺序循环（页数少，不值得并发），带 cap 封顶与
 * capped 标志（调用方据此提示「基于已加载的前 N 条」）。
 *
 * 节点/项目/用户/仓库各域共用同一个泛型；agent-version.ts 的
 * fetchAllAgents 是它的节点特化入口（保持既有调用方不变）。
 */

/** 分页响应的最小结构（PageData 的子集，页面与测试替身都只依赖这两项）。 */
export interface PageLike<T> {
  list?: T[];
  total?: number;
}

export interface FetchAllResult<T> {
  items: T[];
  /** 超出 cap 截断：调用方应提示数据不完整。 */
  capped: boolean;
}

export interface FetchAllOptions {
  /** 总量封顶（默认 1000），防止超大机群把页面拖死。 */
  cap?: number;
  /** 单页大小（默认 100，与服务端上限一致）。 */
  pageSize?: number;
}

export async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<PageLike<T>>,
  options: FetchAllOptions = {},
): Promise<FetchAllResult<T>> {
  const pageSize = options.pageSize ?? 100;
  const cap = options.cap ?? 1000;
  const maxPages = Math.max(1, Math.ceil(cap / pageSize));
  const items: T[] = [];
  let total = 0;

  // 顺序拉页（递归而非并发）：全量视图要一份一致快照，页数 ≤ 10 不值得并发。
  const walk = async (page: number): Promise<void> => {
    const data = await fetchPage(page, pageSize);
    const list = data.list || [];
    total = data.total ?? items.length + list.length;
    items.push(...list);
    if (list.length < pageSize || page >= maxPages) return;
    await walk(page + 1);
  };
  await walk(1);
  return { items: items.slice(0, cap), capped: total > cap };
}
