// 主导航结构测试（issue #10 + epic TuxBuddy#17 验收①）：观测域分组 + 管理域收敛进「系统管理」。
//
// 锁四件事：
//   1. 每个菜单页都已注册，旧总览书签通过重定向保留；
//   2. 管理域入口（含软件仓库 4 页）只出现在「系统管理」分组下，超管项语义与旧菜单一致；
//   3. 面包屑根节点由 nav.ts 推导，菜单与面包屑不会各说各话；
//   4. epic #17 §十 四层观测导航形态：系统健康总览 → 系统瓶颈分布 → 内核异常时间线 → AI 系统诊断。
import { describe, expect, it } from 'vitest';
import router from '@/router';
import {
  NAV_ENTRIES,
  activeNavPath,
  navLeafPaths,
  navRootOf,
  visibleNavEntries,
  type NavGroup,
} from './nav';

// 工作台作为首页，原仪表盘通过兼容路由进入主机。
const LEGACY_MENU_PATHS = [
  '/manage/workbench',
  '/manage/ownership',
  '/manage/clusters',
  '/manage/instances',
  '/manage/commands',
  '/manage/terminal',
  '/manage/operations',
  '/manage/jobs',
  '/manage/monitoring',
  '/manage/ai',
  '/manage/repositories',
  '/manage/repository-tasks',
  '/manage/repository-nodes',
  '/manage/repository-sources',
  '/manage/projects',
  '/manage/organization',
  '/manage/plugins',
  '/manage/relay',
  '/manage/agents',
  '/manage/artifacts',
  '/manage/users',
  '/manage/audit',
];


// 管理域页面（epic #17：软件仓库/用户/项目/配置统一收敛进「系统管理」，不占导航中心）。
const ADMIN_PATHS = [
  '/manage/projects',
  '/manage/organization',
  '/manage/users',
  '/manage/agents',
  '/manage/plugins',
  '/manage/relay',
  '/manage/artifacts',
  '/manage/repositories',
  '/manage/repository-tasks',
  '/manage/repository-nodes',
  '/manage/repository-sources',
  '/manage/audit',
];

// 软件仓库 4 页：epic #17 要求从顶级分组收敛进「系统管理」。
const REPOSITORY_PATHS = [
  '/manage/repositories',
  '/manage/repository-tasks',
  '/manage/repository-nodes',
  '/manage/repository-sources',
];

const OBSERVATION_LAYER_PATHS = ['/manage/monitoring/bottleneck', '/manage/monitoring/kernel-timeline', '/manage/alerts'];
// 安全分组独立保留原入口。
const OBSERVATION_LAYER_PATHS2 = ['/manage/security', '/manage/security-baseline', '/manage/patches'];
const ALL_MENU_PATHS = [...LEGACY_MENU_PATHS, ...OBSERVATION_LAYER_PATHS, ...OBSERVATION_LAYER_PATHS2];

function groups(): NavGroup[] {
  return NAV_ENTRIES.filter((entry): entry is NavGroup => entry.type === 'group');
}

