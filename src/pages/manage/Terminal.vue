<template>
  <!-- 远程终端：会话式 shell（行级输入/输出轮询）。支持 cd/export 等会话内状态，
       不支持 vim/top 等全屏交互程序；批量脚本执行请使用「命令助手」。 -->
  <div class="page-container term-page">
    <h3 class="term-intro">
      远程终端在目标主机上维护一个持久 shell 会话：输入一行命令回车执行，输出实时回显（轮询间隔约 0.5 秒）。
      会话式终端不支持 vim/top 等全屏交互程序；批量脚本请使用「命令助手」。
    </h3>

    <div class="term-toolbar">
      <t-select v-model="agentId" filterable clearable placeholder="选择主机（当前部门）" style="width: 320px" :disabled="connected">
        <t-option
          v-for="agent in agents"
          :key="agent.id"
          :value="agent.id"
          :label="`${agent.hostname || agent.ip}（${agent.ip}）${agent.online === 'online' ? ' · 在线' : ' · 离线'}`"
        />
      </t-select>
      <t-button v-if="!connected" theme="primary" :loading="connecting" :disabled="!agentId" @click="connect">
        连接终端
      </t-button>
      <t-button v-else variant="outline" theme="danger" @click="disconnect()">断开会话</t-button>
      <t-tag v-if="session" :theme="state === 'active' ? 'success' : 'default'" light>
        {{ state === 'active' ? '会话中' : '已断开' }} · #{{ session.id }}
      </t-tag>
      <span v-if="session" class="term-hint">主机：{{ currentAgentLabel }}</span>
    </div>

    <t-alert
      theme="info"
      message="终端依赖节点 agent 开启 execute_commands + enable_terminal（单机面板本机 agent 默认开启）；节点离线或未开启时不会产生输出。"
      class="term-notice"
    />

    <div class="term-screen">
      <t-loading :loading="connecting">
        <pre ref="screenRef" class="term-output">{{ outputText || placeholderText }}</pre>
      </t-loading>
    </div>

    <div class="term-input-row">
      <t-input
        v-model="commandInput"
        :disabled="!connected || state !== 'active'"
        :placeholder="state === 'active' ? '输入命令后回车执行（↑/↓ 可翻阅本次历史）' : '未连接'"
        @enter="sendLine"
        @keydown="onKeydown"
      />
      <t-button theme="primary" :disabled="!connected || state !== 'active'" @click="sendLine">发送</t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { notifyError } from '@/manage/notify';
import { useProjectScope } from '@/manage/projectScope';
import { manageApi, terminalApi, type Agent, type TerminalSession } from '@/manage/api';

const MAX_SCREEN_CHARS = 200000;

const route = useRoute();
const { projectId, bindScope } = useProjectScope();
const agents = ref<Agent[]>([]);
const agentId = ref<number | undefined>(undefined);
const connecting = ref(false);
const session = ref<TerminalSession | null>(null);
const state = ref('');
const outputText = ref('');
const commandInput = ref('');
const screenRef = ref<HTMLElement | null>(null);
const history = ref<string[]>([]);
const historyIndex = ref(-1);

let lastOutputId = 0;
let pollTimer: number | undefined;
let polling = false;

const connected = computed(() => !!session.value);
const placeholderText = computed(() =>
  session.value ? '已连接，等待输出…' : '请选择主机并点击「连接终端」',
);
const currentAgentLabel = computed(() => {
  const hit = agents.value.find((item) => item.id === session.value?.agent_id);
  return hit ? `${hit.hostname || hit.ip}（${hit.ip}）` : String(session.value?.agent_id || '');
});

async function loadAgents() {
  try {
    const data = await manageApi.listAgents({ page: 1, page_size: 200 });
    agents.value = (data.list || []).filter((item) => item.project_id === projectId.value);
  } catch (error: unknown) {
    notifyError(error, '加载节点失败');
  }
}

