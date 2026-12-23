<template>
  <!-- 判断是否是用户提问 -->
  <div v-if="displayFiles.length" class="message-item" style="margin-bottom: 8px;">
    <div class="user-question" style="display: flex;justify-content: flex-end;align-items: center;gap: 8px;max-width: calc(100% - 10px);">
      <div class="file-box" v-for="file in displayFiles" :key="file.id" @click="openFile(file)">
        <img src="@/assets/file-icon.png"  style="width: 28px; height: 100%; object-fit: cover;">
        <span class="ellipsis" style="display: inline-block;max-width: 40px;color: #333; margin-right: 4px;">{{ file.file_name }}</span>
      </div>
    </div>
  </div>
  <div v-if="images.length" class="message-item" style="margin-bottom: 8px;">
    <div class="user-question" style="display: flex;justify-content: flex-end;align-items: center;gap: 8px;max-width: calc(100% - 100px);">
      <t-image-viewer v-for="(img, index) in images" :key="img" :default-index="index" :images="images" :z-index="10000">
        <template #trigger="{ open }">
          <div class="image-preview-item">
            <img :src="img" class="image-preview-img" />
            <div class="image-preview-hover" @click="open(index)">
              <span><browse-icon size="1.4em" /></span>
            </div>
          </div>
        </template>
      </t-image-viewer>
    </div>
  </div>
  <div v-if="original_query" class="message-item">
    <div class="user-question">{{ original_query }}</div>
  </div>
  <div class="message" v-for="(message, idx) in props.dataList" :key="`${message.session_id}_${idx}`">
    <div v-if="idx == 0" class="message-item mb8">
      <span class="ai-wordmark ai-wordmark--brand" style="font-size: 14px; margin-top: 2px;">AI</span>
      <p style="font-weight: 600;">第{{ props.index }}阶段</p>
      <chevron-up-icon
        class="showMore"
        :class="{ 'rotate-180': isRotated }"
        size="20px"
        @click="isRotated = !isRotated"
      />
    </div>
    <template v-if="!isRotated && (props.index !== 1 || idx !== 0)">
      <div class="message-item ml8">
        <div class="message-item-left">
          <div class="icon">
            <close-icon
              v-if="message.task_status === 'canceled' && props.index === props.roundLast && idx === props.dataList.length - 1"
              size="20px"
              style="color: #D54941"
            />
            <loading-icon
              v-else-if="props.thinking && props.index === props.roundLast && idx === props.dataList.length - 1"
              size="20px"
              :style="{color: formatColor(message)}"
            />
            <check-circle-filled-icon v-else size="20px" style="color: #0052d9" :style="{color: formatColor(message)}" />
          </div>
          <div class="line"></div>
        </div>
        <div class="message-item-right">
          <message-result
            :message="message"
            :thinking="props.index === props.roundLast && idx === props.dataList.length - 1 && props.thinking"
            :isLast="props.index === props.roundLast && idx === props.dataList.length - 1"
            @feedback="onFeedback($event, message)"
            @scrollBottom="emit('scrollBottom')"
            @clickOutput="emit('clickOutput', $event)"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { resolveErrorMessage } from '@/manage/notify';
import type { PropType } from 'vue';
import { ref, computed } from 'vue';
import { ChevronUpIcon, CheckCircleFilledIcon, LoadingIcon, CloseIcon, BrowseIcon } from 'tdesign-icons-vue-next';
import { monitorApi } from "@/service/index";
import { MessagePlugin } from 'tdesign-vue-next';
import MessageResult from './result.vue';

defineOptions({ name: 'MonitorAgentMessage' });

const props = defineProps({
  index: {
    type: Number,
    default: 0,
  },
  roundLast: {
    type: Number,
    default: 0,
  },
  dataList: {
    type: Array as PropType<any[]>,
    default: () => [],
  },
  thinking: {
    type: Boolean,
    default: false,
  },
  taskId: {
    type: String,
    default: '',
  },
});
const emit = defineEmits(['scrollBottom', 'clickOutput']);

const isRotated = ref(false);
const original_query = computed(() => props.dataList.find(v => v?.payload?.original_query)?.payload?.original_query || '');
const files = computed(() => props.dataList.find(v => v?.payload?.files)?.payload?.files || []);
const images = computed(() => files.value.filter(v => v.file_type === 'image').map(v => v.url));
const displayFiles = computed(() => files.value.filter(v => v.file_type !== 'image').map(v => v));

const formatColor = (message) => {
  const event_type_list = ['sub_agent_call_input_context', 'sub_agent_internal_event', 'sub_agent_call_output_context'];
  const { event_type = '', payload: { node_name = '' } } = message;
  if (node_name === 'CoordinatorAgentNode') return '#007edf';
  if (node_name === 'SummaryNode') return '#9c9b9b';
  if (node_name === 'TerminationNode') return '#6d3bac';
  if (node_name === 'ExecuteNode' || event_type_list.includes(event_type)) return '#008858';
  return '';
};
const onFeedback = async(data, message) => {
  try {
    const { task_count } = message;
    await (monitorApi as any).feedback({
      task_id: props.taskId,
      feedback: data,
      task_count
    });
    MessagePlugin.success('反馈成功');
  } catch (error) {
    MessagePlugin.error(resolveErrorMessage(error, '反馈失败'));
  }
};
const openFile = (file) => {
  if (!file?.url) return;
  window.open(file.url, '_blank');
};

</script>

<style scoped lang="less">
.message {
  color: #333;
  &-item {
    display: flex;
    flex-direction: row;
    align-items: flex-start;
    gap: 8px;
    .user-question {
      max-width: 280px;
      background: #bdd4fd;
      margin-left: auto;
      padding: 10px;
      border-radius: 6px;
      word-break: break-word;
      white-space: pre-line;
      .file-box {
        position: relative;
        height: 48px;
        width: 84px;
        border: 4px solid var(--td-bg-color-secondarycontainer);
        border-radius: var(--td-radius-medium);
        overflow: hidden;
        display: flex;
        flex-direction: row;
        align-items: flex-start;
        justify-content: center;
        gap: 4px;
        cursor: pointer;
        background-color: #fff;
      }
    }
    .showMore {
      cursor: pointer;
      transition: transform 0.5s ease; /* 动画过渡 */
    }
    .rotate-180 {
      transform: rotate(180deg); /* 旋转目标角度 */
    }
    &-left {
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      align-self: stretch;
      .icon {
        padding: 8px;
      }
      .line {
        flex: 1;
        border-left: 1px dashed #808bb47a;
      }
    }
    &-right {
      padding-bottom: 8px;
      flex: 1;
      max-width: calc(100% - 20px);
      overflow-wrap: break-word;
    }
  }
}
.ml8 {
  margin-left: 8px;
}
.mb8 {
  margin-bottom: 8px;
}
.image-preview-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  position: relative;
  .close-icon {
    position: absolute;
    top: -8px;
    right: -8px;
    color: red;
    cursor: pointer;
    z-index: 10000;
  }
}

.image-preview-item {
  position: relative;
  width: 60px;
  height: 60px;
  border: 4px solid var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-medium);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}

.image-preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  cursor: pointer;
}

.image-preview-hover {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.6);
  color: var(--td-text-color-anti);
  opacity: 0;
  transition: opacity 0.2s;
  cursor: pointer;
}

.image-preview-item:hover .image-preview-hover {
  opacity: 1;
}
</style>
