<template>
  <div :class="position === 'top' ? 'monitor-chart-top' : 'monitor-chart-footer'" @paste="handlePaste" tabindex="0">
    <div class="search-form">
      <t-input-adornment v-if="type === 'home' && hasIp" prepend="诊断时间：">
        <cust-date-picker
          ref="refDatePicker"
          v-model:value="dateValue"
          :EnableTimePicker="true"
          :disableDate="{
            before: dayjs().subtract(14, 'day').format(),
            after: dayjs().format()
          }"/>
      </t-input-adornment>
    </div>
    <div class="search-box">
      <div class="search-box-content">
        <div class="flex-start-center" style="gap: 12px;margin-top: 8px;">
            <div class="image-preview-list">
              <div v-for="(file, index) in displayFiles" :key="file.file_id" style="position: relative;display: inline-block;">
                <CloseCircleIcon
                  class="close-icon"
                  size="1.2em"
                  style="position: absolute; top: -8px; right: -8px; z-index: 10001; cursor: pointer;"
                  @click="close(index, 'file')"
                />
                <div class="file-box">
                  <img src="@/assets/file-icon.png"  style="width: 28px; height: 100%; object-fit: cover;">
                  <span class="ellipsis" style="display: inline-block;max-width: 40px;color: #333; margin-right: 4px;">{{ file.file_name }}</span>
                </div>
              </div>
            </div>
            <div class="image-preview-list">
              <div v-for="(img, index) in displayImages" :key="img" style="position: relative;display: inline-block;">
                <CloseCircleIcon
                  class="close-icon"
                  size="1.2em"
                  style="position: absolute; top: -8px; right: -8px; z-index: 10001; cursor: pointer;"
                  @click="close(index, 'image')"
                />
                <t-image-viewer :default-index="index" :images="displayImages" :z-index="10000">
                  <template #trigger="{ open }">
                    <div class="image-preview-item">
                      <img :src="img" class="image-preview-img" />
                      <div class="image-preview-hover" @click="open(index)">
                        <span><BrowseIcon size="1.4em" /></span>
                      </div>
                    </div>
                  </template>
                </t-image-viewer>
              </div>
            </div>
          </div>
        <t-textarea
          :autosize="{ minRows: textareaRow, maxRows: textareaRow }"
          :disabled="hasTaskId"
          v-model="queryValue"
          :placeholder="hasTaskId ? '不可继续他人分享的会话，点击下方按钮新增会话' : '描述您遇到的操作系统问题，按「回车」发起分析任务'"
          style="border: none;box-shadow:none;border-radius:8px;background-color: #fff;"
          @keydown="handleKeyDown"
        />
        <div class="search-box-content-btn">
          <div>
            <t-tooltip placement="right" :overlay-style="{ width: '200px' }" content="使用深度诊断模式将会使用远程命令获取服务器相关信息，仅设备负责人可操作。">
              <t-tag :theme="isDeepThinking ? 'success' : 'default'" variant="light-outline" shape="round" size="large"
              style="cursor: pointer;padding: 0 8px;border-radius: 16px;" @click="isDeepThinking = !isDeepThinking">
                <t-icon name="command" style="margin: 0 0 2px 0;" />
                深度诊断
              </t-tag>
            </t-tooltip>
          </div>
          <div class="flex-start-center" style="gap: 12px;">
            <t-upload
              v-model="files"
              ref="uploadRef"
              theme="custom"
              :accept="accept"
              :requestMethod="requestMethod"
            >
            <div style="display: none;"></div>
            </t-upload>
            <t-dropdown trigger="click" @click="handleUploadClick">
              <t-button
                :loading="imgLoading"
                shape="circle"
                theme="default"
                title="上传图片"
                :disabled="hasTaskId || isRunning || displayImages.length >= 5">
                <template #icon><add-icon /></template>
              </t-button>
              <template #dropdown>
                <t-dropdown-item :value="1">
                  <template #prefixIcon><image-icon /></template>
                  图片
                </t-dropdown-item>
                <t-dropdown-item :value="2">
                  <t-tooltip content="注意请上传Linux操作系统var/log/messages文件，上传其他文件无效！">
                    系统日志
                  </t-tooltip>
                  <template #prefixIcon><file-1-icon /></template>
                </t-dropdown-item>
              </template>
            </t-dropdown>

            <t-button shape="circle" v-if="isRunning" theme="danger" @click="handleStopTask" title="停止">
              <template #icon><rectangle-filled-icon /></template>
            </t-button>
            <t-button v-else-if="hasTaskId" shape="circle" theme="success" title="新增会话" @click="handleToHome">
              <template #icon><add-icon /></template>
            </t-button>
            <template v-else>
              <t-button shape="circle" theme="primary" title="分析" :disabled="isDisabled" @click="handleCreateTask">
                <template #icon><send-filled-icon style="transform: rotate(-45deg)" /></template>
              </t-button>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="tsx">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import dayjs from 'dayjs';
