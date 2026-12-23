<template>
  <div class="monitor-progress">
    <div class="monitor-progress-header">
      <div class="flex-start-center" style="gap: 8px">
        <p class="title">进展</p>
        <span>如有疑问请联系danielwjli、suziechang</span>
      </div>
      <t-button v-if="props.canShare" shape="circle" theme="success" @click="emit('share')">
        <template #icon><t-icon name="share-1-filled" /></template>
      </t-button>
    </div>
    <div class="monitor-progress-content">
      <t-tag v-if="!props.isLastOutput" theme="primary" class="back" @click="emit('backNew')">
        <template #icon>
          <t-icon name="rollback" />
        </template>
        返回最新
      </t-tag>
      <div ref="markDownTextRef" v-loading="loading" class="monitorMarkDownText"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import markdownStyles from '@/pages/ai/style/markdown.less?inline';
import renderProgressMarkdown from './renderProgressMarkdown';

defineOptions({ name: 'MonitorAgentProgress' });

const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  canShare: {
    type: Boolean,
    default: true,
  },
  output: {
    type: String,
    default: '',
  },
  isLastOutput: {
    type: Boolean,
    default: true,
  },
});
const emit = defineEmits(['share', 'backNew']);
const markDownTextRef = ref<HTMLElement | null>(null);
const loading = ref(false);
const markDownText = ref('');

const initPage = (content) => {
  loading.value = true;
  try {
    markDownText.value = renderProgressMarkdown(content || '');
    // 通过组件自身 ref 定位节点：此前用全局固定 id + document.querySelector，
    // 同页多个进展组件会命中第一个节点（Shadow DOM 串实例）或空引用崩溃。
    const input = markDownTextRef.value;
    if (!input) return;
    const htmlContent = `<style>${markdownStyles}</style><div class="markdown-content">${markDownText.value}</div>`;
    const { shadowRoot } = input;
    if (!shadowRoot) {
      const inputRoot = input.attachShadow({ mode: 'open' });
      inputRoot.innerHTML = htmlContent;
    } else {
      shadowRoot.innerHTML = htmlContent;
    }
  } finally {
    loading.value = false;
  }
};

watch(
  () => props.visible,
  (val) => {
    if (val &&  props.output.length) {
      initPage(props.output || '');
    }
  },
);
watch(
  () => props.output,
  (val) => {
    if (val.length) {
      initPage(val || '');
    }
  },
);


onMounted(() => {
  initPage(props.output || '');
});

</script>

<style scoped lang="less">
.monitor-progress {
  position: relative;
  flex: 1;
  height: 100%;
  background-color: #f5f6f7;
  width: 40vw;
  border-radius: 8px;
  &-header {
    position: relative;
    width: 100%;
    height: 56px;
    padding: 0 20px;
    display: flex;
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    border-radius: 8px 8px 0 0;
    border-bottom: 2px solid #EFEFF0;
    background-color: #F5F6F7;
    gap: 16px;
    color: #999;
    .title {
        font-size: 20px;
        font-weight: 600;
        color: #333;
      }
  }
  &-content {
    border-radius: 8px 8px 0 0;
    .back {
      margin: 8px 20px;
      cursor: pointer;
    }
  }
}
.monitorMarkDownText {
  width: calc(58vw - 556px);
  min-width: 508px;
  padding: 0 20px 0;
  overflow: auto;
  height: calc(100vh - 164px);
}
</style>
