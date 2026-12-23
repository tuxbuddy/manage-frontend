<template>
  <div class="operation-select">
    <div class="content" v-if="formData.length">
      <div v-for="(form, index) in formData" :key="index" class="module">
        <header class="module-header">
          <p class="title">业务{{ index + 1 }}</p>
          <div class="module-header-btn">
            <t-button id="operation-select-delete" v-if="index !== 0"
              size="small"
              theme="danger"
              style="margin-left: 10px"
              @click="deleteModule(index)">
              <template #icon><delete-icon /></template>
            </t-button>
          </div>
        </header>
        <operation-item
          :form="form"
          :index="index"
          :ref="`operation_${index}`"
          @changeItem="changeItem"
          @clearItem="clearItem"
          @addOperation="addOperation"
          @removeOperation="removeOperation"
          @deleteModule="deleteModule"
        />
      </div>
    </div>
    <t-button id="operation-select-create" size="small" @click="addModule" style="margin-left: 10px">
      <template #icon><add-icon /></template>新增
    </t-button>
  </div>
</template>

<script>
import OperationItem from './item.vue';
import { AddIcon, DeleteIcon } from 'tdesign-icons-vue-next';

export default {
  name: 'OperationSelect',
  components: { AddIcon, DeleteIcon, OperationItem },
  props: {
    optionData: {
      type: Array,
      default: null,
    },
  },
  data() {
    return {
      formData: [
        [
          {
            value: {},
          },
        ],
      ],
    };
  },
  watch: {
    formData: {
      handler(val) {
        if (val[0][0].value?.value && val[0][0].value?.value.length) {
          this.$emit('clearValidate');
          this.$emit('change', this.formateData(val));
        }
      },
      deep: true,
    },
  },
  mounted() {
    if (this.optionData && this.optionData.length > 0) {
      const optionArr = this.optionData;
      const formArr = [];
      optionArr.forEach((items) => {
        const arr = [
          items.businessLevel1Id && {
            value: {
              label: items.businessLevel1Name,
              value: items.businessLevel1Id.toString(),
            },
          },
          items.businessLevel2Id && {
            value: {
              label: items.businessLevel2Name,
              value: items.businessLevel2Id.toString(),
            },
          },
          items.businessLevel3Id && {
            value: {
              label: items.businessLevel3Name,
              value: items.businessLevel3Id.toString(),
            },
          },
        ];
        formArr.push(arr.filter((d) => d));
      });
      this.formData = formArr;
    }
  },
  methods: {
    addModule() {
      this.formData.push([{ value: {} }]);
    },
    addOperation(index) {
      this.formData[index].push({
        value: {},
      });
    },
    removeOperation(index, idx) {
      this.formData[index].splice(idx, 1);
    },
    deleteModule(index) {
      this.formData.splice(index, 1);
    },
    clearItem(index, idx) {
      this.formData[index].splice(idx + 1, this.formData[index].length - 1);
    },
    changeItem(index, idx) {
      this.formData[index].splice(idx + 2, this.formData[index].length - 1);
      this.formData[index].forEach((t, i) => {
        if (i > idx) {
          t.value = {};
        }
      });
    },
    formateData() {
      if (this.formData[0][0].value?.value && this.formData[0][0].value?.value.length) {
        const modules = [];
        this.formData.forEach((v) => {
          const item = {};
          v.forEach((t, index) => {
            if (t && t.value && t.value?.value) {
              item[`businessLevel${index + 1}Id`] = Number(t.value.value);
              item[`businessLevel${index + 1}Name`] = t.value.label;
            }
          });
          modules.push(item);
        });
        return modules;
      }
      return '';
    },
  },
};
</script>

<style lang="less" scoped>
.operation-select {
  width: 100%;
  display: flex;
  .content {
    flex: 1;
    max-height: 400px;
    overflow-y: auto;
    .module {
      position: relative;
      width: 100%;
      padding: 8px;
      border: 1px dashed var(--td-border-level-2-color);
      border-radius: var(--td-radius-default);
      margin-bottom: 8px;
      &-header {
        width: 100%;
        display: flex;
        margin-bottom: 10px;
        justify-content: space-between;
        align-content: center;
        .title {
          padding: 0 10px;
          position: relative;
          &::before {
            position: absolute;
            top: 8px;
            left: 0;
            content: '';
            display: block;
            height: 6px;
            width: 6px;
            border-radius: 3px;
            background: #0052d9;
          }
        }
      }
    }
  }
}
</style>
