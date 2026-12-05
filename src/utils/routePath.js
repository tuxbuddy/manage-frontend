export default function matchesRoutePath(path, routePath, includeChildren = false) {
  return path === routePath || (includeChildren && path.startsWith(`${routePath}/`));
}
