<template>
  <t-card :bordered="false" title="AI 智能助手">
    <template #actions>
      <t-select v-model="projectId" style="width: 200px" placeholder="项目（可选）" clearable>
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="loadSessions">刷新</t-button>
      <t-button variant="outline" :disabled="!currentId" @click="showSummary">会话摘要</t-button>
      <t-button theme="primary" @click="newSession">新会话</t-button>
    </template>

    <t-alert v-if="!configured" theme="warning" message="AI 未配置：设置 AI_BASE_URL / AI_API_KEY / AI_MODEL 后启用。" />

    <div class="ai-layout">
      <aside class="ai-sessions">
        <t-input v-model="sessionKeyword" placeholder="搜索会话" clearable size="small" @enter="searchSessions" @clear="loadSessions" />
        <t-empty v-if="sessions.length === 0" title="暂无会话" />
        <div
          v-for="session in sessions"
          :key="session.id"
          class="ai-session"
          :class="{ active: session.id === currentId }"
          @click="openSession(session.id)"
        >
          <span class="ai-session-title">{{ session.title }}</span>
          <t-button variant="text" size="small" theme="danger" @click.stop="removeSession(session.id)">删除</t-button>
        </div>
      </aside>

      <section class="ai-chat">
        <div ref="messagesRef" class="ai-messages">
          <t-empty v-if="messages.length === 0" title="输入问题开始对话" />
          <div v-if="messages.length === 0 && suggestions.length" class="ai-suggestions">
            <t-tag v-for="item in suggestions" :key="item" variant="light" @click="useSuggestion(item)">
              {{ item }}
            </t-tag>
          </div>
          <div v-for="(message, index) in messages" :key="index" class="ai-message" :class="message.role">
            <div class="ai-role">{{ message.role === 'user' ? '我' : 'AI' }}</div>
            <pre v-if="message.role === 'user'" class="ai-content">{{ message.content }}</pre>
            <MarkdownRenderer v-else :content="message.content" />
            <div v-if="message.attachments?.length" class="ai-attachment-list">
              <t-tag v-for="attachment in message.attachments" :key="attachment.id" variant="outline"
                @click="downloadAttachment(attachment)">
                {{ attachment.filename }}（{{ formatSize(attachment.size) }}）
              </t-tag>
            </div>
          </div>
          <div v-if="streamingText" class="ai-message assistant">
            <div class="ai-role">AI</div>
            <MarkdownRenderer :content="streamingText" />
          </div>
        </div>
        <div class="ai-input">
          <div v-if="pendingAttachments.length" class="ai-attachment-list">
            <t-tag v-for="attachment in pendingAttachments" :key="attachment.id" closable variant="light"
              @close="removeAttachment(attachment)">
              {{ attachment.filename }}（{{ formatSize(attachment.size) }}）
            </t-tag>
          </div>
          <t-textarea v-model="input" :autosize="{ minRows: 2, maxRows: 6 }" placeholder="描述问题，可附加日志/配置文件；Ctrl/⌘+Enter 发送" @keydown="onKeydown" />
          <div class="ai-input-actions">
            <input ref="fileInput" type="file" multiple hidden @change="uploadFiles" />
            <t-button variant="outline" :loading="uploading" @click="triggerUpload">添加附件</t-button>
            <span class="ai-input-tip">单个附件 ≤ 20 MiB，单条消息最多 5 个；文本类内容会注入模型上下文。</span>
            <t-button v-if="streaming" theme="danger" variant="outline" @click="cancelStream">停止</t-button>
            <t-button v-else theme="primary" :disabled="!configured || !input.trim()" @click="send">发送</t-button>
          </div>
        </div>
      </section>
    </div>

    <t-dialog v-model:visible="summaryVisible" header="会话摘要" :footer="false" width="560px">
      <t-descriptions :column="1" bordered size="small">
        <t-descriptions-item label="会话">{{ summaryData?.session?.title || '-' }}</t-descriptions-item>
        <t-descriptions-item label="消息数">{{ summaryData?.message_count ?? 0 }}</t-descriptions-item>
        <t-descriptions-item label="最后一条">
          <pre class="ai-summary-text">{{ summaryData?.last_message || '-' }}</pre>
        </t-descriptions-item>
      </t-descriptions>
    </t-dialog>
  </t-card>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  manageApi,
  aiApi,
  type AIAttachment,
  type AIMessage,
  type AISession,
  type Project,
} from '@/manage/api';
import MarkdownRenderer from '@/pages/ai/components/MarkdownRenderer.vue';

