<template>
  <!-- 远程终端：会话式 shell（行级输入/输出轮询）。支持 cd/export 等会话内状态，
       不支持 vim/top 等全屏交互程序；批量脚本执行请使用「命令助手」。 -->
  <div class="page-container term-page">
    <h3 class="term-intro">
      远程终端在目标主机上维护一个持久 shell 会话：输入一行命令回车执行，输出实时回显（空闲时约 2 秒刷新一次）。
      会话式终端不支持 vim/top 等全屏交互程序；批量脚本请使用「命令助手」。
    </h3>

    <div class="term-toolbar">
      <el-select v-model="agentId" filterable clearable placeholder="选择主机（当前部门）" style="width: 320px" :disabled="connected">
        <el-option
          v-for="agent in agents"
          :key="agent.id"
          :value="agent.id"
          :label="`${agent.hostname || agent.ip}（${agent.ip}）${agent.online === 'online' ? ' · 在线' : ' · 离线'}`"/>
      </el-select>
      <el-tooltip v-if="!connected" :content="agentId ? '建立到目标主机的终端会话' : '请先选择目标主机'" :disabled="!!agentId">
        <span>
          <el-button type="primary" :loading="connecting" :disabled="!agentId" @click="connect">
            连接终端
          </el-button>
        </span>
      </el-tooltip>
      <el-button v-else plain type="danger" @click="disconnect()">断开会话</el-button>
      <el-tag v-if="session" :type="state === 'active' ? 'success' : 'info'" light>
        {{ state === 'active' ? '会话中' : '已断开' }} · #{{ session.id }}
      </el-tag>
      <span v-if="session" class="term-hint">主机：{{ currentAgentLabel }}</span>
    </div>

    <el-alert
      type="info"
      title="终端依赖节点 agent 开启命令执行与远程终端能力（execute_commands + enable_terminal，单机面板本机 agent 默认开启）；节点离线或未开启时不会产生输出。"
      class="term-notice"/>

    <div class="term-screen">
      <div v-loading="connecting">
        <pre ref="screenRef" class="term-output"></pre>
        <div v-if="!hasOutput" class="term-placeholder">{{ placeholderText }}</div>
        <div v-if="connectionNotice" class="term-reconnect">{{ connectionNotice }}</div>
      </div>
    </div>

    <div class="term-input-row">
      <el-input
        v-model="commandInput"
        :disabled="!connected || state !== 'active'"
        :placeholder="state === 'active' ? '输入命令后回车执行（↑/↓ 可翻阅本次历史）' : '未连接'"
        @enter="sendLine"
        @keydown="onKeydown"/>
      <el-button type="primary" :disabled="!connected || state !== 'active'" @click="sendLine">发送</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage as MessagePlugin } from 'element-plus';
import { notifyError } from '@/manage/notify';
import { useProjectScope } from '@/manage/projectScope';
import { usePolling } from '@/manage/usePolling';
import { manageApi, terminalApi, type Agent, type TerminalSession } from '@/manage/api';
import { fetchAllPages } from '@/manage/fetchAll';

defineOptions({ name: 'ManageTerminal' });

// 可见缓冲上限（字符）：输出按片段拆成独立文本节点，只保留最近片段，
// 避免单节点 20 万字符的整块重建（issue #23）。
const MAX_SCREEN_CHARS = 24000;
const TERMINAL_POLL_ACTIVE_MS = 500; // 有新输出时的轮询间隔
const TERMINAL_POLL_IDLE_MS = 2000; // 连续空轮询后的间隔（空闲降频）
const TERMINAL_POLL_IDLE_ROUNDS = 8; // 连续 8 轮（约 4s）无输出后降频
// 服务端 wait_ms 长轮询尚未上线；就绪后把该常量改为 >0 即启用（terminalApi.output 自动带参）。
// 输出长轮询（manage-service#95 子项 6：服务端 output 已支持 wait_ms，
// 终端长轮询开关 TERMINAL_LONG_POLL_ENABLED 打开时挂起等待新输出/关闭）。
const TERMINAL_WAIT_MS = 20000;
// 连续失败上限：超过后停止自动重试，提示用户检查网络（1s 起步指数退避至 30s）。
const TERMINAL_MAX_FAILURES = 12;

const route = useRoute();
const { projectId, bindScope } = useProjectScope();
const agents = ref<Agent[]>([]);
const agentId = ref<number | undefined>(undefined);
const connecting = ref(false);
const session = ref<TerminalSession | null>(null);
const state = ref('');
const hasOutput = ref(false);
const commandInput = ref('');
const screenRef = ref<HTMLElement | null>(null);
const history = ref<string[]>([]);
const historyIndex = ref(-1);

let lastOutputId = 0;
// 与 pre 内文本节点一一对应的片段列表，用于按片段裁剪可见缓冲
const outputChunks: string[] = [];
let totalChars = 0;
let scrollRafId: number | undefined;
let idleRounds = 0;

