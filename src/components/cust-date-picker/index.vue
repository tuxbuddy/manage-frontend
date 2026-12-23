<template>
	<t-popup v-model:visible="visible" trigger="click" placement="bottom-left" destroy-on-close>
		<t-input v-model="displayValue" :style="{ width: isCustomize ? '360px' : '160px' }" readonly>
			<template #suffixIcon>
				<calendar-icon />
			</template>
		</t-input>
		<template #content>
			<div class="date-popup">
				<div class="date-popup-btns">
					<t-button id="cust-date-picker-cut" v-for="(item, index) in props.shortcutOptions" :key="index" class="item"
						:theme="item.value === typeValue ? 'primary' : 'default'" variant="outline" @click="handlerShortcut(item)">
						{{ item.value === 0 ? '今天' : `最近${formatNum(item.value)}${formatUnit(item.value)}` }}
					</t-button>
				</div>
				<div class="date-popup-picker">
					<t-date-range-picker v-model="dateRange" :enable-time-picker="props.EnableTimePicker"
						:disable-date="props.disableDate" allow-input @change="handlerDatePicker" />
				</div>
			</div>
		</template>
	</t-popup>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { computed, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { CalendarIcon } from 'tdesign-icons-vue-next';

defineOptions({ name: 'CustomDatePicker' });

const props = defineProps({
  value: {
    type: Array as PropType<any[]>,
    require: true,
  },
  EnableTimePicker: {
    type: Boolean,
    default: false,
  },
  disableDate: {
    type: Object,
    default: () => ({}),
  },
  defaultTypeValue: {
    type: Number,
    default: 0,
  },
  shortcutOptions: {
    type: Array as PropType<any[]>,
    default: () => [
      { value: 0, unit: 'seconds' },
      { value: 3600, unit: 'seconds' },
      { value: 3600 * 6, unit: 'seconds' },
      { value: 3600 * 12, unit: 'seconds' },
      { value: 3600 * 24, unit: 'seconds' },
      { value: 3600 * 24 * 3, unit: 'seconds' },
      { value: 3600 * 24 * 7, unit: 'seconds' },
      { value: 3600 * 24 * 14, unit: 'seconds' },
    ],
  },
});
const typeValue = ref(props.defaultTypeValue);
const visible = ref(false);
const isCustomize = ref(false);
const formatType = props.EnableTimePicker ? ref('YYYY-MM-DD HH:mm:ss') : ref('YYYY-MM-DD');
const dateRange = ref([dayjs().startOf('day'), dayjs()]);

// 获取单位
const formatNum = (seconds) => {
  const unit = [86400, 3600, 60, 1].find((value) => seconds >= value);
  return unit ? Math.floor(seconds / unit) : '0';
};
const formatUnit = (val) => {
  if (val < 60) return '秒';
  if (val < 3600) return '分钟';
  if (val < 3600 * 24) return '小时';
  if (val <= 3600 * 24 * 30) return '天';
  if (val < 3600 * 24 * 30 * 12) return '月';
  return '年';
};

const displayValue = computed(() => {
  if (isCustomize.value) {
    return dateRange.value.map((item) => dayjs(item).format(formatType.value)).join('  ~  ');
  }
  const one: any = props.shortcutOptions.find((item: any) => item.value === typeValue.value);
  return `${one.value === 0 ? '今天' : `最近${formatNum(one.value)}${formatUnit(one.value)}`}`;
});
const emit = defineEmits(['update:value']);
// 核心：通过 computed 拦截数组
const modelValue = computed({
  get: () => props.value,
  set: (newVal) => emit('update:value', newVal),
});

// 快捷方式点击
const handlerShortcut = (item: any) => {
  isCustomize.value = false;
  typeValue.value = item.value;
  const firstItem = item.value === 0 ? dayjs().startOf('day') : dayjs().subtract(item.value, item.unit);
  dateRange.value = [firstItem, dayjs()];
  modelValue.value = [firstItem, dayjs()];
  visible.value = false;
};
// 自定义日期确定
const handlerDatePicker = (val) => {
  typeValue.value = -1;
  isCustomize.value = true;
  dateRange.value = val;
  modelValue.value = dateRange.value;
};

// 获取日期范围
const getResult = () => {
  if (isCustomize.value) {
    return dateRange.value.map((item) => dayjs(item).format(formatType.value));
  }
  const item: any = props.shortcutOptions.find((item: any) => item.value === typeValue.value);
  const firstItem = item.value === 0 ? dayjs().startOf('day') : dayjs().subtract(item.value, item.unit);
  return [dayjs(firstItem).format(formatType.value), dayjs().format(formatType.value)];
};

watch(
  () => visible.value,
  () => {
    if (isCustomize.value) {
      modelValue.value = dateRange.value;
      return;
    }
    const item: any = props.shortcutOptions.find((item: any) => item.value === typeValue.value);
    const firstItem = item.value === 0 ? dayjs().startOf('day') : dayjs().subtract(item.value, item.unit);
    dateRange.value = [firstItem, dayjs()];
    modelValue.value = [firstItem, dayjs()];
  },
);
// 暴露方法和数据
defineExpose({ getResult, handlerShortcut });
</script>

<style lang="less" scoped>
.date-popup {
	padding: 8px;
	width: 400px;

	&-btns {
		display: flex;
		margin-bottom: 16px;
		flex-wrap: wrap;
		gap: 8px;
	}

	&-picker {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 4px;
	}
}
</style>
