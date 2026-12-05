<template>
  <div :class="sideNavCls">
    <div class="left-menu-container" style="height: calc(100% - 60px)">
      <t-menu
        width="232px"
        :class="menuCls"
        :theme="theme"
        :value="active"
        :collapsed="collapsed"
        :expanded="defaultExpanded"
        @expand="handleExpand"
      >
        <template #logo>
          <span v-if="showLogo" :class="`${prefix}-side-nav-logo-wrapper`">
            <img :src="getLogo" :class="`${prefix}-side-nav-logo-${collapsed ? 't' : 'tdesign'}-logo`" style="height:32px;width:auto;" alt="旧系统" />
          </span>
        </template>
        <menu-content :navData="menu" />
        <template #operations>
          <t-button id="side-nav-button" class="t-demo-collapse-btn" variant="text" shape="square" @click.native="changeCollapsed">
            <icon name="view-list" />
          </t-button>
        </template>
      </t-menu>
    </div>
    <div :class="`${prefix}-side-nav-placeholder${collapsed ? '-hidden' : ''}`"></div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { prefix } from '@/config/global';
import { ClassName } from '@/interface';
import Logo from '@/assets/images/logo.png';
import { Icon } from 'tdesign-icons-vue-next';
import { getSettingStore } from '@/store/modules/setting';
import MenuContent from './MenuContent.vue';
import pgk from '../../../package.json';

const MIN_POINT = 992 - 1;

export default defineComponent({
  name: 'sideNav',
  components: {
    MenuContent,
    Icon,
  },
  props: {
    menu: Array,
    showLogo: {
      type: Boolean,
      default: true,
    },
    isFixed: {
      type: Boolean,
      default: true,
    },
    layout: String,
    headerHeight: {
      type: String,
      default: '56px',
    },
    theme: {
      type: String,
      default: 'light',
    },
    isCompact: {
      type: Boolean,
      default: false,
    },
    maxLevel: {
      type: Number,
      default: 3,
    },
  },
  data() {
    return {
      prefix,
      pgk,
      isCollapsed: false,
      defaultExpanded: [],
    };
  },
  computed: {
    setting(): SettingType {
      return getSettingStore();
    },
    iconName(): string {
      return this.isCollapsed ? 'menu-fold' : 'menu-unfold';
    },
    collapsed(): boolean {
      return this.setting.isSidebarCompact;
    },
    sideNavCls(): Array<ClassName> {
      return [
        `${this.prefix}-sidebar-layout`,
        {
          [`${this.prefix}-sidebar-compact`]: this.isCompact,
        },
      ];
    },
    menuCls(): Array<ClassName> {
      return [
        `${this.prefix}-side-nav`,
        {
          [`${this.prefix}-side-nav-no-logo`]: !this.showLogo,
          [`${this.prefix}-side-nav-no-fixed`]: !this.isFixed,
          [`${this.prefix}-side-nav-mix-fixed`]: this.layout === 'mix' && this.isFixed,
        },
      ];
    },
    layoutCls(): Array<ClassName> {
      return [`${this.prefix}-side-nav-${this.layout}`, `${this.prefix}-sidebar-layout`];
    },
    active(): string {
      if (!this.$route.path) {
        return '';
      }
      return this.$route.path
        .split('/')
        .filter((_item: string, index: number) => index <= this.maxLevel && index > 0)
        .map((item: string) => item && `/${item}`)
        .join('');
    },
    getLogo() {
      if (this.collapsed) {
        return Logo;
      }
      return Logo;
    },
  },
  watch: {
    active: {
      handler(val) {
        const path =
          val.indexOf('/instance/cluster/') > -1 || val.endsWith('/log')
            ? val.substring(0, val.lastIndexOf('/'))
            : val;
        const parentPath = path.substring(0, path.lastIndexOf('/'));
        if (parentPath.lastIndexOf('/')) {
          const threeLevel = parentPath.substring(0, parentPath.lastIndexOf('/'));
          this.defaultExpanded = threeLevel === '' ? [] : [threeLevel, parentPath];
        } else {
          this.defaultExpanded = parentPath === '' ? [] : [parentPath];
        }
      },
      immediate: true,
    },
  },
  mounted() {
    this.autoCollapsed();
    window.addEventListener('resize', this.autoCollapsed);
  },
  beforeUnmount() {
    window.removeEventListener('resize', this.autoCollapsed);
  },
  methods: {
    changeCollapsed(): void {
      this.isCollapsed = !this.isCollapsed;
      this.setting.toggleSidebarCompact();
    },
    autoCollapsed(): void {
      const isCompact = window.innerWidth <= MIN_POINT;
      this.isCollapsed = isCompact;
      this.setting.showSidebarCompact(isCompact);
    },
    handleNav(url: string) {
      this.$router.push(url);
    },
    handleExpand(value) {
      this.defaultExpanded = value;
    },
  },
});
</script>
