<template>
  <div>
    <template v-for="item in list">
      <template v-if="!item.children || !item.children.length || item.meta?.single">
        <t-menu-item
          v-if="shouldOpenBlank(item)"
          :key="`blank${item.path}`"
          :href="buildFullUrl(item)"
          :name="item.path"
          target="_blank"
          rel="noopener noreferrer"
        >
          <template #icon>
            <t-icon v-if="getIconName(item)" :name="getIconName(item)" />
          </template>
          {{ item.title }}
        </t-menu-item>
        <t-menu-item
          v-else-if="getHref(item)"
          :key="`href${item.path}`"
          :href="getHref(item)?.[0]"
          :name="item.path"
          :value="item.meta?.single ? item.redirect : item.path"
          @click="disClick(item, $event)"
        >
          <template #icon>
            <t-icon v-if="getIconName(item)" :name="getIconName(item)" />
          </template>
          {{ item.title }}
        </t-menu-item>
        <t-menu-item
          v-else
          :key="`${item.path}`"
          :to="undefined"
          :name="item.path"
          :value="item.meta?.single ? item.redirect : item.path"
          @click="debouncedNavigate(item, $event)"
        >
          <template #icon>
            <t-icon v-if="getIconName(item)" :name="getIconName(item)" />
          </template>
          {{ item.title }}
        </t-menu-item>
      </template>
      <t-submenu v-else :name="item.path" :value="item.path" :title="item.title" :key="item.path">
        <template #icon>
          <t-icon v-if="getIconName(item)" :name="getIconName(item)" />
        </template>
        <menu-content v-if="item.children" :nav-data="item.children" />
      </t-submenu>
    </template>
  </div>
</template>

<script lang="ts">
import { h, defineComponent } from 'vue';
import type { PropType } from 'vue';
import { prefix } from '@/config/global';
import { MenuRoute } from '@/interface';

const getMenuList = (list: MenuRoute[], basePath?: string): MenuRoute[] => {
  if (!list) {
    return [];
  }
  return list
    .map((item) => {
      const path = basePath && !item.path.includes(basePath) ? `${basePath}/${item.path}` : item.path;
      return {
        path,
        title: item.meta?.title,
        icon: item.meta?.icon || '',
        children: getMenuList(item.children, path),
        meta: item.meta,
        redirect: item.redirect,
      };
    })
    .filter((item) => item.meta && item.meta.hidden !== true);
};

export const RenderFnIcon = defineComponent({
  props: {
    item: {
      type: Object as PropType<MenuRoute>,
      required: true,
    },
  },
  // Vue3 渲染函数需显式声明 h 参数[5,7](@ref)
  render() {
    const { icon } = this.item;
    return typeof icon === 'function' || icon?.render ? h(icon, { class: 't-icon' }) : null;
  },
});

export default defineComponent({
  name: 'MenuContent',
  props: {
    navData: Array,
  },
  data() {
    return {
      prefix,
      navTimer: null as any,
      navDelay: 200,
    };
  },
  computed: {
    list(): Array<MenuRoute> {
      return getMenuList(this.navData);
    },
  },
  methods: {
    getIconName(item: MenuRoute) {
      const icon: any = (item as any)?.icon;
      if (!icon) return '';
      if (typeof icon === 'string') return icon;
      if (typeof icon === 'object' && typeof icon.name === 'string' && icon.name) {
        return this.camelToHyphenPro(icon.name);
      }
      return '';
    },
    // 新增判断方法
    shouldOpenBlank(item: MenuRoute) {
      return item.meta?.frameBlank && item.meta?.frameSrc;
    },

    // 新增URL构建方法
    buildFullUrl(item: MenuRoute) {
      const base = window.location.origin;
      // 优先使用frameSrc，没有则使用path
      const path = item.meta?.frameSrc || item.path;
      // 处理相对路径
      return path.startsWith('/') ? `${base}${path}` : path;
    },
    getHref(item: MenuRoute) {
      const { frameSrc, frameBlank } = item.meta;
      if (frameSrc && frameBlank) {
        return frameSrc.match(/(http|https):\/\/([\w.]+\/?)\S*/);
      }
      return item.path.match(/(http|https):\/\/([\w.]+\/?)\S*/);
    },
    getTo(item: MenuRoute) {
      const currentPath = this.$route?.path;
      const redirect = item?.meta?.single ? item?.redirect : null;
      // 点击当前菜单时，不传 to，避免触发 router.push，从源头避免 beforeEach
      if (currentPath === item?.path || (redirect && currentPath === redirect)) {
        return undefined;
      }
      return item?.path;
    },
    getTargetPath(item: MenuRoute) {
      return (item?.meta?.single ? item?.redirect : item?.path) as any;
    },
    debouncedNavigate(item: MenuRoute, e: any) {
      // 统一由这里触发路由跳转，避免组件内部 :to 导致的重复导航
      e?.e?.preventDefault?.();
      e?.e?.stopPropagation?.();

      const target = this.getTargetPath(item);
      const currentPath = this.$route?.path;
      if (!target || target === currentPath) return false;

      if (this.navTimer) {
        clearTimeout(this.navTimer);
        this.navTimer = null;
      }
      this.navTimer = setTimeout(() => {
        // 页内跳转保留当前项目作用域：菜单目标本身不带 query，直接 push 会让页面
        // 回落到记忆值/列表第一个项目，表现为「点一下菜单就跑到别的部门」。
        const projectId = this.$route?.query?.project_id;
        const to =
          projectId && String(target).startsWith('/manage')
            ? { path: target, query: { project_id: projectId } }
            : target;
        // 跳转失败（例如重复导航）直接忽略
        this.$router?.push(to)?.catch?.(() => {});
      }, this.navDelay);
      return false;
    },
    disClick(item: MenuRoute, e: any) {
      const currentPath = this.$route?.path;
      const redirect = item?.meta?.single ? item?.redirect : null;
      const isSame = currentPath === item?.path || (redirect && currentPath === redirect);
      if (isSame) {
        e?.e?.preventDefault?.();
        e?.e?.stopPropagation?.();
        return false;
      }
      return true;
    },
    camelToHyphenPro(str) {
      if (!str) {
        return '';
      }
      const res = str
        .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2') // 处理连续大写字母
        .replace(/([a-z])([A-Z])/g, '$1-$2')
        .toLowerCase();
      if (res.indexOf('-icon') > -1) {
        return res.slice(0, -5);
      }
      return res;
    },
  },
});
</script>
