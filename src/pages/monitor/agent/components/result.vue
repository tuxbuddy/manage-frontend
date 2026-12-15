<template>
  <div class="message-result">
    <div v-if="output?.length" class="message-result-content">
      <div class="content pointer-style" @click="emit('clickOutput', output)">
        <div class="text">
          <p class="text">{{ output[0]?.name }}</p>
          <t-icon name="chevron-right-circle" size="16px" style="margin-top: 4px;margin-left: 8px;" />
        </div>
      </div>
      <div v-if="!props.thinking && props.isLast" class="feedback">
        <ThumbUpIcon class="feedback-icon" size="18px" @click="emit('feedback', 1)" />
        <ThumbDownIcon class="feedback-icon" size="18px" @click="emit('feedback', -1)" />
      </div>
    </div>
    <template v-else>
      <div v-if="props.message?.payload?.think" class="message-result-think">
        <t-collapse class="think-collapse" defaultExpandAll borderless expandIconPlacement="right">
          <t-collapse-panel value="0">
            <template #header>
              <div class="think-header">
                <LoadingIcon v-if="props.thinking && props.message.task_status !== 'canceled'" size="16px" style="color: #007edf" />
                <CheckCircleIcon v-else size="16px" style="color: #2BA471" />
                <span>{{props.thinking && props.message.task_status !== 'canceled' ? '思考中...' : '思考过程'}}</span>
              </div>
            </template>
            <template #default>
              <!-- Markdown：使用 shadowRoot 注入 markdown-content 样式，避免污染全局 -->
              <div v-if="isThinkMarkdown" ref="thinkMarkdownRef" class="think-markdown" />
              <!-- HTML：保持原行为（后端已返回 HTML 时） -->
              <div v-else-if="isThinkHtml" class="text" v-html="sanitizedThinkHtml" />
              <!-- 纯文本：安全渲染（避免 v-html 把内容当 HTML 解析） -->
              <div v-else class="text" v-text="thinkStr" />
            </template>
          </t-collapse-panel>
        </t-collapse>
        <div v-if="!props.thinking && props.isLast" class="feedback">
          <ThumbUpIcon class="feedback-icon" size="18px" @click="emit('feedback', 1)" />
          <ThumbDownIcon class="feedback-icon" size="18px" @click="emit('feedback', -1)" />
        </div>
      </div>
    </template>
    <div v-if="toolNameStr" class="message-result-content">
      <div class="content">
        <div class="text">
          <t-icon name="chart-3d" size="16px" style="margin-top: 4px;" />
          <p class="text">{{ toolNameStr || '' }}</p>
        </div>
        <div class="status">
          <template v-if="props.message.status === 'success'">
            <CheckCircleIcon size="16px" style="color: #2BA471;" />
            <span>调用成功</span>
          </template>
          <template v-else>
            <CloseCircleIcon size="16px" style="color: #D54941;" />
            <span>调用失败</span>
          </template>
        </div>
      </div>
      <div v-if="!props.thinking && props.isLast" class="feedback">
        <ThumbUpIcon class="feedback-icon" size="18px" @click="emit('feedback', 1)" />
        <ThumbDownIcon class="feedback-icon" size="18px" @click="emit('feedback', -1)" />
      </div>
    </div>
  </div>
</template>


<script setup lang="ts">
import { onMounted, ref, onBeforeUnmount, watch, computed, nextTick } from 'vue';
import { LoadingIcon, CheckCircleIcon, ThumbUpIcon, ThumbDownIcon, CloseCircleIcon } from 'tdesign-icons-vue-next';
import { marked } from 'marked';
import markdownStyles from '@/pages/ai/style/markdown.less?inline';
import sanitizeHtml from '@/utils/sanitizeHtml';

const props = defineProps({
  message: {
    type: Object,
    default: () => null,
  },
  thinking: {
    type: Boolean,
    default: false,
  },
  isLast: {
    type: Boolean,
    default: false,
  },
});
const emit = defineEmits(['feedback', 'scrollBottom', 'clickOutput']);
const thinkStr = ref('');
const toolNameStr = ref('');
const interval = ref<ReturnType<typeof setInterval> | null>(null);
const thinkMarkdownRef = ref<HTMLElement | null>(null);
const renderTimer = ref<ReturnType<typeof setTimeout> | null>(null);
const output = computed(() => props.message.payload?.output)
const lastMdRenderAt = ref(0);

