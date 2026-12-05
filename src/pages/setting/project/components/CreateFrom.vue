<template>
  <t-dialog
    :header="headerText"
    mode="modal"
    destroy-on-close
    width="600"
    :closeOnOverlayClick="false"
    :footer="false"
    :visible="isShow"
    :onClose="onCreateCancel"
  >
    <t-form
      ref="editForm"
      label-width="120px"
      class="form-with-tooltips"
      :data="formData"
      :rules="rules"
      @submit="onSubmit"
    >
      <t-form-item name="name">
        <template v-slot:label>
          {{ `${GLOBAL_TERMS.PROJECT}名称` }}
        </template>
        <t-input v-model="formData.name" :placeholder="`请输入${GLOBAL_TERMS.PROJECT}名称`" />
      </t-form-item>
      <t-form-item name="en_name">
        <template v-slot:label>
          {{ `${GLOBAL_TERMS.PROJECT}英文名称` }}
        </template>
        <t-input v-model="formData.en_name" :placeholder="`请输入${GLOBAL_TERMS.PROJECT}英文名称`" />
      </t-form-item>
      <t-form-item name="organization">
        <template v-slot:label> 归属组织 </template>
        <t-input v-model="formData.organization" :placeholder="`请输入归属${GLOBAL_TERMS.PROJECT}组织`" />
      </t-form-item>

      <t-form-item class="modal-footer-btns">
        <t-space size="10px">
          <t-button id="workbench-create-confirm" theme="primary" type="submit">确认</t-button>
          <t-button id="workbench-create-cancel" theme="default" variant="base" @click="onCreateCancel">取消</t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { GLOBAL_TERMS } from '@/config/global';

const props = defineProps({
  isShow: {
    type: Boolean,
    default: false,
  },
  isEdit: {
    type: Boolean,
    default: false,
  },
  editForm: {
    type: Object,
    default: () => null,
  },
});
const emit = defineEmits(['confirm', 'close']);

type ProjectFormData = {
  id?: number | string;
  name: string;
  en_name: string;
  organization: string;
  // 兼容编辑态从接口回填的额外字段
  [key: string]: any;
};

const formData = ref<ProjectFormData>({
  name: '',
  en_name: '',
  organization: '',
});

// 字符限制：
// - 名称/归属组织：中文、数字、英文字母、半角句号(.)、减号(-)、下划线(_)
// - 英文名称：数字、英文字母、半角句号(.)、减号(-)、下划线(_)
const NAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9._-]+$/;
const EN_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;

const rules = ref({
  name: [
    { required: true, message: `${GLOBAL_TERMS.PROJECT}名称不能为空`, type: 'error' },
    {
      pattern: NAME_PATTERN,
      message: `${GLOBAL_TERMS.PROJECT}名称只支持中文、数字、英文字母、半角句号(.)、减号(-)、下划线(_)`,
      type: 'error',
    },
  ],
  en_name: [
    { required: true, message: `${GLOBAL_TERMS.PROJECT}英文名称不能为空`, type: 'error' },
    {
      pattern: EN_NAME_PATTERN,
      message: `${GLOBAL_TERMS.PROJECT}英文名称只支持数字、英文字母、半角句号(.)、减号(-)、下划线(_)`,
      type: 'error',
    },
  ],
  organization: [
    { required: true, message: '归属组织不能为空', type: 'error' },
    {
      pattern: NAME_PATTERN,
      message: '归属组织只支持中文、数字、英文字母、半角句号(.)、减号(-)、下划线(_)',
      type: 'error',
    },
  ],
});
const headerText = computed(() => (props.isEdit ? `修改${GLOBAL_TERMS.PROJECT}` : `创建${GLOBAL_TERMS.PROJECT}`));
watch(
  () => props.isShow,
  (val) => {
    if (val && props.isEdit && props.editForm) {
      formData.value = { ...formData.value, ...(props.editForm as Record<string, any>) };
    }
  },
);

const onReset = () => {
  formData.value = {
    name: '',
    en_name: '',
    organization: '',
  };
};
const onCreateCancel = () => emit('close');
const onSubmit = ({ validateResult }) => {
  if (validateResult === true) {
    const formDataObj = props.isEdit
      ? {
          project_id: formData.value.id,
          name: formData.value.name,
          en_name: formData.value.en_name,
          organization: formData.value.organization,
        }
      : {
          name: formData.value.name,
          en_name: formData.value.en_name,
          organization: formData.value.organization,
        };
    emit('confirm', { isEdit: props.isEdit, formData: formDataObj });
  }
};
defineExpose({ onReset });
</script>