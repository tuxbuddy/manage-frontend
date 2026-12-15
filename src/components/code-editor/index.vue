<template>
  <codemirror
    class="codemirror"
    v-model:value="code"
    :options="cmOptions"
    ref="cmRef"
    :height="props.height"
    style="width: 100%; min-height: 200px"
  >
  </codemirror>
</template>
<script lang="ts" setup>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import 'codemirror/mode/shell/shell.js';
import 'codemirror/theme/dracula.css';
import Codemirror from 'codemirror-editor-vue3';
import type { CmComponentRef } from 'codemirror-editor-vue3';
import type { EditorConfiguration } from 'codemirror';

const props = defineProps({
  value: {
    type: String,
    default: '',
  },
  readOnly: {
    type: Boolean,
    default: true,
  },
  height: {
    type: String,
    default: '200',
  },
  scrollToBottom: {
    type: Boolean,
    default: true,
  },
});
// 核心修复点：通过计算属性建立双向绑定
const code = computed({
  get: () => props.value,
  set: (val) => emit('update:value', val),
});

const emit = defineEmits(['update:value']);
const cmRef = ref<CmComponentRef>();
const cmOptions: EditorConfiguration = {
  mode: 'text/x-sh',
  lineNumbers: true,
  theme: 'dracula',
  // codemirror-editor-vue3 扩展选项，codemirror 类型定义未收录（运行时透传）。
  ...({ KeepCursorInEnd: true } as any),
  readOnly: props.readOnly,
  lineWrapping: true,
  indentUnit: 4,
};

// 监听父组件值变化并更新编辑器
watch(
  () => props.value,
  (newVal) => {
    if (cmRef.value?.cminstance?.getValue() !== newVal) {
      cmRef.value?.cminstance?.setValue(newVal);
      nextTick(() => {
        cmRef.value?.cminstance?.refresh(); // 强制重绘视图
        scrollToBottom(); // 滚动到底部（日志类场景需要）
      });
    }
  },
  { immediate: true },
);

// 初始化时设置初始值
onMounted(() => {
  nextTick(() => {
    cmRef.value?.cminstance?.setValue(props.value);
    highlightVariables(); // 高亮变量（日志类场景需要）
    scrollToBottom();
  });
});

// 暴露给父组件调用的方法
const updateContent = (newValue: string) => {
  cmRef.value?.cminstance?.setValue(newValue); // 更新 Codemirror 内容
  cmRef.value?.cminstance?.refresh(); // 强制重绘
  scrollToBottom(); // 自定义滚动逻辑
};
defineExpose({ updateContent });

// 滚动到底部方法
const scrollToBottom = () => {
  if (!props.scrollToBottom) return false;
  const scrollEle = document.querySelector('.CodeMirror-scroll');
  if (scrollEle) {
    scrollEle.scrollTop = scrollEle.scrollHeight;
  }
};
// 高亮逻辑
const highlightVariables = () => {
  if (!cmRef.value?.cminstance) return;
  cmRef.value.cminstance.getAllMarks().forEach((m) => m.clear());
  const content = cmRef.value.cminstance.getValue();

  // 正则匹配所有{}内容
  const regex = /\{([^}]+)\}/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    cmRef.value.cminstance.markText(
      cmRef.value.cminstance.posFromIndex(start + 1),
      cmRef.value.cminstance.posFromIndex(end - 1),
      { css: 'color: #ff0000; font-weight: bold' },
    );
  }
};

// 销毁时释放资源
onUnmounted(() => {
  cmRef.value?.destroy();
});
</script>