describe('导航结构（issue #10 + epic #17）', () => {
  it('当前菜单路径无重复，分区直达路由恰好各出现一次', () => {
    const paths = navLeafPaths();
    const broken = [...LEGACY_MENU_PATHS, ...OBSERVATION_LAYER_PATHS].filter(
      (path) => paths.filter((item) => item === path).length !== 1,
    );
    expect(broken, '以下路径应恰好在菜单中出现一次').toEqual([]);
    expect(paths).toHaveLength(ALL_MENU_PATHS.length);
  });

  it('每个菜单路径都在路由表注册（无死链）', () => {
    const manage = router.options.routes.find((route) => route.path === '/manage');
    const registered = new Set(
      (manage?.children || []).map((child) => `/manage/${child.path}`.replace(/\/$/, '')),
    );
    const unregistered = navLeafPaths().filter((path) => !registered.has(path));
    expect(unregistered, '菜单路径必须在 src/router/index.js 注册').toEqual([]);

    // 反向：路由表里的业务页都还能从菜单到达（除登录/详情页/旧收敛页）。
    const leafBasenames = new Set(navLeafPaths().map((path) => path.replace('/manage/', '')));
    const detailPrefixes = ['instances/', 'repositories/', 'projects/'];
    const unlinked = Array.from(registered).filter((path) => {
      const basename = path.replace('/manage/', '');
      if (!basename || basename === 'login') return false;
      if (detailPrefixes.some((prefix) => basename.startsWith(prefix))) return false;
      // repository-ops 是旧收敛页（无菜单入口，路由与面包屑别名保留）。
      if (basename === 'repository-ops' || basename === 'dashboard') return false;
      return !leafBasenames.has(basename);
    });
    expect(unlinked, '路由页必须有菜单入口').toEqual([]);
  });

  it('观测域分组居前，管理域收敛在最后的「系统管理」', () => {
    expect(NAV_ENTRIES[0]).toMatchObject({ type: 'leaf', path: '/manage/workbench' });
    expect(groups().map((group) => group.title)).toEqual([
      '主机与资产',
      '观测与诊断',
      '安全',
      '运维',
      '系统管理',
    ]);
    const last = NAV_ENTRIES[NAV_ENTRIES.length - 1] as NavGroup;
    expect(last.title).toBe('系统管理');
    expect(last.children.map((child) => child.path)).toEqual(ADMIN_PATHS);
  });

  it('管理域入口（含软件仓库 4 页）只出现在「系统管理」下', () => {
    const topLevelAdmin = NAV_ENTRIES.filter(
      (entry) => entry.type === 'leaf' && ADMIN_PATHS.includes(entry.path),
    );
    expect(topLevelAdmin, '管理域不应是顶层菜单').toEqual([]);
    const misplaced = NAV_ENTRIES.flatMap((entry) =>
      entry.type === 'group' && entry.title !== '系统管理'
        ? entry.children.filter((child) => ADMIN_PATHS.includes(child.path))
        : [],
    );
    expect(misplaced, '管理域入口必须收敛进「系统管理」').toEqual([]);
    // 软件仓库不再是独立顶级分组（epic #17 缺口 1）。
    expect(groups().map((group) => group.title)).not.toContain('软件仓库');
    const repoGroup = NAV_ENTRIES.find(
      (entry) => entry.type === 'group' && entry.value === '/manage/repo-group',
    );
    expect(repoGroup, '旧软件仓库分组占位应已随收敛移除').toBeUndefined();
    // 4 页逐条落在系统管理分组内（epic #17 正文「管理类（软件仓库…）收进系统管理」）。
    const systemAdmin = NAV_ENTRIES[NAV_ENTRIES.length - 1] as NavGroup;
    const systemAdminPaths = systemAdmin.children.map((child) => child.path);
    REPOSITORY_PATHS.forEach((path) =>
      expect(systemAdminPaths, `${path} 应收敛进「系统管理」`).toContain(path),
    );
  });

  it('超管项（用户管理/操作记录）沿用身份过滤，其余菜单对所有人可见', () => {
    const adminOnly = ['/manage/users', '/manage/audit'];
    const forUser = navLeafPaths(visibleNavEntries(false));
    const forAdmin = navLeafPaths(visibleNavEntries(true));
    expect(adminOnly.filter((path) => forUser.includes(path)), '超管项不应展示给普通用户').toEqual([]);
    expect(adminOnly.filter((path) => !forAdmin.includes(path))).toEqual([]);
    const required = ALL_MENU_PATHS.filter((path) => !adminOnly.includes(path));
    expect(required.filter((path) => !forUser.includes(path)), '普通用户应看到全部非超管菜单').toEqual([]);
    expect(forAdmin).toHaveLength(ALL_MENU_PATHS.length);
  });
});

describe('epic #17 §十 四层观测导航', () => {
  it('观测与诊断分组按「健康总览 → 瓶颈分布 → 内核时间线 → AI 诊断」排列', () => {
    const group = groups().find((item) => item.title === '观测与诊断');
    expect(group, '应存在「观测与诊断」分组承载四层观测导航').toBeDefined();
    expect(group!.children.map((child) => [child.path, child.title])).toEqual([
      ['/manage/monitoring', '系统健康总览'],
      ['/manage/monitoring/bottleneck', '系统瓶颈分布'],
      ['/manage/monitoring/kernel-timeline', '内核异常时间线'],
      ['/manage/alerts', '告警中心'],
      ['/manage/ai', 'AI 系统诊断'],
    ]);
  });

  it('分区直达路由带 meta.section（落地滚动锚点）且与菜单标题一致', () => {
    const manage = router.options.routes.find((route) => route.path === '/manage');
    const byPath = new Map((manage?.children || []).map((child) => [`/manage/${child.path}`, child]));
    const bottleneck = byPath.get('/manage/monitoring/bottleneck');
    const timeline = byPath.get('/manage/monitoring/kernel-timeline');
    expect(bottleneck?.meta?.section, '瓶颈分区路由应带 section 锚点').toBe('bottleneck');
    expect(timeline?.meta?.section, '时间线路由应带 section 锚点').toBe('kernel-events');
    expect(bottleneck?.meta?.title).toBe('系统瓶颈分布');
    expect(timeline?.meta?.title).toBe('内核异常时间线');
    expect(byPath.get('/manage/monitoring')?.meta?.title).toBe('系统健康总览');
  });
});