function appendOutput(text: string) {
  if (!text) return;
  let next = outputText.value + text;
  if (next.length > MAX_SCREEN_CHARS) next = next.slice(next.length - MAX_SCREEN_CHARS);
  outputText.value = next;
  nextTick(() => {
    const el = screenRef.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

function stopPolling() {
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

async function pollOnce() {
  const current = session.value;
  if (!current || polling) return;
  polling = true;
  try {
    const data = await terminalApi.output(current.id, lastOutputId);
    for (const chunk of data.list || []) {
      appendOutput(chunk.data);
      lastOutputId = Math.max(lastOutputId, chunk.id);
    }
    if (data.state) state.value = data.state;
    if (data.state === 'closed') {
      stopPolling();
      appendOutput('\n[会话已结束]\n');
    }
  } catch (error: unknown) {
    stopPolling();
    notifyError(error, '拉取终端输出失败');
  } finally {
    polling = false;
  }
}

function startPolling() {
  stopPolling();
  pollTimer = window.setInterval(pollOnce, 500);
}

async function connect() {
  if (!agentId.value) return;
  connecting.value = true;
  try {
    const data = await terminalApi.createSession(agentId.value);
    session.value = data.session;
    state.value = data.session.state;
    lastOutputId = 0;
    outputText.value = '';
    history.value = [];
    historyIndex.value = -1;
    appendOutput(`[已连接 ${currentAgentLabel.value} · 会话 #${data.session.id}]\n`);
    await pollOnce();
    startPolling();
  } catch (error: unknown) {
    notifyError(error, '创建终端会话失败');
  } finally {
    connecting.value = false;
  }
}

async function disconnect(silent = false) {
  const current = session.value;
  stopPolling();
  session.value = null;
  state.value = '';
  if (current) {
    try {
      await terminalApi.close(current.id);
      if (!silent) MessagePlugin.success('终端会话已断开');
    } catch (error: unknown) {
      if (!silent) notifyError(error, '关闭终端会话失败');
    }
  }
}

async function sendLine() {
  const current = session.value;
  if (!current || state.value !== 'active') return;
  const line = commandInput.value;
  if (line.length > 4000) {
    MessagePlugin.warning('单行输入不能超过 4000 字符');
    return;
  }
  commandInput.value = '';
  if (line.trim()) {
    history.value.push(line);
    if (history.value.length > 100) history.value.shift();
  }
  historyIndex.value = -1;
  // shell 非 TTY 不回显输入：本地回显提示符行，便于阅读。
  appendOutput(`$ ${line}\n`);
  try {
    await terminalApi.input(current.id, `${line}\n`);
    pollOnce();
  } catch (error: unknown) {
    notifyError(error, '发送终端输入失败');
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowUp') {
    if (!history.value.length) return;
    event.preventDefault();
    if (historyIndex.value < 0) historyIndex.value = history.value.length;
    historyIndex.value = Math.max(0, historyIndex.value - 1);
    commandInput.value = history.value[historyIndex.value] || '';
  } else if (event.key === 'ArrowDown') {
    if (historyIndex.value < 0) return;
    event.preventDefault();
    historyIndex.value += 1;
    if (historyIndex.value >= history.value.length) {
      historyIndex.value = -1;
      commandInput.value = '';
    } else {
      commandInput.value = history.value[historyIndex.value] || '';
    }
  }
}

onMounted(async () => {
  try {
    await bindScope();
    await loadAgents();
    // 主机列表「远程终端」入口带 query.agent_id：若在当前部门内则预选主机。
    const preset = Number(route.query.agent_id || 0);
    if (preset && agents.value.some((item) => item.id === preset)) {
      agentId.value = preset;
    }
  } catch (error: unknown) {
    notifyError(error, '初始化失败');
  }
});

onUnmounted(() => {
  disconnect(true);
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.term-page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 64px);
  padding: 24px 32px;
}

.term-intro {
  margin: 0 0 12px;
  color: var(--td-text-color-secondary);
  font-size: 14px;
  font-weight: 400;
}

.term-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 10px;
}

.term-hint {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.term-notice {
  margin-bottom: 10px;
}

.term-screen {
  flex: 1;
  min-height: 240px;
  overflow: hidden;
  background: #0d1117;
  border-radius: 8px;
}

.term-output {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 240px;
  margin: 0;
  padding: 14px 16px;
  overflow: auto;
  color: #e6edf3;
  font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-all;
}

.term-input-row {
  display: flex;
  gap: 10px;
  margin-top: 10px;
}
</style>
