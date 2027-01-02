// 侧栏与面包屑共用任务分组。旧 dashboard 书签仍由路由表处理。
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
  section?: string;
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
    title: '主机与资产',
    icon: 'desktop',
    children: [
      { type: 'leaf', path: '/manage/instances', title: TERMS.INSTANCE },
      { type: 'leaf', path: '/manage/clusters', title: TERMS.CLUSTER },
      { type: 'leaf', path: '/manage/ownership', title: '业务归属' },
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
      { type: 'leaf', path: '/manage/ai', title: 'AI 系统诊断' },
    ],
  },
  {
    type: 'group',
    value: '/manage/security-group',
    title: '安全',
    icon: 'secured',
    children: [
      { type: 'leaf', path: '/manage/security', title: '漏洞管理' },
      // 安全基线（TuxBuddy#35 一期）：主机安全防护——基线核查发现面。
      { type: 'leaf', path: '/manage/security-baseline', title: '安全基线' },
      // 补丁管理（Patch Center）：补丁目录 / 基线 / 评估 / 治理计划。
      { type: 'leaf', path: '/manage/patches', title: '补丁修复' },
    ],
  },
  {
    type: 'group',
    value: '/manage/diag-group',
    title: '运维',
    icon: 'view-list',
    children: [
      { type: 'leaf', path: '/manage/commands', title: '命令助手' },
      { type: 'leaf', path: '/manage/terminal', title: '远程终端' },
      { type: 'leaf', path: '/manage/operations', title: '运维任务' },
      { type: 'leaf', path: '/manage/jobs', title: '处置编排' },
    ],
  },
  {
    type: 'group',
    value: '/manage/setting-group',
    title: '系统管理',
    icon: 'setting',
    children: [
      { type: 'leaf', section: '组织与权限', path: '/manage/projects', title: `${TERMS.PROJECT}信息` },
      { type: 'leaf', section: '组织与权限', path: '/manage/organization', title: '组织架构' },
      { type: 'leaf', section: '组织与权限', path: '/manage/users', title: '用户管理', superOnly: true },
      { type: 'leaf', section: '节点接入', path: '/manage/agents', title: '节点准入' },
      { type: 'leaf', section: '节点接入', path: '/manage/plugins', title: '插件管理' },
      { type: 'leaf', section: '节点接入', path: '/manage/relay', title: '中继管理' },
      { type: 'leaf', section: '软件分发', path: '/manage/artifacts', title: '物料管理' },
      { type: 'leaf', section: '软件分发', path: '/manage/repositories', title: '仓库管理' },
      { type: 'leaf', section: '软件分发', path: '/manage/repository-tasks', title: '任务总览' },
      { type: 'leaf', section: '软件分发', path: '/manage/repository-nodes', title: '仓库节点' },
      { type: 'leaf', section: '软件分发', path: '/manage/repository-sources', title: '上游源' },
      { type: 'leaf', section: '审计', path: '/manage/audit', title: '操作记录', superOnly: true },
    ],
  },
];

/** 面包屑根节点推导用：旧收敛页按语义归到现行分组（菜单里没有该入口）。 */
const NAV_PAGE_ALIASES: Record<string, string> = {
  dashboard: 'instances',
  'repository-ops': 'repositories',
};

/** 按登录身份过滤可见条目：superOnly 叶子仅超管渲染（分组内子项同规则）。 */
export function visibleNavEntries(isSuperAdmin: boolean, ownershipEnabled = true): NavEntry[] {
  return NAV_ENTRIES.flatMap<NavEntry>((entry) => {
    if (entry.type === 'leaf') return entry.superOnly && !isSuperAdmin ? [] : [entry];
    const children = entry.children.filter((child) => (!child.superOnly || isSuperAdmin) && (ownershipEnabled || child.path !== '/manage/ownership'));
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
export function activeNavPath(routePath: string, entries: NavEntry[] = NAV_ENTRIES, view?: unknown): string {
  const path = routePath.replace(/\/+$/, '') || '/';
  if (path === '/manage/instances' && view === 'ownership' && navLeafPaths(entries).includes('/manage/ownership')) {
    return '/manage/ownership';
  }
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
