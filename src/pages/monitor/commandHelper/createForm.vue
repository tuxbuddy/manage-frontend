<template>
  <div class="drawer-content">
    <t-collapse defaultExpandAll>
      <t-collapse-panel header="命令内容">
        <t-form
          labelAlign="left"
          :labelWidth="80"
          colon
          ref="detailForm"
          :data="localFormData"
          class="form-with-tooltips"
          style="margin-bottom: 16px"
          :rules="formRules"
        >
          <t-form-item label="命令名称" name="title">
            <t-input v-model="localFormData.title" placeholder="请输入命令名称" />
          </t-form-item>
          <t-form-item label="命令类型" name="type">{{ localFormData.type }}</t-form-item>
          <t-form-item label="作用范围" name="domain">{{ localFormData.domain }}</t-form-item>
          <t-form-item label="命令描述" name="detail">
            <t-textarea v-model="localFormData.detail" placeholder="请输入命令描述" />
          </t-form-item>
          <t-form-item label="命令语言" name="language">{{ localFormData.language }}</t-form-item>
          <t-form-item label="示例命令" name="demo_code">
            <code-editor
              :value="localFormData.demo_code"
              :scrollToBottom="false"
              class="my-editor"
              :readOnly="false"
              @update:value="updateDemoCode"
            />
          </t-form-item>
          <t-form-item label="创建时间" name="create_time">{{
            formatDate(localFormData.create_time) || formatDate(new Date())
          }}</t-form-item>
          <t-form-item label="超时时间" name="timeout">
            <t-input-adornment append="min">
              <t-input v-model="localFormData.timeout" placeholder="请输入超时时间" :maxlength="2" />
            </t-input-adornment>
          </t-form-item>
        </t-form>
      </t-collapse-panel>
    </t-collapse>
  </div>
</template>

<script lang="jsx">
import { projectsApi } from '@/service/index';
import dayjs from 'dayjs';
import { SearchIcon } from 'tdesign-icons-vue-next';
import CodeEditor from '@/components/code-editor/index.vue';

export default {
  name: 'DrawerContent',
  components: { CodeEditor, SearchIcon },
  props: {
    formType: {
      type: String,
      default: 'create', // 'create' 或 'edit'
    },
    formData: {
      type: Object,
      default: () => ({
        title: '',
        type: '自定义',
        domain: '自定义',
        detail: '',
        language: 'shell',
        demo_code: '',
        create_time: '',
        timeout: '2',
        is_run: false,
      }),
    },
    initIp: {
      type: String,
      default: () => null,
    },
  },
  data() {
    return {
      localFormData: { ...this.formData }, // 创建本地副本
      paramsList: [],
    };
  },
  computed: {
    formRules() {
      return {
        title: [
          { required: true, message: '命令名称不能为空' },
          { validator: (val) => val.length <= 50, message: '命令名称长度不能超过50' },
        ],
        detail: [
          { required: true, message: '命令描述不能为空' },
          { validator: (val) => val.length <= 256, message: '命令描述长度不能超过256' },
        ],
        type: [{ required: true, message: '命令类型不能为空' }],
        domain: [{ required: true, message: '作用范围不能为空' }],
        language: [{ required: true, message: '命令语言不能为空' }],
        demo_code: [{ required: true, message: '示例命令不能为空' }],
        timeout: [
          { required: true, message: '超时时间不能为空' },
          { pattern: /^([1-9]|1[0-5])$/, message: '超时时间必须在1-15分钟之间' },
        ],
      };
    },
  },
  watch: {
    formData: {
      handler(newVal) {
        this.localFormData = { ...newVal };
      },
      deep: true,
      immediate: true,
    },
  },
  mounted() {
    // 如果是新增模式，设置当前时间
    if (this.formType === 'create') {
      this.localFormData.create_time = new Date();
    }
    this.paramsList = this.localFormData?.params || [];
    this.paramsList?.length > 0 &&
      this.paramsList.forEach((item) => {
        if (item.type === 'if') {
          item.value = Boolean(item.default === 'true');
        } else {
          item.value = item.default;
        }
      });
  },
  methods: {
    formatDate(value) {
      return value ? dayjs(value).format('YYYY年MM月DD日') : '';
    },
    rules(param) {
      const { name, need } = param;
      const result = {};
      if (need) {
        result[name] = [
          {
            required: true,
            message: `${name}不能为空`,
            ...(name === '密码'
              ? [
                  { required: true, message: '新密码不能为空' },
                  { min: 8, message: '至少需要8个字符' },
                  { max: 30, message: '密码字符长度超出' },
                  {
                    pattern: /^(?!\/)(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[()~!@#$%^&*+\-=_I:<>?/]).+$/,
                    message: '密码不能以“/”开头，且必须包含小写字母、大写字母、数字和特殊符号。',
                  },
                ]
              : []),
          },
        ];
      }
      return result;
    },
    // 获取表单数据，供父组件调用
    getFormData() {
      return this.localFormData;
    },
    // 表单验证，供父组件调用
    validateForm() {
      return this.$refs.detailForm.validate();
    },
    updateDemoCode(value) {
      this.localFormData.demo_code = value;
      this.$emit('updateDemoCode', value);
    },
  },
};
</script>

<style lang="less" scoped>
.my-editor {
  background: #2d2d2d;
  color: #ccc;
  font-family:
    Fira code,
    Fira Mono,
    Consolas,
    Menlo,
    Courier,
    monospace;
  font-size: 14px;
  line-height: 1.5;
  padding: 5px;
  white-space: pre-wrap;
  /* 保留换行符并自动换行 */
}

.drawer-content {
  &:deep(.t-form__item) {
    margin-bottom: 8px;
  }

  .instance-table {
    &:deep(.t-collapse-panel__content) {
      padding: 0;
    }
  }
}
</style>
