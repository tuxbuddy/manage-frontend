// 主导航结构测试（issue #10）：观测域分组 + 管理域收敛进「系统管理」。
//
// 锁三件事：
//   1. 只重组不删改——旧菜单的全部页面路径都在，且全部在路由表里注册（不 404）；
//   2. 管理域入口只出现在「系统管理」分组下，超管项语义与旧菜单一致；
//   3. 面包屑根节点由 nav.ts 推导，菜单与面包屑不会各说各话。
import { describe, expect, it } from 'vitest';
import router from '@/router';
import {
  NAV_ENTRIES,
  navLeafPaths,
  navRootOf,
  visibleNavEntries,
  type NavGroup,
} from './nav';

// 重组前 ManageLayout.vue 的全部菜单页面（issue #10 取证清单，缺一即回归）。
const LEGACY_MENU_PATHS = [
  '/manage/workbench',
  '/manage/dashboard',
  '/manage/clusters',
  '/manage/instances',
  '/manage/commands',
  '/manage/operations',
  '/manage/monitoring',
  '/manage/ai',
  '/manage/repositories',
  '/manage/repository-tasks',
  '/manage/repository-nodes',
  '/manage/repository-sources',
  '/manage/projects',
  '/manage/organization',
  '/manage/plugins',
  '/manage/agents',
  '/manage/artifacts',
  '/manage/users',
  '/manage/audit',
];

// 管理域页面（issue #10：收敛进「系统管理」，不占导航中心）。
const ADMIN_PATHS = [
  '/manage/projects',
  '/manage/organization',
  '/manage/plugins',
  '/manage/agents',
  '/manage/artifacts',
  '/manage/users',
  '/manage/audit',
];

function groups(): NavGroup[] {
  return NAV_ENTRIES.filter((entry): entry is NavGroup => entry.type === 'group');
}

describe('导航结构（issue #10）', () => {
  it('旧菜单全部页面路径保留且不重复', () => {
    const paths = navLeafPaths();
    const broken = LEGACY_MENU_PATHS.filter((path) => paths.filter((item) => item === path).length !== 1);
    expect(broken, '以下路径应恰好在菜单中出现一次').toEqual([]);
    expect(paths).toHaveLength(LEGACY_MENU_PATHS.length);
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
      if (basename === 'repository-ops') return false;
      return !leafBasenames.has(basename);
    });
    expect(unlinked, '路由页必须有菜单入口').toEqual([]);
  });

  it('观测域分组居前，管理域收敛在最后的「系统管理」', () => {
    expect(NAV_ENTRIES[0]).toMatchObject({ type: 'leaf', path: '/manage/workbench' });
    expect(groups().map((group) => group.title)).toEqual([
      '主机与集群',
      '监控与内核',
      '命令与运维',
      '软件仓库',
      '系统管理',
    ]);
    const last = NAV_ENTRIES[NAV_ENTRIES.length - 1] as NavGroup;
    expect(last.title).toBe('系统管理');
    expect(last.children.map((child) => child.path)).toEqual(ADMIN_PATHS);
  });

  it('管理域入口只出现在「系统管理」下', () => {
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
  });

  it('超管项（用户管理/操作记录）沿用身份过滤，其余菜单对所有人可见', () => {
    const adminOnly = ['/manage/users', '/manage/audit'];
    const forUser = navLeafPaths(visibleNavEntries(false));
    const forAdmin = navLeafPaths(visibleNavEntries(true));
    expect(adminOnly.filter((path) => forUser.includes(path)), '超管项不应展示给普通用户').toEqual([]);
    expect(adminOnly.filter((path) => !forAdmin.includes(path))).toEqual([]);
    const required = LEGACY_MENU_PATHS.filter((path) => !adminOnly.includes(path));
    expect(required.filter((path) => !forUser.includes(path)), '普通用户应看到全部非超管菜单').toEqual([]);
    expect(forAdmin).toHaveLength(LEGACY_MENU_PATHS.length);
  });
});

describe('面包屑根节点与菜单同源（navRootOf）', () => {
  it('分组页取分组标题与分组首页', () => {
    expect(navRootOf('instances')).toEqual({ title: '主机与集群', to: '/manage/dashboard' });
    expect(navRootOf('dashboard')).toEqual({ title: '主机与集群', to: '/manage/dashboard' });
    expect(navRootOf('monitoring')).toEqual({ title: '监控与内核', to: '/manage/monitoring' });
    expect(navRootOf('commands')).toEqual({ title: '命令与运维', to: '/manage/commands' });
    expect(navRootOf('operations')).toEqual({ title: '命令与运维', to: '/manage/commands' });
    expect(navRootOf('repositories')).toEqual({ title: '软件仓库', to: '/manage/repositories' });
    expect(navRootOf('audit')).toEqual({ title: '系统管理', to: '/manage/projects' });
  });

  it('旧收敛页经别名归组；无分组页返回 undefined（面包屑只显示自身）', () => {
    expect(navRootOf('repository-ops')).toEqual({ title: '软件仓库', to: '/manage/repositories' });
    expect(navRootOf('workbench')).toBeUndefined();
  });
});
