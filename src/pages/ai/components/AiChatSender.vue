<template>
  <div class="t-chat-sender">
    <div class="t-chat-sender__textarea">
      <t-textarea
        v-model="inputValue"
        :placeholder="textareaProps?.placeholder || '请输入消息...'"
        :autosize="{ minRows: 2, maxRows: 5 }"
        :disabled="disabled"
        @focus="emit('focus')"
        @keydown="handleKeydown"
      />
    </div>
    <div class="t-chat-sender__footer">
      <div class="t-chat-sender__footer-prefix">
        <slot name="footer-prefix" />
      </div>
      <t-button
        shape="circle"
        :theme="loading ? 'default' : 'primary'"
        :disabled="!loading && !canSend"
        :aria-label="loading ? '停止生成' : '发送消息'"
        @click="handleAction"
      >
        <span v-if="loading" class="ai-stop-icon" aria-hidden="true" />
        <send-filled-icon v-else />
      </t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { SendFilledIcon } from 'tdesign-icons-vue-next';

defineOptions({ name: 'TChatSender' });

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    loading?: boolean;
    stopDisabled?: boolean;
    sendDisabled?: boolean;
    disabled?: boolean;
    textareaProps?: { placeholder?: string };
  }>(),
  {
    modelValue: '',
    loading: false,
    stopDisabled: false,
    sendDisabled: false,
    disabled: false,
    /** textareaProps：组合聊天输入框的尺寸和交互属性。 */
    textareaProps: () => ({}),
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  send: [value: string];
  stop: [value: string];
  focus: [];
}>();

const canSend = computed(() => !props.disabled && !props.sendDisabled && !!props.modelValue.trim());

const inputValue = computed({
  /** get：读取由父组件传入的当前值。 */
  get: () => props.modelValue,
  /** set：将用户修改同步回父组件。 */
  set: (value: string) => emit('update:modelValue', value),
});

/** handleKeydown：处理聊天输入框的键盘行为。 */
function handleKeydown(_value: string, context: { e?: KeyboardEvent }) {
  const event = context?.e;
  if (!event || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!props.loading && canSend.value) emit('send', props.modelValue);
}

/** handleAction：处理发送或停止分析操作。 */
function handleAction() {
  if (props.loading) {
    if (!props.stopDisabled) emit('stop', props.modelValue);
    return;
  }
  if (canSend.value) emit('send', props.modelValue);
}
</script>

<style scoped>
.t-chat-sender {
  width: 100%;
  box-sizing: border-box;
}

.t-chat-sender__textarea {
  border: 1px solid var(--td-border-level-1-color);
  border-radius: 6px 6px 0 0;
  overflow: hidden;
  background: var(--td-bg-color-container);
}

.t-chat-sender__textarea :deep(.t-textarea__inner) {
  border: 0;
  box-shadow: none;
  resize: none;
}

.t-chat-sender__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 6px 8px;
  border: 1px solid var(--td-border-level-1-color);
  border-top: 0;
  border-radius: 0 0 6px 6px;
  background: var(--td-bg-color-container);
  box-sizing: border-box;
}

.t-chat-sender__footer-prefix {
  min-width: 0;
}

.ai-stop-icon {
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: currentcolor;
}
</style>
