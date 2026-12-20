// 主导航结构（issue #10 + epic TuxBuddy#17 验收①）：按观测域分组 + 管理域收敛进「系统管理」。
//
// 单一数据源：ManageLayout.vue 按此渲染侧栏，ConsoleBreadcrumb.vue 由此推导
// 面包屑根节点（分组标题 > 页面），nav.test.ts 锁住分组规则与路由可达性。
//
// 组织原则：
//   - 观测域分组：工作台 / 主机与集群 / 观测与诊断 / 命令与运维，运维动线
//     （任务、事件、指标、诊断命令）留在导航中心；「观测与诊断」按 epic #17 §十
//     四层观测导航形态排列：系统健康总览 → 系统瓶颈分布 → 内核异常时间线 →
//     AI 系统诊断（后两层是监控页分区直达路由，见 src/router/index.js）；
//   - 管理域收敛：部门信息、组织、插件、准入、物料、软件仓库 4 页、用户、
//     操作记录统一收进「系统管理」，不再单占顶层分组、不占导航中心；
//   - 只重组不删改：全部既有路由与菜单项原样保留（含旧分组占位 value），
//     superOnly 项沿用超管 v-if 语义（软件仓库 4 页原先全员可见，收敛后不变）。
import { TERMS } from './terms';

/** 叶子菜单（单页入口）。 */
export interface NavLeaf {
  type: 'leaf';
  /** 路由路径（必须在 src/router/index.js 的 /manage children 中注册）。 */
  path: string;
  title: string;
  /** 顶层叶子图标（分组图标在 NavGroup 上；分组内子项不带图标，与旧菜单一致）。 */
  icon?: string;
  /** 仅超管可见（用户管理 / 操作记录，与旧菜单 v-if 一致）。 */
  superOnly?: boolean;
}

/** 分组（t-submenu）：value 是分组占位值（非真实路由，沿用旧分组 value）。 */
export interface NavGroup {
  type: 'group';
  value: string;
  title: string;
  icon: string;
  children: NavLeaf[];
}

export type NavEntry = NavLeaf | NavGroup;

export const NAV_ENTRIES: NavEntry[] = [
  { type: 'leaf', path: '/manage/workbench', title: '工作台', icon: 'app' },
  {
    type: 'group',
    value: '/manage/instance-group',
    title: '主机与集群',
    icon: 'desktop',
    children: [
      { type: 'leaf', path: '/manage/dashboard', title: `${TERMS.PROJECT}总览` },
      { type: 'leaf', path: '/manage/clusters', title: TERMS.CLUSTER },
      { type: 'leaf', path: '/manage/instances', title: TERMS.INSTANCE },
    ],
  },
  {
    type: 'group',
    value: '/manage/monitor-group',
    title: '观测与诊断',
    icon: 'chart',
    // epic #17 §十 四层观测导航：健康总览 → 瓶颈分布 → 内核时间线 → AI 诊断。
    // 后两层是监控页分区直达路由（src/router/index.js），落地后滚动到对应分区。
    children: [
      { type: 'leaf', path: '/manage/monitoring', title: '系统健康总览' },
      { type: 'leaf', path: '/manage/monitoring/bottleneck', title: '系统瓶颈分布' },
      { type: 'leaf', path: '/manage/monitoring/kernel-timeline', title: '内核异常时间线' },
      { type: 'leaf', path: '/manage/alerts', title: '告警中心' },
      { type: 'leaf', path: '/manage/security', title: '漏洞管理' },
      // 安全基线（TuxBuddy#35 一期）：主机安全防护——基线核查发现面。
      { type: 'leaf', path: '/manage/security-baseline', title: '安全基线' },
      { type: 'leaf', path: '/manage/ai', title: 'AI 系统诊断' },
    ],
  },
  {
    type: 'group',
    value: '/manage/diag-group',
    title: '命令与运维',
    icon: 'secured',
    children: [
      { type: 'leaf', path: '/manage/commands', title: '命令助手' },
      { type: 'leaf', path: '/manage/terminal', title: '远程终端' },
      { type: 'leaf', path: '/manage/operations', title: '运维任务' },
    ],
  },
  {
    type: 'group',
    value: '/manage/setting-group',
    title: '系统管理',
    icon: 'setting',
    children: [
      { type: 'leaf', path: '/manage/projects', title: `${TERMS.PROJECT}信息` },
      { type: 'leaf', path: '/manage/organization', title: '组织架构' },
      { type: 'leaf', path: '/manage/plugins', title: '插件管理' },
      { type: 'leaf', path: '/manage/relay', title: '中继管理' },
      { type: 'leaf', path: '/manage/agents', title: '节点准入' },
      { type: 'leaf', path: '/manage/artifacts', title: '物料管理' },
      { type: 'leaf', path: '/manage/repositories', title: '仓库管理' },
      { type: 'leaf', path: '/manage/repository-tasks', title: '任务总览' },
      { type: 'leaf', path: '/manage/repository-nodes', title: '仓库节点' },
      { type: 'leaf', path: '/manage/repository-sources', title: '上游源' },
      { type: 'leaf', path: '/manage/users', title: '用户管理', superOnly: true },
      { type: 'leaf', path: '/manage/audit', title: '操作记录', superOnly: true },
    ],
  },
];

