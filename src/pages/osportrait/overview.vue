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
                <t-breadcrumbItem :to="`/ipDetail?ip=${$route.query?.ip || ''}&tab=4`">{{ $route.query?.ip || '' }}</t-breadcrumbItem>
                <t-breadcrumbItem><b>更多内核详细指标</b></t-breadcrumbItem>
              </t-breadcrumb>
              <page />
            </t-content>
          </t-layout>
        </t-content>
      </t-layout>
    </t-layout>
  </div>
</template>

<script setup lang="ts">
import LayoutHeader from '@/layouts/components/LayoutHeader.vue';
import Page from './components/os-page.vue';
import { prefix } from '@/config/global';
import '@/style/layout.less';

defineOptions({ name: 'OsPortraitOverview' });

</script>

<style lang="less" scoped>
@import '@/style/variables';
.t-button+.t-button {
  margin-left: var(--td-comp-margin-s);
}
:deep(.t-link) {
  margin-right: 0 !important;
}
</style>