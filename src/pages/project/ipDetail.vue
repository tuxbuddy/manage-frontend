<template>
  <div>
    <t-layout key="mix">
      <t-header><layout-header /></t-header>
      <t-layout>
        <t-content>
          <t-layout :class="[`${prefix}-layout`]">
            <t-content :class="`${prefix}-content-layout`">
              <t-breadcrumb :maxItemWidth="'150'">
                <t-breadcrumbItem to="/home">首页</t-breadcrumbItem>
                <t-breadcrumbItem
                  ><b>{{ $route.query?.ip || '' }}</b></t-breadcrumbItem
                >
              </t-breadcrumb>
              <detail />
            </t-content>
          </t-layout>
        </t-content>
      </t-layout>
    </t-layout>
  </div>
</template>

<script>
import LayoutHeader from '@/layouts/components/LayoutHeader.vue';
import Detail from '@/pages/instance/instance/components/detail.vue';
import { prefix } from '@/config/global';
import '@/style/layout.less';

export default {
  name: 'IpDetail',
  components: {
    LayoutHeader,
    Detail,
  },
  data() {
    return {
      prefix,
    };
  },
};
</script>

<style lang="less" scoped>
@import '@/style/variables';
.t-button + .t-button {
  margin-left: var(--td-comp-margin-s);
}
:deep(.t-link) {
  margin-right: 0 !important;
}
</style>
