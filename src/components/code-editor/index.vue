<template>
  <div
    ref="editorHost"
    class="codemirror"
    :style="{ width: '100%', minHeight: '200px', height: hostHeight }"
  ></div>
</template>
<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { basicSetup } from 'codemirror';
import { Compartment, EditorState, RangeSetBuilder } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { StreamLanguage } from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';

defineOptions({ name: 'CodeEditor' });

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

const emit = defineEmits(['update:value']);

const editorHost = ref<HTMLElement | null>(null);
let view: EditorView | null = null;
const readOnlyCompartment = new Compartment();

// 兼容原 height 传参：纯数字按 px 处理，'100%' 等带单位值原样使用。
const hostHeight = computed(() => (/^\d+$/.test(props.height) ? `${props.height}px` : props.height));

// Dracula 风格主题（对齐原 codemirror/theme/dracula.css 的观感）。
const draculaTheme = EditorView.theme(
  {
    '&': { color: '#f8f8f2', backgroundColor: '#282a36', height: '100%' },
    '.cm-content': { caretColor: '#f8f8f2' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#f8f8f2' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#44475a',
    },
    '.cm-gutters': { backgroundColor: '#282a36', color: '#6272a4', border: 'none' },
    '.cm-activeLine': { backgroundColor: '#44475a75' },
    '.cm-activeLineGutter': { backgroundColor: '#44475a75' },
    '.cm-scroller': { fontFamily: 'monospace' },
  },
  { dark: true },
);

const shellLanguage = StreamLanguage.define(shell);

// 正则匹配所有 {} 内容并红色加粗（原 highlightVariables 的 CodeMirror 6 decoration 实现）。
const VARIABLE_PATTERN = /\{([^}]+)\}/g;
const VARIABLE_MARK = Decoration.mark({ attributes: { style: 'color: #ff0000; font-weight: bold' } });

const buildVariableDecorations = (editor: EditorView): DecorationSet => {
  const builder = new RangeSetBuilder<Decoration>();
  // 全量扫描文档（与原 highlightVariables 的 getValue() 语义一致，命令片段/日志体量可控）。
  const text = editor.state.doc.toString();
  VARIABLE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  // eslint-disable-next-line no-cond-assign
  while ((match = VARIABLE_PATTERN.exec(text)) !== null) {
    const start = match.index + 1;
    const end = start + match[1].length;
    if (end > start) builder.add(start, end, VARIABLE_MARK);
  }
  return builder.finish();
};

const variableHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(editor: EditorView) {
      this.decorations = buildVariableDecorations(editor);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildVariableDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const readOnlyExtensions = (readOnly: boolean) => [
  EditorState.readOnly.of(readOnly),
  EditorView.editable.of(!readOnly),
];

const scrollToBottom = () => {
  if (!props.scrollToBottom || !view) return;
  const scroller = view.scrollDOM;
  scroller.scrollTop = scroller.scrollHeight;
};

const replaceDocument = (newValue: string) => {
  if (!view) return;
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: newValue ?? '' },
  });
};

onMounted(() => {
  if (!editorHost.value) return;
  view = new EditorView({
    parent: editorHost.value,
    state: EditorState.create({
      doc: props.value ?? '',
      extensions: [
        basicSetup,
        shellLanguage,
        EditorView.lineWrapping,
        draculaTheme,
        variableHighlight,
        readOnlyCompartment.of(readOnlyExtensions(props.readOnly)),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          const text = update.state.doc.toString();
          if (text !== props.value) emit('update:value', text);
        }),
      ],
    }),
  });
  nextTick(scrollToBottom);
});

// 监听父组件值变化并更新编辑器
watch(
  () => props.value,
  (newVal) => {
    if (!view || view.state.doc.toString() === (newVal ?? '')) return;
    replaceDocument(newVal ?? '');
    nextTick(scrollToBottom);
  },
);

// 只读状态随 prop 变化重新配置
watch(
  () => props.readOnly,
  (readOnly) => {
    view?.dispatch({ effects: readOnlyCompartment.reconfigure(readOnlyExtensions(readOnly)) });
  },
);

// 暴露给父组件调用的方法
const updateContent = (newValue: string) => {
  replaceDocument(newValue);
  scrollToBottom();
};
defineExpose({ updateContent });

// 销毁时释放资源
onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});
</script>
