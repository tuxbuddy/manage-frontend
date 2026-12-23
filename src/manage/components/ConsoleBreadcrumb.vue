<template>
  <!-- 复刻原版面包屑：根节点取 nav.ts 的观测域分组（主机与资产/观测与诊断/
       安全/运维/系统管理），单组页与无分组页只显示自身标题；
       分区直达路由（monitoring/bottleneck 等）按「分组 > 页面 > 分区」三级渲染；
       noBreadcrumb 页面（AI）不渲染。 -->
  <el-breadcrumb v-if="crumbs.length" separator-icon="ArrowRight" class="console-breadcrumb">
    <el-breadcrumb-item v-for="(item, i) in crumbs" :key="`${item.to}-${i}`" :to="item.to === route.path ? route.fullPath : { path: item.to, query: { project_id: route.query.project_id } }">
      {{ item.title }}
    </el-breadcrumb-item>
  </el-breadcrumb>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { TERMS } from '@/manage/terms';
import { navRootOf } from '@/manage/nav';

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
  monitoring: '系统健康总览',
  ai: 'AI 系统诊断',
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
  const page = segments[1];
  if (!page) return [];

  const metaTitle = (route.meta?.title as string | undefined) || '';
  // /manage/projects/list 是部门列表，与 /manage/projects（部门信息）区分标题。
  const isProjectList = page === 'projects' && segments[2] === 'list';
  const ownership = route.path === '/manage/instances' && route.query.view === 'ownership';
  const pageTitle = isProjectList ? '全部部门' : TITLES[page] || metaTitle || decodeURIComponent(page);
  const title = ownership ? '业务归属' : pageTitle;
  // 分组根节点由 nav.ts 推导（issue #10）：菜单重组后面包屑自动跟随。
  const root = navRootOf(page);
  // 列表页自身就是终点，不再追加「详情」级（此前会渲染出「全部部门 > 全部部门」）。
  if (isProjectList) {
    const listCrumbs: Crumb[] = root ? [{ to: root.to, title: root.title }] : [];
    listCrumbs.push({ to: route.path, title });
    return listCrumbs;
  }
  if (!root) {
    // 无分组页（工作台等单级菜单）：只显示自身标题。
    return [{ to: `/manage/${page}`, title }];
  }
  const isDetail = segments.length > 2;
  const result: Crumb[] = [{ to: root.to, title: root.title }];
  result.push({ to: `/manage/${page}`, title });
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