/** 面包屑根节点推导用：旧收敛页按语义归到现行分组（菜单里没有该入口）。 */
const NAV_PAGE_ALIASES: Record<string, string> = {
  'repository-ops': 'repositories',
};

/** 按登录身份过滤可见条目：superOnly 叶子仅超管渲染（分组内子项同规则）。 */
export function visibleNavEntries(isSuperAdmin: boolean): NavEntry[] {
  return NAV_ENTRIES.flatMap<NavEntry>((entry) => {
    if (entry.type === 'leaf') return entry.superOnly && !isSuperAdmin ? [] : [entry];
    const children = entry.children.filter((child) => !child.superOnly || isSuperAdmin);
    return children.length > 0 ? [{ ...entry, children }] : [];
  });
}

/** 展平全部菜单路径（分组占位 value 不计入）。 */
export function navLeafPaths(entries: NavEntry[] = NAV_ENTRIES): string[] {
  return entries.flatMap((entry) =>
    entry.type === 'leaf' ? [entry.path] : entry.children.map((child) => child.path),
  );
}

/**
 * activeNavPath：当前路由应高亮的侧栏菜单路径。
 *
 * 用「菜单叶子路径最长前缀匹配」，而不是直接取 URL 前三段：
 *   - 详情页 /manage/instances/:id、/manage/projects/:id、/manage/repositories/:id
 *     会收敛到所属列表菜单，进入详情不再丢失侧栏高亮；
 *   - /manage/monitoring/bottleneck 这类分区直达路由按最长匹配保持精确高亮；
 *   - 旧收敛页 repository-ops 归到仓库管理；未知路由保持原前三段兜底。
 */
export function activeNavPath(routePath: string, entries: NavEntry[] = NAV_ENTRIES): string {
  const path = routePath.replace(/\/+$/, '') || '/';
  const matched = navLeafPaths(entries)
    .filter((menuPath) => path === menuPath || path.startsWith(`${menuPath}/`))
    .sort((a, b) => b.length - a.length)[0];
  if (matched) return matched;
  if (path === '/manage/repository-ops' || path.startsWith('/manage/repository-ops/')) {
    return '/manage/repositories';
  }
  const segments = path.split('/').filter(Boolean).slice(0, 3);
  return `/${segments.join('/')}`;
}

export interface NavRoot {
  title: string;
  to: string;
}

/**
 * 面包屑根节点：页面归属的分组标题 + 分组首页路径。
 * 不在任何分组下的页面（旧收敛页经 alias 归组）返回 undefined，面包屑只显示自身。
 */
export function navRootOf(page: string, entries: NavEntry[] = NAV_ENTRIES): NavRoot | undefined {
  const target = NAV_PAGE_ALIASES[page] || page;
  const group = entries.find(
    (entry): entry is NavGroup =>
      entry.type === 'group' && entry.children.some((child) => child.path === `/manage/${target}`),
  );
  return group ? { title: group.title, to: group.children[0].path } : undefined;
}
