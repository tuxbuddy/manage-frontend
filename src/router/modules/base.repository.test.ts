// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('repository routes', () => {
  it('exposes four repository workspaces and keeps only detail hidden', () => {
    const source = readFileSync(resolve('src/router/modules/base.ts'), 'utf8');

    expect(source).toContain("path: '/repository'");
    expect(source).toContain("redirect: '/repository/list'");
    expect(source).toContain("component: () => import('@/pages/repository/index.vue')");
    expect(source).toContain("component: () => import('@/pages/repository/tasks.vue')");
    expect(source).toContain("component: () => import('@/pages/repository/nodes.vue')");
    expect(source).toContain("meta: { title: '仓库节点', permissionPath: '/repository/list' }");
    expect(source).toContain("component: () => import('@/pages/repository/sources.vue')");
    expect(source).toContain("component: () => import('@/pages/repository/detail.vue')");
    expect(source).toContain("meta: { title: '上游源', permissionPath: '/repository/list' }");
    expect(source).toContain("meta: { title: '仓库详情', hidden: true, permissionPath: '/repository/list' }");
  });
});
