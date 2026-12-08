<template>
  <!-- 复刻原版按 path 逐段生成面包屑；noBreadcrumb 页面(AI)不渲染。 -->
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

// 菜单标题表（与 ManageLayout 菜单一致），供 path 段反查标题。
const TITLES: Record<string, string> = {
  manage: '首页',
  dashboard: `${TERMS.PROJECT}总览`,
  instances: TERMS.INSTANCE,
  clusters: TERMS.CLUSTER,
  commands: '命令助手',
  operations: '运维任务',
  repositories: '仓库管理',
  'repository-tasks': '任务总览',
  'repository-nodes': '仓库节点',
  'repository-sources': '上游源',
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

interface Crumb {
  to: string;
  title: string;
}

const crumbs = computed<Crumb[]>(() => {
  if (route.matched.some((r) => r.meta?.noBreadcrumb)) return [];
  const segments = route.path.split('/').filter((item) => item.length);
  const result: Crumb[] = [];
  segments.forEach((segment, index) => {
    const to = `/${segments.slice(0, index + 1).join('/')}`;
    const isLast = index === segments.length - 1;
    const metaTitle = route.meta?.title as string | undefined;
    let title = TITLES[segment] || decodeURIComponent(segment);
    if (isLast && route.name === 'ManageInstanceDetail') title = metaTitle || title;
    result.push({ to, title });
  });
  return result;
});
</script>

<style lang="less" scoped>
.console-breadcrumb {
  margin-bottom: 8px;
}
</style>
