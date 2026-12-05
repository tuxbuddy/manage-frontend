<template>
  <t-dialog
    :header="data.type === 'preview' ? '命令预览' : '命令确认'"
    mode="modal"
    destroy-on-close
    width="1000"
    :closeOnOverlayClick="false"
    :footer="false"
    :visible="isShow"
    :onClose="onCreateCancel"
  >
    <h3 v-if="data.type === 'preview'" style="margin-left: 40px; color: green">您可以复制命令至设备上执行</h3>
    <h3 v-else style="margin-left: 40px; color: rgb(226, 77, 66)">
      本命令操作可能存在引发安全风险或性能损耗等不确定性风险，相关风险将由设备负责人承担，请务必谨慎操作。
    </h3>
    <t-form label-width="120px" class="confirm-form form-with-tooltips">
      <t-form-item v-if="data.type !== 'preview'" label="IP数">{{ data.selectedRowKeys?.length ?? 0 }} 个</t-form-item>
      <template v-if="paramsList.length && data?.user === 'global'">
        <t-form-item v-for="param in paramsList" :key="param.name" :label="param.name">{{
          param.type === 'if' ? (param.value ? '是' : '否') : param.value
        }}</t-form-item>
      </template>
      <t-form-item label="最终命令">
        <code-editor ref="cmdEditor" height="100%" :scrollToBottom="false" :value="data.cmd" class="my-editor" />
      </t-form-item>
      <t-form-item class="modal-footer-btns">
        <t-space size="10px">
          <t-button id="command-helper-confirm-copy" v-if="data.type === 'preview'" theme="primary" @click="handlerCopy(data.cmd)">复制命令</t-button>
          <t-button id="command-helper-confirm" v-else theme="primary" @click="handlerConfirm">确认</t-button>
          <t-button id="command-helper-confirm-cancel" theme="default" variant="base" @click="onCreateCancel">取消</t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script>
import CodeEditor from '@/components/code-editor/index.vue';

export default {
  name: 'ConfirmForm',
  components: { CodeEditor },
  props: {
    isShow: {
      type: Boolean,
      default: false,
    },
    data: {
      type: Object,
      default: null,
    },
  },
  emits: ['confirm', 'close'],
  data() {
    return {
      paramsList: [],
    };
  },
  mounted() {
    this.$nextTick(() => {
      this.paramsList = this.data.paramsList;
    });
  },
  methods: {
    onCreateCancel() {
      this.$emit('close');
    },
    handlerConfirm() {
      this.$emit('confirm');
    },
    handlerCopy(text) {
      if (!text) return this.$message.error('复制内容不能为空！');
      this.$copyText(text)
        .then(() => {
          this.$message.success('复制成功');
        })
        .catch(() => {
          this.$message.error('复制失败');
        });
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
  margin-top: 10px;
}

.prism-editor__textarea:focus {
  outline: none;
}
.confirm-form {
  &:deep(.t-form__item) {
    margin-bottom: 8px;
  }
}
</style>