const projects = ref<Project[]>([]);
const projectId = ref<number>(0);
const configured = ref(true);
const loading = ref(false);
const sessions = ref<AISession[]>([]);
const currentId = ref(0);
const messages = ref<AIMessage[]>([]);
const input = ref('');
const streaming = ref(false);
const streamingText = ref('');
const sessionKeyword = ref('');
const messagesRef = ref<HTMLElement | null>(null);
const pendingAttachments = ref<AIAttachment[]>([]);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const maxAttachments = 5;
const maxAttachmentBytes = 20 * 1024 * 1024;
const suggestions = ref<string[]>([]);
const summaryVisible = ref(false);
const summaryData = ref<{ session?: AISession; message_count?: number; last_message?: string } | null>(null);

async function loadConfig() {
  try {
    const data = await aiApi.config();
    configured.value = data.configured;
  } catch {
    configured.value = false;
  }
}
async function loadSessions() {
  loading.value = true;
  try {
    const data = await aiApi.listSessions();
    sessions.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载会话失败');
  } finally {
    loading.value = false;
  }
}
async function searchSessions() {
  if (!sessionKeyword.value.trim()) {
    await loadSessions();
    return;
  }
  try {
    const data = await aiApi.searchSessions(sessionKeyword.value.trim());
    sessions.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '搜索失败');
  }
}
async function cancelStream() {
  if (!currentId.value) return;
  try {
    await aiApi.cancelSession(currentId.value);
    MessagePlugin.success('已请求停止');
  } catch (error: any) {
    MessagePlugin.error(error?.message || '取消失败');
  }
}

async function newSession() {
  try {
    const data = await aiApi.createSession({ project_id: projectId.value || undefined, title: '新会话' });
    sessions.value.unshift(data.session);
    await openSession(data.session.id);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '创建会话失败');
  }
}
async function openSession(id: number) {
  currentId.value = id;
  try {
    const [data, attachmentData] = await Promise.all([
      aiApi.getSession(id),
      aiApi.listAttachments(id),
    ]);
    messages.value = data.messages || [];
    pendingAttachments.value = (attachmentData.list || []).filter((item) => item.message_id === 0);
    await scrollBottom();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载会话失败');
  }
}