import { monitorApi } from "@/service/index";
import { MessagePlugin } from 'tdesign-vue-next';
import { AddIcon, SendFilledIcon, RectangleFilledIcon, ImageIcon, BrowseIcon, CloseCircleIcon, File1Icon } from 'tdesign-icons-vue-next';
import CustDatePicker from '@/components/cust-date-picker/index.vue';

interface Props {
  type: string;
  query: string;
  date: any[];
  deep: boolean;
  isRunning: boolean;
  hasTaskId: boolean;
  hasIp: boolean;
  isDisabled: boolean;
  position: 'top' | 'footer';
  images: any[];
}

const props = withDefaults(defineProps<Props>(), {
  type: 'home',
  query: '',
  date: () => [],
  deep: false,
  isRunning: false,
  hasTaskId: false,
  hasIp: false,
  isDisabled: false,
  position: 'top',
  images: () => [],
});

const emit = defineEmits<{
  'update:query': [value: string];
  'update:deep': [value: boolean];
  'update:date': [value: any[]];
  'update:images': [value: any[]];
  'keydown': [event: KeyboardEvent, context: any];
  'stopTask': [];
  'toHome': [];
  'createTask': [];
  'createTaskDeep': [];
}>();

const refDatePicker = ref(null);
const uploadRef = ref(null);
const accept = ref('image/*');
const imgLoading = ref(false);
const displayFiles = ref([]);
const displayImages = ref([]);
const files = ref([]);

const isDeepThinking = computed({
  get: () => props.deep,
  set: (value: boolean) => emit('update:deep', value),
});
const queryValue = computed({
  get: () => props.query,
  set: (value: string) => emit('update:query', value),
});
const dateValue = computed({
  get: () => props.date,
  set: (value: any[]) => emit('update:date', value),
});
const imagesValue = computed({
  get: () => props.images,
  set: (value: any[]) => emit('update:images', value),
});
const textareaRow = computed(() => imagesValue.value.length ? 3 : 5);

const close = (index: number, type: 'image' | 'file') => {
  const one = type === 'image' ? displayImages.value[index] : displayFiles.value[index];
  const realIndex = imagesValue.value.findIndex(img => img.url === one?.url || img.url === one);
  imagesValue.value.splice(realIndex, 1);
  displayImages.value = imagesValue.value.filter(img => img.type === 'image').map(img => img.url);
  displayFiles.value = imagesValue.value.filter(img => img.type === 'file').map(img => img);
  files.value.splice(realIndex, 1);
  emit('update:images', imagesValue.value);
};

const handleKeyDown = (event: KeyboardEvent, context: any) => {
  emit('keydown', event, context);
};

const handleStopTask = () => {
  emit('stopTask');
};

const handleToHome = () => {
  emit('toHome');
};

const handleCreateTask = () => {
  displayImages.value = [];
  displayFiles.value = [];
  files.value = [];
  if (isDeepThinking.value) {
    emit('createTaskDeep');
  } else {
    emit('createTask');
  }
};
const handleUploadClick = (event: any) => {
  accept.value = event.value === 1 ? 'image/*' : '*';
  setTimeout(() => uploadRef.value?.triggerUpload(), 300);
};

