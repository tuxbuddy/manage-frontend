<template>
  <t-dialog
    header="选择维度"
    mode="modal"
    destroy-on-close
    width="600"
    :closeOnOverlayClick="false"
    :footer="false"
    v-model:visible="visible"
    @close="emit('close')"
  >
    <t-form ref="form" labelAlign="right" :data="formData" :rules="RULES" :label-width="160" colon @submit="handlerConfirm">
      <t-form-item name="tag" label="维度">
        <t-select
          multiple
          v-model="formData.tag"
          :options="options"
          :min-collapsed-num="2"
          :max="6"
          filterable
          :popup-props="{ attach: 'body', zIndex: 9999, overlayInnerStyle: { maxHeight: '320px' } }"
          placeholder="请选择维度，可按名称搜索过滤"
        />
      </t-form-item>
      <t-form-item name="sync" label="是否同步其他指标">
        <t-switch v-model="formData.sync" size="large">
          <template #label="slotProps">{{ slotProps.value ? '是' : '否' }}</template>
        </t-switch>
      </t-form-item>
      <t-form-item class="modal-footer-btns">
        <t-space size="12px">
          <t-button theme="primary" type="submit">确认</t-button>
          <t-button theme="default" variant="base" @click="emit('close')">取消</t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup>
import { computed, ref, reactive, onMounted, nextTick } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { portraitApi } from "@/service/index";

const RULES = {tag: [{ required: true, message: '维度不能为空'}]};
const props = defineProps({
  isShow: {
    type: Boolean,
    default: false
  },
  data: {
    type: Object,
    required: true
  },
  metricData: {
    type: Array,
    required: true
  },
  ip: {
    type: String,
    default: ''
  },
  pluginName: {
    type: String,
    default: 'os_monitor'
  }
});
const emit = defineEmits(['update:value', 'close', 'confirm']);
const visible = computed({
  get: () => props.isShow,
  set: (newVal) => emit('update:value', newVal)
});
const selectOne = computed(() => props.metricData.find((item) => item.metric_name === props.data.name));
const form = ref(null);
const options = ref([]);
const formData = reactive({
  tag: [],
  sync: true,
});
const fetchOptions = async () => {
  try {
    const { name, data } = props.data;
    const ip = data[0]?.ip || props.ip || '';
    const params = {
      ip,
      metric_name: name,
      plugin_name: props.pluginName,
      tags_name: selectOne.value.tags,
    };
    const { tags_value } = await portraitApi.fetchListMetricTagValue(params);
    const tag_name = selectOne.value.tags?.[0];
    // 后端可能返回空数组（例如该指标暂无任何上报维度），此时直接给出空选项 + 友好提示，
    // 而不是抛 TypeError 让整个弹窗白屏。
    const first = Array.isArray(tags_value) ? tags_value[0] : null;
    const values = Array.isArray(first?.values) ? first.values : [];
    if (!values.length) {
      options.value = [];
      MessagePlugin.warning('当前指标暂无可选维度');
      return;
    }
    if (props.pluginName === 'performance_platform') {
      options.value = values.map(item => ({ label: item, value: item }));
      formData.tag = [...new Set(
        props.data.data
          .filter(item => tag_name && tag_name in item.tags)
          .map(item => item.tags[tag_name])
      )];
      return;
    }
    options.value = values.map((item) => {
      let label = item;
      if (first.tag_name === 'cpu_id') label = `CPU${item}`;
      if (first.tag_name === 'period') label = `${item}分钟`;
      return { label, value: item };
    });
    if (tag_name === 'period') {
      options.value.sort((a, b) => Number(a.value) - Number(b.value));
    } else {
      options.value.sort((a, b) => {
        const isANum = /^\d+$/.test(a.value);
        const isBNum = /^\d+$/.test(b.value);
        if (!isANum && !isBNum) return a.value.localeCompare(b.value);
        if (isANum && isBNum) return parseInt(a.value, 10) - parseInt(b.value, 10);
        return isANum ? 1 : -1;
      });
    }
    formData.tag = [...new Set(
      props.data.data
        .filter(item => tag_name && tag_name in item.tags)
        .map(item => item.tags[tag_name])
    )];
  } catch (error) {
    options.value = [];
    MessagePlugin.error(error?.msg || error?.message || '获取维度失败');
  }
};
const handlerConfirm = ({ validateResult, firstError }) => {
  if (validateResult === true) {
    emit('confirm', formData);
  } else {
    MessagePlugin.warning(firstError);
  }

};
onMounted(() => nextTick(() => fetchOptions()));
</script>