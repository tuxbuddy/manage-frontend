<template>
  <side-nav
    v-if="setting.showSidebar"
    :showLogo="setting.showSidebarLogo"
    :layout="setting.layout"
    :isFixed="setting.isSidebarFixed"
    :menu="sideMenu"
    :theme="setting.mode"
    :isCompact="setting.isSidebarCompact"
    :maxLevel="setting.splitMenu ? 2 : 3"
  />
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { getPermissionStore } from '@/store/modules/permission';
import { getSettingStore } from '@/store/modules/setting';
import { getUserStore } from '@/store/modules/user';
import SideNav from './SideNav.vue';
import { SettingType } from '@/interface';
import { sortFormatList } from '@/utils/func';

export default defineComponent({
  name: 'LayoutSidebar',
  components: {
    SideNav,
  },
  computed: {
    menuRouters() {
      return getPermissionStore().routers;
    },
    MenuList() {
      return getUserStore().MenuList;
    },
    setting(): SettingType {
      return getSettingStore();
    },
    sideMenu() {
      const { layout, splitMenu } = this.setting;
      if (!this.MenuList || !this.MenuList.menus) return [];
      const { menus } = this.MenuList;
      const new_menus = sortFormatList(menus, 'menu', 'weight');
      // 二级菜单排序
      new_menus?.forEach((t) => (t.sub_menu = sortFormatList(t.sub_menu, 'menu', 'weight')));
      let new_menuRouters: any[] = [];
      new_menus?.forEach((v) => {
        const index = this.menuRouters.findIndex(
          (t) => t.path === v.menu.route_path || `${t.path}/` === v.menu.route_path,
        );
        if (index > -1) {
          const one = this.menuRouters[index];
          const new_children: any[] = [];
          // 二级菜单排序
          for (let i = 0; i < one.children.length; i++) {
            if (v.sub_menu[i]) {
              const idx = one.children.findIndex((z) => v.sub_menu[i].menu.route_path === `${one.path}/${z.path}`);
              if (idx > -1) {
                new_children.push(one.children[idx]);
              }
            } else {
              const realIndex = new_children.findIndex(
                (q) => q.name === one.children[i].name && q.path === one.children[i].path,
              );
              if (realIndex < 0) {
                new_children.push(one.children[i]);
              }
            }
          }
          one.children = new_children;
          new_menuRouters.push(one);
        }
      });
      if (layout === 'mix' && splitMenu) {
        new_menuRouters.forEach((menu) => {
          if (this.$route.path.indexOf(menu.path) === 0) {
            new_menuRouters = menu.children.map((subMenu) => ({ ...subMenu, path: `${menu.path}/${subMenu.path}` }));
          }
        });
      }
      new_menuRouters = new_menuRouters.filter((v) =>
        new_menus.some((t) => t.menu.route_path === v.path || `${v.path}/` === t.menu.route_path),
      );
      if (new_menuRouters.length) {
        for (let i = 0; i < new_menuRouters.length; i++) {
          const one = new_menuRouters[i];
          const index = new_menus.findIndex((t) => t.menu.route_path === one.path);
          if (index > -1) {
            new_menuRouters[i].children = new_menuRouters[i].children.filter((v) => {
              if (v.children && v.children.length) {
                return (
                  v?.meta?.hidden ||
                  new_menus[index].sub_menu.some((t) => t.menu.route_path === `${one.path}/${v.path}`)
                );
              }
              return (
                v?.meta?.hidden ||
                new_menus[index].sub_menu.some(
                  (t) =>
                    t.menu.route_path === `${one.path}/${v.path}` ||
                    (t.sub_menu.length && t.sub_menu.some((z) => z.menu.route_path === `${one.path}/${v.path}`)),
                )
              );
            });
          }
        }
      }
      // 命令助手特殊处理
      const index = new_menuRouters.findIndex((v) => v.path === '/monitor');
      if (index > -1) {
        const idx = new_menuRouters[index].children.findIndex((v) => v.path === 'commandHelper');
        if (idx > -1) {
          const one = new_menuRouters[index].children[idx].children[0];
          if (one) {
            new_menuRouters[index].children[idx] = {
              ...new_menuRouters[index].children[idx],
              component: one.component,
              children: [],
            };
          }
        }
      }
      return new_menuRouters;
    },
  },
  methods: {
    findIt(menus: any[], path) {
      let result = false;
      menus.some((node) => {
        if (node.menu.route_path === path && node.menu.sub_type === 1) {
          result = true;
          return true;
        }
        if (node.sub_menu && node.sub_menu.length > 0) {
          const childResult = this.findIt(node.sub_menu, path);
          if (childResult) {
            result = childResult;
            return true;
          }
        }
        return false;
      });
      return result;
    },
  },
});
</script>
<style lang="less" scoped></style>
