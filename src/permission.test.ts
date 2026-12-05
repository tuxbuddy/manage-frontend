import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { hasRoutePermission } from './utils/routePermission';

const menuList = {
  menus: [
    {
      menu: { route_path: '/instance' },
      sub_menu: [{ menu: { route_path: '/instance/instance/' }, sub_menu: [] }],
    },
  ],
  global: [{ menu: { route_path: '/overview/dashboard' }, sub_menu: [] }],
};

describe('tab route cache restoration', () => {
  it('does not delete the cache during normal navigation', () => {
    const source = readFileSync('src/permission.js', 'utf8');
    expect(source).not.toContain("localStorage.removeItem('tabRouterList')");
  });
});

describe('route permission enforcement', () => {
  it('allows exact routes listed by the menu service', () => {
    expect(hasRoutePermission('/overview/dashboard', menuList)).toBe(true);
  });

  it('collects nested menu routes recursively', () => {
    expect(hasRoutePermission('/instance/instance', menuList)).toBe(true);
  });

  it('allows hidden detail routes through an explicit source permission', () => {
    expect(hasRoutePermission('/instance/instanceDetail', menuList, '/instance/instance')).toBe(true);
    expect(hasRoutePermission('/ipDetail', menuList, '/instance/instance')).toBe(true);
  });

  it('denies registered routes that are absent from the menu response', () => {
    expect(hasRoutePermission('/setting/project', menuList)).toBe(false);
    expect(hasRoutePermission('/instance/arbitrary-child', menuList)).toBe(false);
    expect(hasRoutePermission('/instance/instance-extra', menuList)).toBe(false);
  });

  it('ignores relative menu paths that violate the backend contract', () => {
    const invalidMenuList = {
      menus: [{ menu: { route_path: 'instance/instance' }, sub_menu: [] }],
      global: [],
    };
    expect(hasRoutePermission('/instance/instance', invalidMenuList)).toBe(false);
  });

  it.each(['/login', '/permission/reset-password', '/result/403'])('keeps system route %s accessible', (path) => {
    expect(hasRoutePermission(path, { menus: [], global: [] })).toBe(true);
  });
});
