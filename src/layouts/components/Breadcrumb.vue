<template>
  <!--
    crumbs 为空时整个 t-breadcrumb 节点都不渲染，避免 .tdesign-breadcrumb 的
    margin-bottom: 8px 在 AI 这类 noBreadcrumb 页面"占位"（DOM 里会留个空壳，
    把下方内容往下推 8px）。其它页面 crumbs 非空，行为不变。
  -->
  <t-breadcrumb v-if="crumbs.length" :max-item-width="'150'" class="tdesign-breadcrumb">
    <t-breadcrumbItem v-for="item in crumbs" :key="item.to" :to="item.to">
      <div style="display: flex; align-items: center">
        {{ item.title }}
      </div>
    </t-breadcrumbItem>
  </t-breadcrumb>
</template>

<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
  name: 'TdesignStarterBreadcrumb',
  props: {
    isVisible: Boolean,
  },
  computed: {
    crumbs() {
      // 路由 meta 显式声明 noBreadcrumb 的页面不展示（如 AI：聊天窗内已有标题栏）
      if (this.$route.matched.some((r) => r.meta?.noBreadcrumb)) return [];
      // 结果页面不展示面包屑
      if (this.$route.path.indexOf('/result') > -1) return [];
      const pathArray = this.$route.path.split('/').filter((item) => item.length);
      const breadcrumbs = pathArray.reduce((breadcrumbArray, path, idx) => {
        breadcrumbArray.push({
          path: idx === 0 ? path : `${breadcrumbArray[idx - 1].path}/${path}`,
          ...(path === 'permission' && idx === 0
            ? {}
            : { to: breadcrumbArray[idx - 1] ? `/${breadcrumbArray[idx - 1].path}/${path}` : `/${path}` }),
          title: this.$route.matched[idx]?.meta?.title || path,
          ...(this.$route.matched[idx]?.meta?.single ? { single: true } : {}),
        });
        return breadcrumbArray;
      }, []);
      if (breadcrumbs.filter((t) => t.single).length) {
        breadcrumbs.shift();
      }
      return breadcrumbs;
    },
  },
});
</script>
<style lang="less" scoped>
.tdesign-breadcrumb {
  margin-bottom: 8px;

  &:deep(.t-link) {
    margin-right: 0 !important;
  }
}
</style>
