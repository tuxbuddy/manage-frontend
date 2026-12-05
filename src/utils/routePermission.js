const SYSTEM_ROUTE_PREFIXES = ['/permission', '/result'];

function normalizeRoutePath(path) {
  if (typeof path !== 'string' || path.length === 0) return '';
  const pathname = path.split(/[?#]/, 1)[0];
  // MenuList.route_path 与 Vue Router 约定使用绝对路径；相对路径按无效配置处理。
  if (!pathname.startsWith('/')) return '';
  if (pathname === '/') return pathname;
  return pathname.replace(/\/+$/, '');
}

function addMenuRoutes(nodes, routes) {
  if (!Array.isArray(nodes)) return;

  nodes.forEach((node) => {
    const path = normalizeRoutePath(node?.menu?.route_path || node?.route_path);
    if (path) routes.add(path);
    addMenuRoutes(node?.sub_menu || node?.children, routes);
  });
}

export function collectMenuRoutePaths(menuList) {
  const routes = new Set();
  addMenuRoutes(menuList?.menus, routes);
  addMenuRoutes(menuList?.global, routes);
  return routes;
}

export function isSystemRoute(path) {
  const normalizedPath = normalizeRoutePath(path);
  if (normalizedPath === '/login') return true;
  return SYSTEM_ROUTE_PREFIXES.some((prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`));
}

export function hasRoutePermission(path, menuList, permissionPath) {
  if (isSystemRoute(path)) return true;

  // 仅允许规范化后的精确匹配。隐藏详情页必须通过 permissionPath 显式继承列表页权限。
  const allowedRoutes = collectMenuRoutePaths(menuList);
  const requiredRoutes = Array.isArray(permissionPath) ? permissionPath : [permissionPath || path];
  return requiredRoutes.some((route) => allowedRoutes.has(normalizeRoutePath(route)));
}