function formatSize(size: number) {
  if (!size) return '0 B';
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  if (size >= 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${size} B`;
}

function triggerUpload() {
  fileInput.value?.click();
}

async function uploadFiles(event: Event) {
  const inputEl = event.target as HTMLInputElement;
  const files = Array.from(inputEl.files || []);
  inputEl.value = '';
  if (files.length === 0) return;
  if (pendingAttachments.value.length + files.length > maxAttachments) {
    MessagePlugin.warning(`单条消息最多 ${maxAttachments} 个附件`);
    return;
  }
  uploading.value = true;
  try {
    if (!currentId.value) {
      const data = await aiApi.createSession({
        project_id: projectId.value || undefined,
        title: files[0]?.name || '附件会话',
      });
      sessions.value.unshift(data.session);
      currentId.value = data.session.id;
      messages.value = [];
      pendingAttachments.value = [];
    }
    for (const file of files) {
      if (file.size > maxAttachmentBytes) {
        MessagePlugin.warning(`${file.name} 超过 20 MiB，已跳过`);
        continue;
      }
      const data = await aiApi.uploadAttachment(currentId.value, file);
      pendingAttachments.value.push(data.attachment);
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '上传附件失败');
  } finally {
    uploading.value = false;
  }
}

async function removeAttachment(attachment: AIAttachment) {
  try {
    await aiApi.deleteAttachment(attachment.id);
    pendingAttachments.value = pendingAttachments.value.filter((item) => item.id !== attachment.id);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除附件失败');
  }
}

async function downloadAttachment(attachment: AIAttachment) {
  try {
    const blob = await aiApi.downloadAttachment(attachment.id);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下载附件失败');
  }
}
async function removeSession(id: number) {
  try {
    await aiApi.deleteSession(id);
    sessions.value = sessions.value.filter((item) => item.id !== id);
    if (currentId.value === id) {
      currentId.value = 0;
      messages.value = [];
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}
async function scrollBottom() {
  await nextTick();
  if (messagesRef.value) {
    messagesRef.value.scrollTop = messagesRef.value.scrollHeight;
  }
}
function onKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    send();
  }
}
async function send() {
  const text = input.value.trim();
  if (!text || streaming.value) return;
  if (!currentId.value) {
    try {
      const data = await aiApi.createSession({ project_id: projectId.value || undefined, title: text.slice(0, 40) });
      sessions.value.unshift(data.session);
      currentId.value = data.session.id;
      messages.value = [];
    } catch (error: any) {
      MessagePlugin.error(error?.message || '创建会话失败');
      return;
    }
  }
  const attachmentIDs = pendingAttachments.value.map((item) => item.id);
  const attachmentSnapshots = pendingAttachments.value.slice();
  messages.value.push({
    id: 0,
    role: 'user',
    content: text,
    created_at: Math.floor(Date.now() / 1000),
    attachments: attachmentSnapshots,
  });
  input.value = '';
  streaming.value = true;
  streamingText.value = '';
  let assistant = '';
  try {
    await aiApi.chatStream(
      {
        session_id: currentId.value,
        project_id: projectId.value || undefined,
        message: text,
        attachment_ids: attachmentIDs.length ? attachmentIDs : undefined,
      },
      {
        onSession: (id) => {
          currentId.value = id;
        },
        onDelta: (delta) => {
          assistant += delta;
          streamingText.value = assistant;
          scrollBottom();
        },
        onError: (message) => MessagePlugin.error(message),
      },
    );
    if (assistant) {
      messages.value.push({ id: 0, role: 'assistant', content: assistant, created_at: Math.floor(Date.now() / 1000) });
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '发送失败');
  } finally {
    streaming.value = false;
    streamingText.value = '';
    pendingAttachments.value = [];
    if (currentId.value) {
      try {
        const data = await aiApi.getSession(currentId.value);
        messages.value = data.messages || [];
      } catch {
        // 重新加载失败时保留本地消息，避免界面清空。
      }
    }
    await scrollBottom();
  }
}

async function loadSuggestions() {
  try {
    const data = await aiApi.suggestions();
    suggestions.value = data.list || [];
  } catch {
    suggestions.value = [];
  }
}
function useSuggestion(text: string) {
  input.value = text;
}
async function showSummary() {
  if (!currentId.value) return;
  try {
    summaryData.value = await aiApi.summary(currentId.value);
    summaryVisible.value = true;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载摘要失败');
  }
}

onMounted(async () => {
  try {
    const data = await manageApi.listProjects({ page: 1, page_size: 100 });
    projects.value = data.list || [];
    await Promise.all([loadConfig(), loadSessions(), loadSuggestions()]);
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});
</script>

<style scoped>
.ai-layout {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 16px;
  min-height: 520px;
  margin-top: 16px;
}
.ai-sessions {
  border: 1px solid #ececec;
  border-radius: 6px;
  padding: 8px;
  overflow: auto;
  max-height: 620px;
}
.ai-session {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 4px;
  cursor: pointer;
  gap: 8px;
}
.ai-session:hover,
.ai-session.active {
  background: #f2f3ff;
  color: #0052d9;
}
.ai-session-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-chat {
  display: flex;
  flex-direction: column;
  border: 1px solid #ececec;
  border-radius: 6px;
  min-height: 620px;
}
.ai-messages {
  flex: 1;
  overflow: auto;
  padding: 16px;
  max-height: 520px;
}
.ai-message {
  margin-bottom: 14px;
}
.ai-message .ai-role {
  font-size: 12px;
  color: #999;
  margin-bottom: 4px;
}
.ai-content {
  margin: 0;
  padding: 10px 12px;
  background: #f7f8fa;
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
}
.ai-message.user .ai-content {
  background: #e8f3ff;
}
.ai-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 0;
}
.ai-summary-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  max-height: 320px;
  overflow: auto;
}
.ai-input {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid #ececec;
}
.ai-input :deep(textarea) {
  min-height: 60px;
}
.ai-attachment-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.ai-attachment-list :deep(.t-tag) {
  cursor: pointer;
}
.ai-input-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.ai-input-tip {
  margin-right: auto;
  color: #8a8a8a;
  font-size: 12px;
}
</style>