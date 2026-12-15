<template>
  <t-popup v-model:visible="visible" trigger="click" placement="bottom-left" :overlay-inner-style="{ padding: '0', width: '1180px' }" destroy-on-close>
    <t-input v-model="displayValue" placeholder="" style="width: 160px" readonly>
      <template #suffixIcon><chevron-down-icon /></template>
    </t-input>
    <template #content>
      <div class="metric-popup">
        <div class="metric-popup-header">
          <div class="btn"><span @click="handlerSelect(1)">全选</span></div>
          <div class="btn"><span @click="handlerSelect(10)">选中10个</span></div>
          <div :class="disClass"><span @click="handlerSelect(0)">取消全选</span></div>
          <t-input class="search-input" v-model="searchValue" size="small" placeholder="支持指标中英文搜索" borderless clearable style="width: 240px">
            <template #prefixIcon>
              <search-icon />
            </template>
          </t-input>
        </div>
        <div class="metric-popup-content">
          <template v-if="filterData.length && checkTypes.length">
            <div v-for="(item, index) in checkTypes" :key="index">
              <div class="metric-popup-content-item" v-if="originData.slice(item.startIndex, item.endIndex).filter(v => v.metric_name.includes(searchValue) || v.metric_cn.includes(searchValue)).length">
                <div class="label">
                  <span :class="{full: formatSelectNum(index) === formatSelectTotal(index)}" @click="selectAllCheckType(item, formatSelectNum(index) === formatSelectTotal(index))">{{item.label}}({{formatSelectNum(index)}}/{{ formatSelectTotal(index) }})</span>
                </div>
                <div class="content">
                  <t-checkbox-group v-model="modelValue">
                    <div v-for="check in originData.slice(item.startIndex, item.endIndex).filter(v => v.metric_name.includes(searchValue) || v.metric_cn.includes(searchValue))" :key="check.metric_name" class="check">
                      <t-checkbox :value="check.metric_name">
                        <t-tooltip>
                          <span>{{ check.metric_cn }}</span>
                          <template #content>
                            <div>英文：{{ check.metric_name }}</div>
                            <div>描述：{{ check.metric_desc }}</div>
                          </template>
                        </t-tooltip>
                      </t-checkbox>
                      <t-icon :name="collectLabels.includes(check.metric_name) ? 'star-filled' : 'star'" class="collect" size="16px" @click="handlerCollect(check.metric_name)" />
                    </div>
                  </t-checkbox-group>
                </div>
              </div>
            </div>
          </template>
          <div v-else class="content">没有可选指标</div>
        </div>
      </div>
    </template>
  </t-popup>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { PropType } from 'vue';
import { ChevronDownIcon, SearchIcon } from 'tdesign-icons-vue-next';

const props = defineProps({
  value: {
    type: Array as PropType<any[]>,
    required: true
  },
  collectLabels: {
    type: Array as PropType<string[]>,
    required: true
  },
  originData: {
    type: Array as PropType<any[]>,
    required: true
  }
});
const emit = defineEmits(['update:value', 'collect']);
// 核心：通过 computed 拦截数组
const modelValue = computed({
  get: () => props.value,
  set: (newVal) => emit('update:value', newVal)
});


const visible = ref(false);
const searchValue = ref('');
const checkTypes = computed(() => {
  const list: any = [];
  props.originData.forEach((item: any, index: number) => {
    const idx = list.findIndex(v => v.label === item.group_cn);
    if (idx > -1) {
      list[idx].endIndex = index + 1;
    } else {
      list.push({label: item.group_cn, startIndex: index, endIndex: index + 1});
    }
  });
  return list;
});
const disClass = computed(() => modelValue.value.length > 0 ? 'btn' : 'dis');
const displayValue = computed(() => modelValue.value?.length ? '已选' + modelValue.value.length + '项' : '');
const filterData = computed(() => props.originData.filter((item: any) => item.metric_name.includes(searchValue.value) || item.metric_cn.includes(searchValue.value)));
const formatSelectTotal = (num: number | string) => {
  const one = checkTypes.value[Number(num)];
  const list = props.originData.slice(one.startIndex, one.endIndex).filter((item: any) => item.metric_name.includes(searchValue.value) || item.metric_cn.includes(searchValue.value));
  return list.length;
};
const formatSelectNum = (num: number | string) => {
  const one = checkTypes.value[Number(num)];
  const list = props.originData.slice(one.startIndex, one.endIndex).filter((item: any) => item.metric_name.includes(searchValue.value) || item.metric_cn.includes(searchValue.value));
  const length = list.filter((item: any) => modelValue.value.findIndex((v: any) => v === item.metric_name) > -1).length;
  return length;
};
const handlerSelect = (type: number) => {
  if (type === 0) {
    modelValue.value = [];
  } else if (type === 1) {
    modelValue.value = filterData.value.map((item: any) => item.metric_name);
  } else {
    const list = filterData.value.map((item: any) => item.metric_name).filter(item => modelValue.value.findIndex(v => v === item) === -1);
    if (list.length >= 10) {
      modelValue.value.push(...list.slice(0, 10));
    } else {
      modelValue.value.push(...list);
    }
  }
};
const handlerCollect = (name: string) => emit('collect', name);
const selectAllCheckType = (item: any, isFull: boolean) => {
  const list = props.originData.filter(v => v.group_name === item.label).map(t => t.metric_name);
  if (isFull) {
    modelValue.value = modelValue.value.filter(t => !list.includes(t));
  } else {
    list.forEach((name: string) => {
      if (modelValue.value.findIndex(v => v === name) === -1) modelValue.value.push(name);
    });
  }
}
</script>

<style lang="less" scoped>
.metric-popup {
  &-header {
    padding: 8px 16px;
    display: flex;
    justify-content: start;
    align-items: center;
    border-bottom: 1px solid #e4e5eb;
    .btn {
      padding:0 8px;
      border-right: 1px solid #e4e5eb;
      span {
        cursor: pointer;
        &:hover {
          color: #0052d9;
        }
      }
    }
    .dis {
      padding:0 8px;
      border-right: 1px solid #e4e5eb;
      color: #e5e5e5 !important;
      span {
        cursor: auto !important;
        &:hover {
          color: #e5e5e5 !important;
        }
      }
    }
    .search-input {
      margin-left: 8px;
      &:deep(.t-input--borderless:not(.t-input--focused):hover) {
        background-color: transparent;
        border-color: #fff;
      }
      &:deep(.t-input:focus) {
        box-shadow: 0 0 0 2px #fff;
      }
      &:deep(.t-input--focused) {
        background-color: transparent;
        border-color: #fff;
        box-shadow: 0 0 0 2px #fff;
      }
    }
  }
  &-content {
    padding: 8px;
    &-item {
      margin: 8px 0 8px 4px;
      display: flex;
      justify-content: start;
      align-items: flex-start;
      .label {
        width: 100px;
        cursor: pointer;
        .full {
          padding: 4px;
          border-radius: 4px;
          background-color: #d4e3fc;
          color: #0052d9;
          &:hover {
            color: #0052d9;
            background-color: #d4e3fc;
          }
        }
        span {
          padding: 4px;
          border-radius: 4px;
          &:hover {
            color: #0052d9;
            background-color: #e5e7eb80;
          }
        }
      }
      .content {
        flex: 1;
        &:deep(.t-checkbox-group) {
          gap: 8px 4px;
        }
        .check {
          width: 260px;
          display: flex;
          justify-content: flex-start;
          align-items: center;
          .collect {
            margin-left: 8px;
            cursor: pointer;
            color: #ed7b2f;
          }
        }
      }
    }
  }
}
</style>