// 上传图片的通用方法
const uploadImage = async (file: File) => {
  imgLoading.value = true;
  try {
    const params = {
      image: file,
      file_type: accept.value === 'image/*' ? 'image' : 'var/log/messages',
    };

    const data = await (monitorApi as any).Upload(params);
    imagesValue.value.push({...data, type: accept.value === 'image/*' ? 'image' : 'file'});
    displayImages.value = imagesValue.value.filter(img => img.type === 'image').map(img => img.url);
    displayFiles.value = imagesValue.value.filter(img => img.type === 'file').map(img => img);
    emit('update:images', imagesValue.value);
    imgLoading.value = false;
    files.value.length = 0;
    MessagePlugin.success(accept.value === 'image/*' ? '图片上传成功！' : '附件上传成功！');
    return {
      status: 'success',
      response: data || {}
    };
  } catch (err: any) {
    imgLoading.value = false;
    MessagePlugin.error(`上传失败！${err?.msg || err}`);
    throw err;
  }
};

const requestMethod = async (file: any) => {
  return new Promise(async (resolve, reject) => {
    try {
      const result = await uploadImage(file?.raw);
      resolve(result);
    } catch (err: any) {
      reject({ status: 'fail', response: err });
    }
  });
};

// 处理粘贴事件（支持图片和文件）
const handlePaste = async (event: ClipboardEvent) => {
  // 如果正在上传或已禁用，不处理粘贴
  if (imgLoading.value || props.hasTaskId || props.isRunning) {
    return;
  }

  const clipboardData = event.clipboardData;
  if (!clipboardData) return;
  const items = clipboardData.items;
  if (!items || items.length === 0) return;

  let handled = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    // 处理图片粘贴
    if (item.type.indexOf('image') !== -1) {
      // 检查是否超过最大数量（按图片计数）
      if (imagesValue.value.filter(img => img.type === 'image').length >= 5) {
        MessagePlugin.warning('最多只能上传5张图片');
        break;
      }
      event.preventDefault();
      const blob = item.getAsFile();
      if (!blob) continue;
      const timestamp = Date.now();
      const fileName = `粘贴图片_${timestamp}.png`;
      const file = new File([blob], fileName, { type: blob.type || 'image/png' });
      try {
        accept.value = 'image/*';
        await uploadImage(file);
      } catch (err) {}
      handled = true;
      break; // 只处理第一张图片
    }

    // 处理普通文件粘贴
    if (item.kind === 'file' && item.type && item.type !== '' && item.type.indexOf('image') === -1) {
      // 只允许粘贴一个文件（可自行扩展为多文件）
      const fileObj = item.getAsFile();
      if (!fileObj) continue;

      // 不限制文件数量（如果需要限制，也可参考图片做计数）
      event.preventDefault();
      try {
        accept.value = '*';
        await uploadImage(fileObj);
      } catch (err) {}
      handled = true;
      break;
    }
  }

  // 处理通过 clipboardData.files 粘贴的文件（通常为拖放或文件粘贴，不走 .items 通道）
  if (!handled && clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      const file = clipboardData.files[i];

      // 处理图片数量限制
      if (file.type.indexOf('image') !== -1) {
        if (imagesValue.value.filter(img => img.type === 'image').length >= 5) {
          MessagePlugin.warning('最多只能上传5张图片');
          break;
        }
        accept.value = 'image/*';
      } else {
        accept.value = '*';
      }
      event.preventDefault();
      try {
        await uploadImage(file);
      } catch (err) {}
      break; // 这里只处理一个
    }
  }
};



defineExpose({
  refDatePicker,
});
</script>

<style scoped lang="less">
.monitor-chart-footer,
.monitor-chart-top {
  display: flex;
  flex-direction: column;
  gap: 16px;
  z-index: 100;
  border-radius: 0 0 8px 8px;
  .search-form {
    width: 100%;
    display: flex;
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .search-box {
    width: 100%;
    padding: 2px;
    background: linear-gradient(90deg, #5554ce, #b077c0);
    border-radius: 8px;
    &-content {
      width: 100%;
      padding: 7px 8px;
      background: #fff;
      border-radius: 6px;
      &-btn {
        width: 100%;
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        padding: 4px 8px;
        gap: 8px;
      }
    }
  }
}

.monitor-chart-footer {
  position: fixed;
  width: 508px;
  padding: 0 16px 16px;
  bottom: 16px;
}

.monitor-chart-top {
  position: relative;
  width: 468px;
  padding: 40px 0 0;
}

.image-preview-list {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  position: relative;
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
  }
  .close-icon {
    position: absolute;
    top: -8px;
    right: -8px;
    cursor: pointer;
    z-index: 10000;
  }
}

.image-preview-item {
  position: relative;
  width: 48px;
  height: 48px;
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