const isThinkHtml = computed(() => {
  const s = (thinkStr.value || '').trim();
  return /<\/?[a-z][\s\S]*>/i.test(s);
});

const sanitizedThinkHtml = computed(() => sanitizeHtml(thinkStr.value || ''));

const isThinkMarkdown = computed(() => {
  const s = (thinkStr.value || '').trim();
  if (!s) return false;
  // 已经是 HTML 就不走 Markdown，避免重复解析
  if (isThinkHtml.value) return false;
  // Markdown 常见语法特征（尽量避免对纯文本误判）
  const patterns: RegExp[] = [
    /^#{1,6}\s+/m, // 标题
    /^>\s+/m, // 引用
    /^(\*|-|\+)\s+/m, // 无序列表
    /^\d+\.\s+/m, // 有序列表
    /```[\s\S]*?```/m, // 代码块
    /`[^`]+`/m, // 行内代码
    /!\[[^\]]*\]\([^)]+\)/m, // 图片
    /\[[^\]]+\]\([^)]+\)/m, // 链接
    /^\|.+\|\s*$/m, // 表格行
  ];
  return patterns.some((re) => re.test(s));
});

const thinkMarkdownOverrides = `
<style>
  .markdown-content {
    padding: 0 !important;
    margin: 0 !important;
    max-width: 360px !important;
    background: transparent !important;
    font-size: 14px !important;
    line-height: 1.6 !important;
  }
  .markdown-content pre { margin: 8px 0; }
  .markdown-content p { margin: 0 0 8px 0; }
</style>
`;

const renderThinkMarkdown = async () => {
  await nextTick();
  const el = thinkMarkdownRef.value;
  if (!el) return;
  const html = sanitizeHtml(await marked(thinkStr.value || ''));
  const htmlContent = `<style>${markdownStyles}</style>${thinkMarkdownOverrides}<div class="markdown-content">${html}</div>`;
  const shadowRoot = el.shadowRoot;
  if (!shadowRoot) {
    const root = el.attachShadow({ mode: 'open' });
    root.innerHTML = htmlContent;
  } else {
    shadowRoot.innerHTML = htmlContent;
  }
};

const scheduleRenderThinkMarkdown = () => {
  if (!isThinkMarkdown.value) return;
  const throttleMs = 120;
  const now = Date.now();
  const elapsed = now - (lastMdRenderAt.value || 0);

  // 已经有一个 trailing 渲染在排队，就别重复排队了
  if (renderTimer.value) return;

  // 允许“领先触发”：持续打字期间也能定期渲染，而不是等到停止后才渲染（防抖的缺点）
  if (elapsed >= throttleMs) {
    lastMdRenderAt.value = now;
    renderThinkMarkdown();
    return;
  }

  // trailing：在剩余时间到达后再渲染一次，确保最后内容能刷上去
  renderTimer.value = setTimeout(() => {
    renderTimer.value = null;
    lastMdRenderAt.value = Date.now();
    renderThinkMarkdown();
  }, throttleMs - elapsed);
};

const flushThinkMarkdown = () => {
  if (!isThinkMarkdown.value) return;
  if (renderTimer.value) {
    clearTimeout(renderTimer.value);
    renderTimer.value = null;
  }
  lastMdRenderAt.value = Date.now();
  renderThinkMarkdown();
};

watch(() => props.isLast, (val) => {
  if (!val) {
    const payload: any = props.message?.payload || {};
    const think = payload.think;
    const tool_name = payload.data?.tool_name;
    thinkStr.value = think || '';
    toolNameStr.value = tool_name ?  `MCP工具调用/${tool_name || ''}` : '';
    if (interval.value) clearInterval(interval.value);
  }
});
onMounted(() => {
  const renderMD = new marked.Renderer();
  // 链接新开窗口
  renderMD.link = ((href: any) => {
    return `<a href="${href.href}" target="_blank" rel="noopener noreferrer">${href.text}</a>`;
  }) as any;
  // marked@15 的类型定义与历史版本不完全一致，这里保持与项目现有用法一致，做一次兼容性类型处理
  marked.setOptions({
    renderer: renderMD,
    pedantic: false,
    gfm: true,
    tables: true,
    breaks: false,
    smartLists: true,
    smartypants: false,
    xhtml: false,
  } as any);

  const payload: any = props.message?.payload || {};
  const think = payload.think;
  const tool_name = payload.data?.tool_name;
  if (props.thinking && props.isLast && props.message.task_status !== 'canceled') {
    let charIndex = 0;
    const newText = think || '';
    // 逐字追加效果
    thinkStr.value = '';
    interval.value = setInterval(() => {
      if (charIndex < newText.length) {
        thinkStr.value += newText.charAt(charIndex);
        charIndex++;
      } else {
        emit('scrollBottom');
        // 打字结束后，强制补一次最终 Markdown 渲染（防止 trailing 还没触发/或 Markdown 语法刚闭合）
        flushThinkMarkdown();
        if (interval.value) clearInterval(interval.value);
      }
    }, 30); // 控制输出速度
  } else {
    thinkStr.value = think || '';
    toolNameStr.value = tool_name ? `MCP工具调用/${tool_name || ''}` : '';
    flushThinkMarkdown();
  }
});

watch(
  () => thinkStr.value,
  () => {
    scheduleRenderThinkMarkdown();
  },
);

watch(
  () => isThinkMarkdown.value,
  (val) => {
    if (val) scheduleRenderThinkMarkdown();
  },
);

onBeforeUnmount(() => {
  if (interval.value) clearInterval(interval.value);
  if (renderTimer.value) clearTimeout(renderTimer.value);
});
</script>

<style scoped lang="less">
.message-result {
  width: 100%;
  display: flex;
  flex-direction: column;
  .all-radius {
    border-radius: 6px;
  }
  .text {
    white-space: pre-wrap;
    word-break: break-all;
    text-align: justify;
  }
  &-think {
    width: calc(100% - 48px);
    position: relative;
    display: flex;
    flex-direction: row;
    gap: 8px;
    .think-collapse {
      width: 100%;
      background-color: #ededed !important;
      border-radius: 8px;
      &:deep(.t-collapse-panel__wrapper) {
        border-radius: 8px;
      }
      &:deep(.t-collapse-panel__header) {
        padding: 8px;
      }
      &:deep(.t-collapse-panel__content) {
        padding: 8px;
        border-radius: 0 0 8px 8px;
        background-color: #ededed;
      }
      .think-header {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 4px;
      }
    }
    .think-markdown {
      white-space: normal;
      word-break: break-word;
    }
    .feedback {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: center;
      position: absolute;
      bottom: 0;
      right: -42px;
      gap: 8px;
      &-icon {
        padding: 8px;
        width: 34px;
        height: 34px;
        border-radius: 17px;
        background-color: #fff;
        cursor: pointer;
      }
    }
  }
  &-content {
    width: calc(100% - 48px);
    position: relative;
    display: flex;
    flex-direction: row;
    gap: 8px;
    font: var(--td-font-title-small);
    margin-top: 8px;
    .content {
      padding: 8px;
      width: 100%;
      display: flex;
      flex-direction: row;
      justify-content: space-between;
      align-items: flex-start;
      background-color: #fff;
      border-radius: 8px;
      gap: 12px;
    }
    .text {
      display: flex;
      flex-direction: row;
      justify-content: flex-start;
      align-items: flex-start;
      flex: 1;
      gap: 4px;
    }
    .status {
      display: flex;
      flex-direction: row;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
    }
    .feedback {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: center;
      position: absolute;
      bottom: 0;
      right: -42px;
      gap: 8px;
      &-icon {
        padding: 8px;
        width: 34px;
        height: 34px;
        border-radius: 17px;
        background-color: #fff;
        cursor: pointer;
      }
    }
  }
}
</style>
