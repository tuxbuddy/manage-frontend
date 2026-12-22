<template>
  <div class="os-name-select">
    <t-select
      :id="id"
      :style="{ width: width }"
      v-model="value"
      value-type="object"
      :onFocus="handlerFocus"
      :onSearch="search"
      :loading="loading"
      :options="options"
      :placeholder="placeholder"
      @change="handleChange"
      :popup-props="{
        'on-scroll-to-bottom': scrollBottomLoadMore && handleScrollToBottom,
        overlayInnerStyle: { width: overWidth },
      }"
      filterable
      clearable
      @clear="$emit('clear')"
    />
  </div>
</template>
<script lang="ts">
import { resolveErrorMessage } from '@/manage/notify';
import debounce from 'lodash/debounce';

export default {
  name: 'remote-select',
  props: {
    width: {
      type: String,
      default: '200px',
    },
    overWidth: {
      type: String,
      default: '300px',
    },
    id: {
      type: String,
      default: 'remoteSelect',
    },
    placeholder: {
      type: String,
      default: '请选择',
    },
    // 向下滚动加载更多
    scrollBottomLoadMore: {
      type: Boolean,
      default: false,
    },
    remoteMethodsProxy: {
      type: Function,
    },
  },
  data() {
    return {
      value: {},
      loading: false,
      options: [],
      pageNum: 1,
      pageSize: 50,
      total: 0,
      search: debounce(this.remoteMethod as (...args: any[]) => any),
    };
  },
  methods: {
    handlerFocus() {
      this.remoteMethod();
    },
    handleChange(value) {
      this.$emit('change', value?.value || null);
    },
    async remoteMethod(search) {
      this.options = [];
      this.pageNum = 1;
      this.loading = true;
      try {
        const params = {
          keyword: search || '',
          page_request: {
            page_number: this.pageNum,
            page_size: 20,
          },
        };
        const { list, page_response } = await this.remoteMethodsProxy({ ...params });
        this.options.push(...list);
        this.total = Number(page_response?.count || 0);
        this.pageSize = Number(page_response?.page_size || 50);
        this.loading = false;
      } catch (error) {
        this.$message.error(resolveErrorMessage(error));
        this.loading = false;
      }
    },
    async handleScrollToBottom() {
      if (this.total > this.pageSize * (this.pageNum + 1)) {
        const inputDom = document.querySelector(`#${this.id} .t-input__inner`);
        this.pageNum += 1;
        try {
          const params = {
            keyword: (inputDom as any)?.value || '',
            page_request: {
              page_number: this.pageNum,
              page_size: 20,
            },
          };
          const { list } = await this.remoteMethodsProxy({ ...params });
          this.options.push(...list);
          this.loading = false;
        } catch (error) {
          this.$message.error(resolveErrorMessage(error));
          this.loading = false;
        }
      }
    },
  },
};
</script>
<style lang="less" scoped>
@import '@/style/variables';
</style>
