
<!-- 人员选择器 -->
<template>
  <t-select
    clearable
    filterable
    v-model="selectVal"
    :loading="loading"
    :options="options"
    :placeholder="props.placeholder"
    @search="remoteMethod"
    @change="handleChange"
    @clear="emit('clear')">
  </t-select>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue';
import debounce from 'lodash/debounce';
import { projectsApi } from "@/service/index";
import { MessagePlugin } from 'tdesign-vue-next';

defineOptions({ name: 'OperatorSelector' });

const props = defineProps({
  value: {
    type: String,
    default: ''
  },
  placeholder: {
    type: String,
    default: '请选择'
  },
});

const emit = defineEmits(['change', 'update:value', 'clear']);
const loading = ref(false);
const options = ref([]);
const selectVal = computed({
  get: () => props.value,
  set: (val) => emit('update:value', val)
});

const handleChange = (val) => emit('change', val);
const remoteMethod = debounce(async (query) => {
  try {
    loading.value = true;
    const {staffs = []} = await projectsApi.QueryStaff({ keyword: query });
    const list = staffs.map((v) => ({
      value: v.staff_name,
      label: v.full_name,
    }));
    options.value = list;
    loading.value = false;
  } catch (error) {
    options.value = [];
    MessagePlugin.error(error.msg);
    loading.value = false;
  }
});
onMounted(() => remoteMethod(''));
</script>