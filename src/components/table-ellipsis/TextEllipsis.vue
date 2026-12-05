<template>
  <div class="text-ellipsis" :style="{ lineHeight: lineHeight + 'px' }">
    <span ref="contentRef" class="content-wrapper" :class="{ expanded: isExpanded }" :style="contentStyle">
      <slot>{{ processedContent }}</slot>
    </span>
    <a id="text-ellipsis-toggle-expand" v-if="showToggle" class="toggle-btn" :class="{ expanded: isExpanded }" @click="toggleExpand">
      {{ isExpanded ? '收起' : '...展开' }}
    </a>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { debounce, throttle } from 'lodash';

const props = defineProps({
  content: String,
  maxLines: {
    type: Number,
    default: 3,
  },
  lineHeight: {
    type: Number,
    default: 24,
  },
  reserveChars: {
    // 新增：保留可见字符数
    type: Number,
    default: 10,
  },
});

const isExpanded = ref(false);
const contentRef = ref(null);
const showToggle = ref(false);
const observer = ref(null);
const isInitialized = ref(false);

// 处理后的内容（智能截断）
const processedContent = computed(() => {
  if (isExpanded.value || !props.content) return props.content;

  const maxChars = props.maxLines * 50 - props.reserveChars; // 基于经验值调整
  return props.content.length > maxChars ? `${props.content.slice(0, maxChars)}...` : props.content;
});

// 布局计算
const maxHeight = computed(() => props.maxLines * props.lineHeight);

const contentStyle = computed(() => ({
  maxHeight: isExpanded.value ? 'none' : `${maxHeight.value}px`,
}));

// 检测是否需要显示按钮 - 添加更强的防抖和节流优化
const checkOverflow = debounce(
  throttle(() => {
    if (!contentRef.value || !isInitialized.value) return;

    // 使用 requestIdleCallback 优化性能，在浏览器空闲时执行
    const callback = () => {
      if (!contentRef.value) return;

      try {
        const lineCount = Math.floor(contentRef.value.scrollHeight / props.lineHeight);
        const needsToggle = lineCount > props.maxLines;

        // 只在状态真正改变时更新
        if (showToggle.value !== needsToggle) {
          showToggle.value = needsToggle;
        }
      } catch (error) {
        console.warn('TextEllipsis: Error checking overflow', error);
      }
    };

    // 优先使用 requestIdleCallback，降级到 requestAnimationFrame
    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(callback, { timeout: 100 });
    } else {
      requestAnimationFrame(callback);
    }
  }, 100),
  200,
); // 节流100ms，防抖200ms

const toggleExpand = () => {
  isExpanded.value = !isExpanded.value;
  nextTick(() => {
    contentRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
};

// 优化的ResizeObserver回调
const handleResize = debounce((entries) => {
  // 只有在内容区域真正发生变化时才执行检查
  const entry = entries[0];
  if (entry && entry.contentRect) {
    const { width, height } = entry.contentRect;
    // 添加最小变化阈值，避免微小变化触发重新计算
    if (Math.abs(width - (handleResize.lastWidth || 0)) > 5 || Math.abs(height - (handleResize.lastHeight || 0)) > 5) {
      handleResize.lastWidth = width;
      handleResize.lastHeight = height;
      checkOverflow();
    }
  }
}, 150);

onMounted(() => {
  // 延迟初始化，避免阻塞主线程
  nextTick(() => {
    setTimeout(() => {
      isInitialized.value = true;

      // 创建 ResizeObserver，但添加更多优化
      if (typeof ResizeObserver !== 'undefined' && contentRef.value) {
        observer.value = new ResizeObserver(handleResize);
        observer.value.observe(contentRef.value);
      }

      // 初始检查
      checkOverflow();
    }, 50); // 延迟50ms初始化
  });
});

onBeforeUnmount(() => {
  // 清理所有定时器和观察器
  if (checkOverflow.cancel) {
    checkOverflow.cancel();
  }

  if (handleResize.cancel) {
    handleResize.cancel();
  }

  if (observer.value) {
    observer.value.disconnect();
    observer.value = null;
  }

  isInitialized.value = false;
});
</script>

<style scoped>
.text-ellipsis {
  position: relative;
  word-break: break-word;
  line-height: inherit;
}

.content-wrapper {
  display: block;
  overflow: hidden;
  transition: max-height 0.3s ease;
  word-wrap: break-word;
  /* 启用硬件加速 */
  transform: translateZ(0);
  will-change: max-height;
}

.content-wrapper.expanded {
  overflow: visible;
}

.toggle-btn {
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  margin-left: 4px;
  text-decoration: none;
  /* 优化点击性能 */
  touch-action: manipulation;
}

.toggle-btn:hover {
  color: #40a9ff;
  text-decoration: underline;
}

.toggle-btn.expanded {
  display: block;
  margin-top: 4px;
  margin-left: 0;
}

/* 性能优化：减少重绘 */
.text-ellipsis * {
  contain: layout style paint;
}
</style>
