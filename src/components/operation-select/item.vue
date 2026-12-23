<template>
  <t-form class="module-form" label-width="80px" :data="formData">
    <t-form-item
      v-for="item in Object.keys(formData)"
      :key="`item_${item}`"
      :label="`${Number(item) + 1}级业务`"
      :name="item"
    >
      <t-select
        v-model="formData[item].value"
        valueType="object"
        placeholder="请输入业务关键字搜索更多"
        :popupProps="popupProps"
        :loading="focusIndex === item ? loading : false"
        :options="options[item]"
        filterable
        clearable
        @focus="handlerFocus(item)"
        @change="handlerChange(item)"
        @clear="handlerClear(item)"
        @search="($event) => remoteMethod($event, item)"
      >
      </t-select>
      <div class="btn-group">
        <t-button id="operation-select-item-add" v-if="Number(item) === Object.keys(formData).length - 1 && Number(item) < 2"
          variant="dashed"
          size="small"
          @click="addOperation(index, item)">
          <template #icon><add-icon /></template>
        </t-button>
        <t-button id="operation-select-item-remove" v-if="Number(item) !== 0 && Number(item) === Object.keys(formData).length - 1"
          variant="dashed"
          size="small"
          @click="removeOperation(index, Number(item))">
          <template #icon><remove-icon /></template>
        </t-button>
      </div>
    </t-form-item>
  </t-form>
</template>

<script>
import { projectsApi } from '@/service/index';
import { AddIcon, RemoveIcon } from 'tdesign-icons-vue-next';

export default {
  name: 'OperationSelectItem',
  components: { AddIcon, RemoveIcon },
  props: {
    form: {
      type: Array,
      default: () => [],
    },
    index: {
      type: Number,
      default: 0,
    },
  },
  data() {
    return {
      loading: false,
      focusIndex: '0',
      options: [[]],
      popupProps: {
        overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` }),
      },
    };
  },
  computed: {
    formData() {
      return { ...this.form };
    },
  },
  mounted() {
    Object.keys(this.formData).forEach((item) => {
      this.remoteMethod('', item);
    });
  },
  methods: {
    async remoteMethod(search, item) {
      this.loading = true;
      const beforeIndex = item === '0' ? 0 : Number(item) - 1;
      const parent_id = item === '0' ? 0 : this.formData[beforeIndex.toString()].value.value;
      const level = Number(item) + 1;
      try {
        const params = {
          project_id: this.$route.query.project_id,
          parent_id,
          level,
          keyword: search,
          page_request: {
            page_number: 1,
            page_size: 200,
          },
        };
        const { hierarchies = [] } = await projectsApi.fetchListBusinessHierarchy({ ...params });
        this.options[item] = hierarchies.map((v) => ({
          value: v.business_id,
          label: v.business_name,
          ...v,
        }));
        this.loading = false;
      } catch (error) {
        this.loading = false;
        this.options = [[]];
        console.log(error);
      }
    },
    handlerFocus(item) {
      this.focusIndex = item;
      this.remoteMethod('', item);
    },
    handlerClear(item) {
      const idx = Number(item);
      this.$emit('clearItem', this.index, idx);
    },
    handlerChange(item) {
      const idx = Number(item);
      this.$emit('changeItem', this.index, idx);
    },
    addOperation(index, item) {
      if (item >= 2) {
        // 需要限制只能到3级业务
        this.$message.error('当前只能支持3级业务！');
      } else if (this.formData[item].value.value && this.formData[item].value.value.length) {
        this.$emit('addOperation', index);
      } else {
        this.$message.error('请先选择具体业务再进行添加！');
      }
    },
    removeOperation(index, item) {
      this.$emit('removeOperation', index, item);
    },
    deleteModule(index) {
      this.$emit('deleteModule', index);
    },
  },
};
</script>

<style lang="less" scoped>
.module-form {
  padding-left: 16px;
  &:deep(.t-form__item) {
    margin-right: 0 !important;
    margin-bottom: 10px;
  }
}
.btn-group {
  width: 110px;
  height: 24px;
  padding-left: 10px;
  display: flex;
  justify-content: space-between;
  align-content: center;
}
:deep(.t-select-input) {
  width: 250px;
}
.select-panel-footer {
  text-align: center;
  padding: 4px;
  color: var(--td-text-color-secondary);
}
</style>
