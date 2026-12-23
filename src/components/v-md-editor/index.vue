<template>
  <div ref="editorRef"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import Vditor from 'vditor';
import 'vditor/dist/index.css';

defineOptions({ name: 'MarkdownEditor' });

const props = defineProps({
  modelValue: {
    type: String,
    default: '', // 这里设置组件默认值
  },
});

const emit = defineEmits(['update:modelValue']);
const editorRef = ref(null);
let vditorInstance = null;

// 初始化编辑器
onMounted(() => {
  vditorInstance = new Vditor(editorRef.value, {
    mode: 'sv', // 分屏预览模式[1,4](@ref)
    height: 360,
    width: '100%',
    toolbar: [
      'undo',
      'redo',
      'headings',
      'bold',
      'italic',
      'strike',
      '|',
      'line',
      'quote',
      'list',
      'ordered-list',
      'check',
      'outdent',
      'indent',
      'code',
      'inline-code',
      'insert-after',
      'insert-before',
      'link',
      'table',
      'fullscreen',
    ],
    toolbarConfig: {
      pin: true,
    },
    cache: {
      enable: false,
    },
    preview: {
      actions: [],
    },
    after: () => {
      // 确保编辑器加载完成后二次设置[1,6](@ref)
      vditorInstance.setValue(props.modelValue);
      emit('update:modelValue', props.modelValue);
    },
    input: (value) => {
      emit('update:modelValue', value);
    },
  });
});

// 监听外部值变化
watch(
  () => props.modelValue,
  (newVal) => {
    if (vditorInstance && vditorInstance.getValue() !== newVal) {
      vditorInstance.setValue(newVal);
    }
  },
);

// 销毁实例
onBeforeUnmount(() => {
  vditorInstance?.destroy();
});
</script>
