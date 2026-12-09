<template>
  <!-- 复刻原版面包屑：以模块名作为根节点（主机管理/系统诊断/软件仓库/设置），
       单级菜单页只显示自身标题；noBreadcrumb 页面（AI）不渲染。 -->
  <t-breadcrumb v-if="crumbs.length" :max-item-width="150" class="console-breadcrumb">
    <t-breadcrumb-item v-for="item in crumbs" :key="item.to" :to="item.to">
      {{ item.title }}
    </t-breadcrumb-item>
  </t-breadcrumb>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { TERMS } from '@/manage/terms';

const route = useRoute();

// 页面标题表（与 ManageLayout 菜单一致）。
const TITLES: Record<string, string> = {
  dashboard: `${TERMS.PROJECT}总览`,
  instances: TERMS.INSTANCE,
  clusters: TERMS.CLUSTER,
  commands: '命令助手',
  operations: '运维任务',
  repositories: '仓库管理',
  'repository-tasks': '任务总览',
  'repository-nodes': '仓库节点',
  'repository-sources': '上游源',
  'repository-ops': '仓库运维',
  monitoring: '整机监控',
  ai: 'AI 智能助手',
  projects: `${TERMS.PROJECT}信息`,
  organization: '组织架构',
  plugins: '插件管理',
  agents: '节点准入',
  artifacts: '物料管理',
  users: '用户管理',
  audit: '操作记录',
};

// 模块名根节点：与原版「主机管理 > 环境」「软件仓库 > 仓库管理」一致。
const ROOTS: Record<string, { title: string; to: string }> = {
  instances: { title: '主机管理', to: '/manage/instances' },
  clusters: { title: '主机管理', to: '/manage/instances' },
  commands: { title: '系统诊断', to: '/manage/commands' },
  operations: { title: '系统诊断', to: '/manage/commands' },
  repositories: { title: '软件仓库', to: '/manage/repositories' },
  'repository-tasks': { title: '软件仓库', to: '/manage/repositories' },
  'repository-nodes': { title: '软件仓库', to: '/manage/repositories' },
  'repository-sources': { title: '软件仓库', to: '/manage/repositories' },
  'repository-ops': { title: '软件仓库', to: '/manage/repositories' },
  projects: { title: '设置', to: '/manage/projects' },
  organization: { title: '设置', to: '/manage/projects' },
  plugins: { title: '设置', to: '/manage/projects' },
  agents: { title: '设置', to: '/manage/projects' },
  artifacts: { title: '设置', to: '/manage/projects' },
  users: { title: '设置', to: '/manage/projects' },
  audit: { title: '设置', to: '/manage/projects' },
};

interface Crumb {
  to: string;
  title: string;
}

const crumbs = computed<Crumb[]>(() => {
  if (route.matched.some((r) => r.meta?.noBreadcrumb)) return [];
  const segments = route.path.split('/').filter((item) => item.length);
  const page = segments[1];
  if (!page) return [];

  const metaTitle = (route.meta?.title as string | undefined) || '';
  // /manage/projects/list 是部门列表，与 /manage/projects（部门信息）区分标题。
  const title = segments[2] === 'list' ? '全部部门' : TITLES[page] || metaTitle || decodeURIComponent(page);
  const root = ROOTS[page];
  if (!root) {
    // 单级菜单页（部门总览、整机监控）：只显示自身标题。
    return [{ to: `/manage/${page}`, title }];
  }
  const isDetail = segments.length > 2;
  const result: Crumb[] = [{ to: root.to, title: root.title }];
  result.push({ to: `/manage/${page}`, title: isDetail ? title : title });
  if (isDetail) {
    result.push({ to: route.path, title: metaTitle || '详情' });
  }
  return result;
});
</script>

<style lang="less" scoped>
.console-breadcrumb {
  margin-bottom: 8px;
  font-size: 14px;
}
</style>