describe('侧栏菜单高亮（activeNavPath）', () => {
  it('详情页收敛到所属列表菜单，进入详情不再丢失侧栏高亮', () => {
    expect(activeNavPath('/manage/instances/355')).toBe('/manage/instances');
    expect(activeNavPath('/manage/instances/by-ip/172.30.16.181')).toBe('/manage/instances');
    expect(activeNavPath('/manage/projects/1')).toBe('/manage/projects');
    expect(activeNavPath('/manage/projects/list')).toBe('/manage/projects');
    expect(activeNavPath('/manage/repositories/42')).toBe('/manage/repositories');
  });

  it('观测分区直达路由按最长匹配保持精确高亮', () => {
    expect(activeNavPath('/manage/monitoring/bottleneck')).toBe('/manage/monitoring/bottleneck');
    expect(activeNavPath('/manage/monitoring/kernel-timeline')).toBe('/manage/monitoring/kernel-timeline');
    expect(activeNavPath('/manage/monitoring')).toBe('/manage/monitoring');
  });

  it('旧收敛页 repository-ops 仍归到仓库管理', () => {
    expect(activeNavPath('/manage/repository-ops')).toBe('/manage/repositories');
  });
});

describe('面包屑根节点与菜单同源（navRootOf）', () => {
  it('分组页取分组标题与分组首页', () => {
    expect(navRootOf('instances')).toEqual({ title: '主机与资产', to: '/manage/instances' });
    expect(navRootOf('dashboard')).toEqual({ title: '主机与资产', to: '/manage/instances' });
    expect(navRootOf('monitoring')).toEqual({ title: '观测与诊断', to: '/manage/monitoring' });
    expect(navRootOf('commands')).toEqual({ title: '运维', to: '/manage/commands' });
    expect(navRootOf('operations')).toEqual({ title: '运维', to: '/manage/commands' });
    expect(navRootOf('repositories')).toEqual({ title: '系统管理', to: '/manage/projects' });
    expect(navRootOf('audit')).toEqual({ title: '系统管理', to: '/manage/projects' });
  });

  it('旧收敛页经别名归组；无分组页返回 undefined（面包屑只显示自身）', () => {
    expect(navRootOf('repository-ops')).toEqual({ title: '系统管理', to: '/manage/projects' });
    expect(navRootOf('workbench')).toBeUndefined();
  });
});

describe('控制台工作台与归属视图', () => {
  it('按查询参数高亮归属入口，停用时退回主机', () => {
    expect(activeNavPath('/manage/instances', visibleNavEntries(false), 'ownership')).toBe('/manage/ownership');
    expect(activeNavPath('/manage/instances', visibleNavEntries(true, false), 'ownership')).toBe('/manage/instances');
    expect(navRootOf('security')).toEqual({ title: '安全', to: '/manage/security' });
    expect(navRootOf('security-baseline')).toEqual(navRootOf('security'));
  });

  it('工作台作为缺省入口，旧主机总览保留部门、筛选和锚点', () => {
    const manage = router.options.routes.find(r => r.path === '/manage');
    expect(manage?.redirect).toBe('/manage/workbench');
    const dashboard = manage?.children?.find(r => r.path === 'dashboard');
    const ownership = manage?.children?.find(r => r.path === 'ownership');
    const location = { query: { project_id: '7', keyword: 'web' }, hash: '#list' };
    expect(dashboard?.redirect).toBeTypeOf('function');
    expect(ownership?.redirect).toBeTypeOf('function');
    if (typeof dashboard?.redirect === 'function' && typeof ownership?.redirect === 'function') {
      const resolved = router.resolve({ path: '/manage/dashboard', ...location });
      expect(dashboard.redirect(resolved, router.currentRoute.value)).toMatchObject({ path: '/manage/instances', ...location });
      expect(ownership.redirect(resolved, router.currentRoute.value)).toMatchObject({ path: '/manage/instances', query: { ...location.query, view: 'ownership' } });
    }
  });
});