const connected = computed(() => !!session.value);
const placeholderText = computed(() =>
  session.value ? '已连接，等待输出…' : '请选择主机并点击「连接终端」',
);
const currentAgentLabel = computed(() => {
  const hit = agents.value.find((item) => item.id === session.value?.agent_id);
  return hit ? `${hit.hostname || hit.ip}（${hit.ip}）` : String(session.value?.agent_id || '');
});
function scheduleScreenScroll() {
  // rAF 合并同一帧内的多次滚动，避免逐片段同步布局
  if (scrollRafId !== undefined) return;
  scrollRafId = window.requestAnimationFrame(() => {
    scrollRafId = undefined;
    const el = screenRef.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

function appendOutput(text: string) {
  if (!text) return;
  const el = screenRef.value;
  outputChunks.push(text);
  totalChars += text.length;
  if (el) {
    el.appendChild(document.createTextNode(text));
    // 超出可见上限时从头丢弃片段，节点与 outputChunks 保持一一对应
    while (totalChars > MAX_SCREEN_CHARS && outputChunks.length > 1 && el.firstChild) {
      totalChars -= outputChunks.shift()!.length;
      el.removeChild(el.firstChild);
    }
    scheduleScreenScroll();
  }
  hasOutput.value = true;
}

function clearScreen() {
  outputChunks.length = 0;
  totalChars = 0;
  hasOutput.value = false;
  if (screenRef.value) screenRef.value.textContent = '';
}

// 输出轮询体：返回 false 让 usePolling 停止（会话关闭 / 已断开）。
// 失败时直接抛给 usePolling：指数退避重试并显示重连提示，而不是像旧版一样一次失败永久停轮询。
async function pollSession() {
  const current = session.value;
  if (!current) return false;
  const data = await terminalApi.output(
    current.id,
    lastOutputId,
    TERMINAL_WAIT_MS > 0 ? TERMINAL_WAIT_MS : undefined,
  );
  const chunks = data.list || [];
  chunks.forEach((chunk) => {
    appendOutput(chunk.data);
    lastOutputId = Math.max(lastOutputId, chunk.id);
  });
  if (data.state) state.value = data.state;
  if (data.state === 'closed') {
    appendOutput('\n[会话已结束]\n');
    return false;
  }
  // 自适应间隔：有输出保持 500ms；连续空轮询降到 2s（隐藏标签页由 usePolling 暂停）
  idleRounds = chunks.length ? 0 : idleRounds + 1;
}

const outputPoller = usePolling(pollSession, {
  interval: () => (idleRounds >= TERMINAL_POLL_IDLE_ROUNDS ? TERMINAL_POLL_IDLE_MS : TERMINAL_POLL_ACTIVE_MS),
  backoffBase: 1000,
  backoffMax: 30000,
  maxFailures: TERMINAL_MAX_FAILURES,
});

watch(outputPoller.exhausted, (exhausted) => {
  if (exhausted) MessagePlugin.error('终端输出连续拉取失败，已停止自动刷新');
});

const connectionNotice = computed(() => {
  if (outputPoller.exhausted.value) return '连接中断：多次重试失败，已停止自动刷新，请检查网络后重新连接';
  if (outputPoller.retrying.value) return `连接中断，正在重试（第 ${outputPoller.failures.value} 次）…`;
  return '';
});

async function loadAgents() {
  try {
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const result = await fetchAllPages<Agent>((page, pageSize) =>
      manageApi.listAgents({ page, page_size: pageSize }),
    );
    agents.value = result.items.filter((item) => item.project_id === projectId.value);
    if (result.capped) MessagePlugin.warning(`节点超过 ${result.items.length} 台，主机下拉仅显示前 ${result.items.length} 台`);
  } catch (error: unknown) {
    notifyError(error, '加载节点失败');
  }
}

async function connect() {
  if (!agentId.value) return;
  connecting.value = true;
  try {
    const data = await terminalApi.createSession(agentId.value);
    session.value = data.session;
    state.value = data.session.state;
    lastOutputId = 0;
    idleRounds = 0;
    clearScreen();
    history.value = [];
    historyIndex.value = -1;
    appendOutput(`[已连接 ${currentAgentLabel.value} · 会话 #${data.session.id}]\n`);
    outputPoller.start();
  } catch (error: unknown) {
    notifyError(error, '创建终端会话失败');
  } finally {
    connecting.value = false;
  }
}

async function disconnect(silent = false) {
  const current = session.value;
  outputPoller.stop();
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
    outputPoller.pollNow();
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
  position: relative;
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

.term-placeholder {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 14px 16px;
  color: #8b949e;
  font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.55;
  pointer-events: none;
}

.term-reconnect {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  padding: 5px 16px;
  color: #f0b72f;
  font-size: 12px;
  background: rgba(210, 153, 34, 18%);
}

.term-input-row {
  display: flex;
  gap: 10px;
  margin-top: 10px;
}
</style>
