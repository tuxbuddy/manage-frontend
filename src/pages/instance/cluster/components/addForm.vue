<template>
  <t-dialog
    :header="`创建${GLOBAL_TERMS.CLUSTER}`"
    mode="modal"
    destroy-on-close
    width="700"
    :closeOnOverlayClick="false"
    :footer="false"
    :visible="isShow"
    @close="emit('close')"
  >
    <t-form
      ref="editForm"
      label-width="120px"
      class="form-with-tooltips"
      :data="formData"
      :rules="rules"
      @submit="onSubmit"
    >
      <t-form-item :label="`${GLOBAL_TERMS.CLUSTER}名称`" name="name">
        <t-input v-model="formData.name" :placeholder="`请输入${GLOBAL_TERMS.CLUSTER}名称`" />
      </t-form-item>
      <t-form-item class="modal-footer-btns">
        <t-space size="10px">
          <t-button id="cluster-add-confirm" theme="primary" type="submit">确认</t-button>
          <t-button id="cluster-add-cancel" theme="default" variant="base" @click="emit('close')">取消</t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue';
import { useRoute } from 'vue-router';
import { GLOBAL_TERMS } from '@/config/global';

const emit = defineEmits(['close', 'confirm']);
const props = defineProps({
  isShow: {
    type: Boolean,
    default: false,
  },
});
const route = useRoute();
const project_id = ref(route.query.project_id || '');
const formData = ref({ name: '' });
const rules = ref({ name: [{ required: true, message: `${GLOBAL_TERMS.CLUSTER}名称不能为空` }] });
const onReset = () => (formData.value = { name: '' });
const onSubmit = ({ validateResult }) => {
  if (validateResult === true) {
    const { name } = formData.value;
    emit('confirm', { project_id: project_id.value, name: name || '' });
  }
};

watch(
  () => props.isShow,
  (val) => {
    if (val) onReset();
  },
  { immediate: true },
);
</script>
