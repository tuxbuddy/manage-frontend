<template>
  <t-card :bordered="false" title="AI 智能助手">
    <template #actions>
      <t-select v-model="projectId" style="width: 200px" placeholder="项目（可选）" clearable>
        <t-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name" />
      </t-select>
      <t-button variant="outline" :loading="loading" @click="loadSessions">刷新</t-button>
      <t-button theme="primary" @click="newSession">新会话</t-button>
    </template>

    <t-alert v-if="!configured" theme="warning" message="AI 未配置：设置 AI_BASE_URL / AI_API_KEY / AI_MODEL 后启用；也可通过 LEGACY_AI_URL 使用旧服务。" />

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
          <div v-for="(message, index) in messages" :key="index" class="ai-message" :class="message.role">
            <div class="ai-role">{{ message.role === 'user' ? '我' : 'AI' }}</div>
            <pre class="ai-content">{{ message.content }}</pre>
          </div>
          <div v-if="streamingText" class="ai-message assistant">
            <div class="ai-role">AI</div>
            <pre class="ai-content">{{ streamingText }}</pre>
          </div>
        </div>
        <div class="ai-input">
          <t-textarea v-model="input" :autosize="{ minRows: 2, maxRows: 6 }" placeholder="描述问题；Ctrl/⌘+Enter 发送" @keydown="onKeydown" />
          <t-button v-if="streaming" theme="danger" variant="outline" @click="cancelStream">停止</t-button>
          <t-button v-else theme="primary" :disabled="!configured || !input.trim()" @click="send">发送</t-button>
        </div>
      </section>
    </div>
  </t-card>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { manageApi, aiApi, type AIMessage, type AISession, type Project } from '@/manage/api';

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
    const data = await aiApi.getSession(id);
    messages.value = data.messages || [];
    await scrollBottom();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载会话失败');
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
  messages.value.push({ id: 0, role: 'user', content: text, created_at: Math.floor(Date.now() / 1000) });
  input.value = '';
  streaming.value = true;
  streamingText.value = '';
  let assistant = '';
  try {
    await aiApi.chatStream(
      { session_id: currentId.value, project_id: projectId.value || undefined, message: text },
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
    await scrollBottom();
  }
}

onMounted(async () => {
  try {
    const data = await manageApi.listProjects({ page: 1, page_size: 100 });
    projects.value = data.list || [];
    await Promise.all([loadConfig(), loadSessions()]);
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
.ai-input {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid #ececec;
}
.ai-input :deep(textarea) {
  min-height: 60px;
}
</style>