/**
 * Agent 版本漂移视图的纯逻辑（issue #13）。
 *
 * 背景：43 环境 23 台主机上 4 种 agent 版本并存，0.1.1 / 0.2.1 根本不领取
 * 命令任务（manage-service#62 实证），但界面只显示「在线」，用户下发命令后
 * 要等若干分钟才看到超时。这里回答三个问题：
 *   1. 机群里每种版本几台（分布）；
 *   2. 谁落后于推荐版本（漂移，黄色告警）；
 *   3. 谁低于命令通道下限（红标，下发必超时）。
 *
 * 推荐版本来源：控制面升级清单（GET /api/v1/agent-releases/status 的
 * manifest.latest）优先；清单未配置时回落机群最高版本。
 * 纯展示层归一化，不改任何接口契约；字段缺失（老数据）一律兜底。
 */

/**
 * 命令通道版本下限。
 *
 * 证据（manage-service#62）：0.1.1 / 0.2.1 实测从不领取 command-tasks，
 * 0.2.5-srctags 实测 1 秒内领取执行；0.2.2-srctags 与 0.2.5 同为 srctags
 * 构建，取 0.2.2 为下限。服务端能力门禁（#62）落地前，前端按该下限告警；
 * 落地后应改为直读接口字段。
 */
export const COMMAND_CHANNEL_MIN_VERSION = '0.2.2';

/** 版本分布里的「未上报版本」桶（老数据兜底，不参与最高版本计算）。 */
export const UNKNOWN_VERSION = '未知';

/** 取数字核心：去掉 -srctags 等后缀，按 . 分段（非数字段按 0）。 */
function parseVersion(version?: string | null): number[] {
  const core = (version || '').trim().split('-')[0];
  return core.split('.').map((part) => {
    const value = Number.parseInt(part, 10);
    return Number.isNaN(value) ? 0 : value;
  });
}

/** 语义化比较：逐段数字比，短的补 0；相等返回 0。 */
export function compareVersions(a?: string | null, b?: string | null): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** 低于参照版本（严格小于）。空版本/未知按「低于」处理（宁可多告警）。 */
export function isVersionBelow(version: string | null | undefined, floor: string): boolean {
  const normalized = (version || '').trim();
  if (!normalized || normalized === UNKNOWN_VERSION) return true;
  return compareVersions(normalized, floor) < 0;
}

/** 版本列表里的最高版本（跳过空值）。 */
export function maxVersion(versions: Array<string | null | undefined>): string {
  let best = '';
  versions.forEach((version) => {
    const normalized = (version || '').trim();
    if (!normalized || normalized === UNKNOWN_VERSION) return;
    if (!best || compareVersions(normalized, best) > 0) best = normalized;
  });
  return best;
}

/** 升级清单里各平台最新版本的最大值（manifest.latest[].version）。 */
export function manifestLatestVersion(
  manifest?: { latest?: Array<{ version?: string; os?: string; arch?: string }> } | null,
): string {
  return maxVersion((manifest?.latest || []).map((item) => item.version));
}

export interface AgentVersionStat {
  /** 版本串（未上报归入 UNKNOWN_VERSION 桶）。 */
  version: string;
  count: number;
  /** 是否为推荐/最新版本（漂移高亮的参照点）。 */
  latest: boolean;
  /** 命令通道是否可用（版本 ≥ COMMAND_CHANNEL_MIN_VERSION）。 */
  commandChannelOk: boolean;
}

export interface AgentVersionSummary {
  total: number;
  /** 按数量倒序的版本分布。 */
  stats: AgentVersionStat[];
  /** 参照版本：清单推荐优先，回落机群最高。 */
  recommended: string;
  recommendedSource: 'manifest' | 'fleet' | '';
  /** 低于参照版本（或未上报）的节点数。 */
  lagging: number;
  /** 低于命令通道下限的节点数。 */
  lowCommand: number;
}

/**
 * 版本分布 + 漂移统计。
 *
 * @param agents  节点列表（只需 agent_version 字段）
 * @param manifestLatest 控制面清单推荐版本（未配置/取不到传空）
 */
export function summarizeAgentVersions(
  agents: Array<{ agent_version?: string | null }>,
  manifestLatest?: string | null,
): AgentVersionSummary {
  const counts = new Map<string, number>();
  agents.forEach((agent) => {
    const version = (agent.agent_version || '').trim() || UNKNOWN_VERSION;
    counts.set(version, (counts.get(version) || 0) + 1);
  });
  const manifest = (manifestLatest || '').trim();
  const fleetMax = maxVersion([...counts.keys()]);
  const recommended = manifest || fleetMax;
  let recommendedSource: AgentVersionSummary['recommendedSource'] = '';
  if (manifest) recommendedSource = 'manifest';
  else if (fleetMax) recommendedSource = 'fleet';

  let lagging = 0;
  let lowCommand = 0;
  const stats: AgentVersionStat[] = [];
  counts.forEach((count, version) => {
    const known = version !== UNKNOWN_VERSION;
    const latest = known && !!recommended && compareVersions(version, recommended) >= 0;
    const commandChannelOk = known && !isVersionBelow(version, COMMAND_CHANNEL_MIN_VERSION);
    if (!latest) lagging += count;
    if (!commandChannelOk) lowCommand += count;
    stats.push({ version, count, latest, commandChannelOk });
  });
  stats.sort((a, b) => b.count - a.count);

  return {
    total: agents.length,
    stats,
    recommended,
    recommendedSource,
    lagging,
    lowCommand,
  };
}

/** 空摘要（未加载完成时的占位，避免模板里到处判空）。 */
export function emptyAgentVersionSummary(): AgentVersionSummary {
  return {
    total: 0,
    stats: [],
    recommended: '',
    recommendedSource: '',
    lagging: 0,
    lowCommand: 0,
  };
}

/** 分页响应的最小结构（PageData 的子集，页面与测试替身都只依赖这两项）。 */
export interface AgentPageLike<T> {
  list?: T[];
  total?: number;
}

/**
 * 全量拉取节点列表（分页循环）：版本分布与版本筛选都要整机群视图。
 *
 * 服务端 page_size 上限 100（normalizePaging），按 100/页循环；
 * cap 封顶（默认 1000 台）防止超大机群把页面拖死，capped=true 时
 * 调用方应提示「基于已加载的前 N 台」。
 */
export async function fetchAllAgents<T extends { agent_version?: string }>(
  fetchPage: (page: number, pageSize: number) => Promise<AgentPageLike<T>>,
  cap = 1000,
): Promise<{ agents: T[]; capped: boolean }> {
  const pageSize = 100;
  const maxPages = Math.max(1, Math.ceil(cap / pageSize));
  const agents: T[] = [];
  let total = 0;

  // 顺序拉页（递归而非并发）：整机群要一份一致快照，页数 ≤ 10 不值得并发。
  const walk = async (page: number): Promise<void> => {
    const data = await fetchPage(page, pageSize);
    const list = data.list || [];
    total = data.total ?? agents.length + list.length;
    agents.push(...list);
    if (list.length < pageSize || page >= maxPages) return;
    await walk(page + 1);
  };
  await walk(1);
  return { agents: agents.slice(0, cap), capped: total > cap };
}
