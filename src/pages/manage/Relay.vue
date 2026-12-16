<template>
  <div class="page-container">
    <ToolBox>
      <template #left>
        <span class="relay-title">中继管理</span>
        <t-button variant="outline" :loading="loading" @click="load">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
        <t-button theme="primary" @click="openCreate">
          <template #icon><t-icon name="add" /></template>
          新建中继节点
        </t-button>
      </template>
    </ToolBox>

    <t-alert theme="info">
      通用多跳中继：A 无法直达 D 时按层级前缀逐跳转发（A → B → C → D）。每跳 mTLS + yamux
      多路复用隧道，按节点前缀路由；节点配置默认关闭，保存后点「下发」写入 agent 的 relay
      插件清单并重启生效（需主机 agent 已分发 relay 插件清单并开启
      control_plane.allow_plugin_management）。
    </t-alert>

    <div class="relay-stats">
      <div class="relay-stat">
        <div class="relay-stat__label">节点总数</div>
        <div class="relay-stat__num">{{ rows.length }}</div>
      </div>
      <div class="relay-stat">
        <div class="relay-stat__label">已启用</div>
        <div class="relay-stat__num ok">{{ enabledCount }}</div>
      </div>
      <div class="relay-stat">
        <div class="relay-stat__label">运行中</div>
        <div class="relay-stat__num ok">{{ runningCount }}</div>
      </div>
      <div class="relay-stat">
        <div class="relay-stat__label">待下发</div>
        <div class="relay-stat__num" :class="{ bad: pendingCount > 0 }">{{ pendingCount }}</div>
      </div>
    </div>

    <SearchBox :show-query="false">
      <t-form-item label="状态">
        <t-select v-model="statusFilter" clearable :options="statusOptions" style="width: 160px" />
      </t-form-item>
      <t-form-item label="关键字">
        <t-input v-model="keyword" clearable placeholder="名称 / node_id / 主机" style="width: 240px" />
      </t-form-item>
    </SearchBox>

    <t-loading :loading="loading" size="small">
      <t-empty
        v-if="!loading && filtered.length === 0"
        title="暂无中继节点，点击「新建中继节点」开始配置"
      />
      <t-table v-else row-key="id" size="small" :data="filtered" :columns="columns" stripe hover>
        <template #name="{ row }">
          <div class="relay-name">{{ row.name }}</div>
          <code class="relay-muted">{{ row.node_id }}</code>
        </template>
        <template #agent="{ row }">
          <div>{{ row.agent_hostname || '-' }}</div>
          <div class="relay-muted">{{ row.agent_ip || `主机 #${row.agent_id}` }}</div>
        </template>
        <template #links="{ row }">
          <template v-if="row.links.length">
            <t-tag
              v-for="(link, idx) in row.links"
              :key="idx"
              size="small"
              variant="light-outline"
              :theme="link.dial === 'peer' ? 'warning' : 'primary'"
              class="relay-tag"
            >
              {{ link.dial === 'peer' ? '←' : '→' }} {{ link.peer_id }}
            </t-tag>
          </template>
          <span v-else class="relay-muted">-</span>
        </template>
        <template #expose="{ row }">
          <template v-if="row.expose.length">
            <t-tag
              v-for="(item, idx) in row.expose"
              :key="idx"
              size="small"
              theme="success"
              variant="light"
              class="relay-tag"
            >
              {{ item.name }}
            </t-tag>
          </template>
          <span v-else class="relay-muted">-</span>
        </template>
        <template #status="{ row }">
          <t-tag :theme="pluginStatusTheme(row)" variant="light">{{ pluginStatusLabel(row) }}</t-tag>
        </template>
        <template #enabled="{ row }">
          <t-tag :theme="row.enabled ? 'success' : 'default'" variant="outline">
            {{ row.enabled ? '启用' : '停用' }}
          </t-tag>
        </template>
        <template #last_apply="{ row }">
          <div>{{ formatTime(row.last_applied_at, 'm') }}</div>
          <div v-if="needsApply(row)" class="relay-pending">配置已变更，待下发</div>
          <div v-else-if="row.last_apply_task_id" class="relay-muted">
            任务 #{{ row.last_apply_task_id }}
          </div>
        </template>
        <template #action="{ row }">
          <t-space size="8px" separator="|">
            <t-link theme="primary" @click="openEdit(row)">编辑</t-link>
            <t-link theme="primary" :disabled="applyingId === row.id" @click="applyNode(row)">
              {{ applyingId === row.id ? '下发中…' : '下发' }}
            </t-link>
            <t-link theme="primary" @click="previewYaml(row)">YAML</t-link>
            <t-link theme="danger" @click="onDelete(row)">删除</t-link>
          </t-space>
        </template>
      </t-table>
    </t-loading>

    <div v-if="rows.length" class="relay-topology">
      <div class="relay-topology__head">
        <span class="relay-topology__title">拓扑预览</span>
        <span class="relay-muted">按 node_id 层级缩进展示（父 → 子即请求转发方向）</span>
      </div>
      <div
        v-for="item in topology"
        :key="item.id"
        class="relay-topology__row"
        :style="{ paddingLeft: `${item.depth * 20 + 4}px` }"
      >
        <t-icon name="git-branch" class="relay-topology__icon" />
        <span class="relay-topology__node">{{ item.name }}</span>
        <code class="relay-topology__path">{{ item.node_id }}</code>
        <t-tag size="small" :theme="item.enabled ? 'success' : 'default'" variant="light">
          {{ item.enabled ? '启用' : '停用' }}
        </t-tag>
        <span class="relay-muted">{{ item.agent_hostname || item.agent_ip || `主机 #${item.agent_id}` }}</span>
        <span v-if="item.linkText" class="relay-topology__link">{{ item.linkText }}</span>
      </div>
    </div>

    <!-- 新建 / 编辑中继节点 -->
    <t-dialog
      v-model:visible="editorVisible"
      :header="editorId ? `编辑中继节点 · ${form.name || ''}` : '新建中继节点'"
      :footer="false"
      width="860px"
      :close-on-overlay-click="false"
      destroy-on-close
    >
      <t-form :data="form" label-align="top">
        <div class="relay-section-title">基础信息</div>
        <div class="relay-form-grid">
          <t-form-item label="名称" help="必填">
            <t-input v-model="form.name" placeholder="例如 华东入口中继" />
          </t-form-item>
          <t-form-item label="绑定主机" help="中继节点运行在该主机的 agent relay 插件内">
            <t-select v-model="form.agent_id" filterable placeholder="选择主机">
              <t-option
                v-for="agent in projectAgents"
                :key="agent.id"
                :value="agent.id"
                :label="`${agent.hostname || agent.ip}（${agent.ip}）`"
              />
            </t-select>
          </t-form-item>
          <t-form-item label="节点前缀 node_id" help="层级前缀决定父子关系与路由，如 /dc1/relay-b">
            <t-input v-model="form.node_id" placeholder="/dc1/relay-b" />
          </t-form-item>
          <t-form-item label="监听地址 listen" help="接受对端隧道的 host:port；可留空（仅出站场景）">
            <t-input v-model="form.listen" placeholder="0.0.0.0:9443" />
          </t-form-item>
          <t-form-item label="启用节点" help="默认关闭；开启并下发后才会监听/拨号">
            <t-switch v-model="form.enabled" />
          </t-form-item>
        </div>

        <div class="relay-section-head">
          <span class="relay-section-title">上游链路</span>
          <t-link theme="primary" @click="addLink">+ 添加链路</t-link>
        </div>
        <div v-if="!form.links.length" class="relay-empty-row">
          暂无链路；中继/端点节点通常配置一条到上级的链路（如 /dc1/relay-a）。
        </div>
        <div v-for="(link, idx) in form.links" :key="`link-${idx}`" class="relay-row">
          <t-input v-model="link.peer_id" placeholder="对端前缀 /dc1/relay-a" />
          <t-input v-model="link.addr" placeholder="对端地址 host:port" />
          <t-select v-model="link.dial" style="width: 180px">
            <t-option value="self" label="本节点出站 dial" />
            <t-option value="peer" label="对端 dial 本节点" />
          </t-select>
          <t-link theme="danger" @click="form.links.splice(idx, 1)">删除</t-link>
        </div>

        <div class="relay-section-head">
          <span class="relay-section-title">暴露服务（端点节点）</span>
          <t-link theme="primary" @click="addExpose">+ 添加服务</t-link>
        </div>
        <div v-if="!form.expose.length" class="relay-empty-row">
          端点节点在这里声明服务名 → 本地地址白名单（禁止裸地址转发）。
        </div>
        <div v-for="(item, idx) in form.expose" :key="`expose-${idx}`" class="relay-row">
          <t-input v-model="item.name" placeholder="服务名，如 http" style="width: 150px" />
          <t-input v-model="item.addr" placeholder="本地地址 127.0.0.1:18081" />
          <t-input v-model="item.allow_from_text" placeholder="允许来源前缀，逗号分隔，如 /dc1" />
          <t-link theme="danger" @click="form.expose.splice(idx, 1)">删除</t-link>
        </div>

        <div class="relay-section-head">
          <span class="relay-section-title">入口转发（入口节点）</span>
          <t-link theme="primary" @click="addIngress">+ 添加转发</t-link>
        </div>
        <div v-if="!form.ingress.length" class="relay-empty-row">
          入口节点在这里配置本地端口 → 目标节点服务的转发（A 侧访问入口端口即走多跳隧道）。
        </div>
        <div v-for="(item, idx) in form.ingress" :key="`ingress-${idx}`" class="relay-row">
          <t-input v-model="item.listen" placeholder="本地监听 127.0.0.1:18090" />
          <t-input v-model="item.target" placeholder="目标节点前缀 /dc1/relay-c/host-d" />
          <t-input v-model="item.service" placeholder="服务名 http" style="width: 150px" />
          <t-link theme="danger" @click="form.ingress.splice(idx, 1)">删除</t-link>
        </div>

        <div class="relay-section-title">限额</div>
        <div class="relay-form-grid relay-form-grid--three">
          <t-form-item label="并发 stream 上限">
            <t-input-number v-model="form.limits.max_streams" :min="1" :max="65535" theme="column" />
          </t-form-item>
          <t-form-item label="最大跳数 hop_limit">
            <t-input-number v-model="form.limits.hop_limit" :min="1" :max="64" theme="column" />
          </t-form-item>
          <t-form-item label="OPEN 超时（毫秒）">
            <t-input-number v-model="form.limits.open_timeout_ms" :min="100" :max="600000" theme="column" />
          </t-form-item>
        </div>

        <div class="relay-section-title">运行态指标（自观测）</div>
        <div class="relay-form-grid">
          <t-form-item label="指标上报" help="默认关闭；开启后经插件 SDK 周期上报 relay.* 指标序列">
            <t-switch v-model="form.telemetry.enabled" />
          </t-form-item>
          <t-form-item label="上报周期 push_interval" help="Go duration 格式，如 60s / 10s；默认 60s">
            <t-input v-model="form.telemetry.push_interval" :disabled="!form.telemetry.enabled" placeholder="60s" />
          </t-form-item>
        </div>

        <div class="relay-section-title">逐跳 TLS（mTLS）</div>
        <div class="relay-form-grid">
          <t-form-item label="CA 文件">
            <t-input v-model="form.tls.ca_file" placeholder="/etc/manage-agent/relay/ca.crt" />
          </t-form-item>
          <t-form-item label="证书文件">
            <t-input v-model="form.tls.cert_file" placeholder="/etc/manage-agent/relay/relay.crt" />
          </t-form-item>
          <t-form-item label="私钥文件">
            <t-input v-model="form.tls.key_file" placeholder="/etc/manage-agent/relay/relay.key" />
          </t-form-item>
          <t-form-item label="ServerName（可选）">
            <t-input v-model="form.tls.server_name" placeholder="缺省取对端地址主机名" />
          </t-form-item>
        </div>
        <t-alert theme="warning" class="relay-tls-tip">
          ca_file / cert_file / key_file 必须三项同时配置才启用 mTLS；全部留空表示明文传输，仅限可信内网或实验环境。
        </t-alert>

        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="editorVisible = false">取消</t-button>
            <t-button variant="outline" :loading="saving" @click="submitForm(false)">保存</t-button>
            <t-button theme="primary" :loading="saving" @click="submitForm(true)">保存并下发</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>

    <!-- 下发清单预览 -->
    <t-dialog
      v-model:visible="yamlVisible"
      :header="`下发清单预览 · ${yamlTitle}`"
      :footer="false"
      width="760px"
      :close-on-overlay-click="false"
    >
      <t-loading :loading="yamlLoading" size="small">
        <pre class="relay-yaml">{{ yamlText }}</pre>
      </t-loading>
      <div class="console-dialog-actions">
        <t-space size="10px">
          <t-button variant="outline" @click="yamlVisible = false">关闭</t-button>
          <t-button theme="primary" @click="copyYaml">复制 YAML</t-button>
        </t-space>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import { manageApi, relayApi, type Agent, type RelayNode, type RelayNodeInput } from '@/manage/api';
import { formatTime } from '@/manage/format';
import { notifyError } from '@/manage/notify';
import { useProjectScope } from '@/manage/projectScope';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

interface LinkFormRow {
  peer_id: string;
  addr: string;
  dial: string;
}
interface ExposeFormRow {
  name: string;
  addr: string;
  allow_from_text: string;
}
interface IngressFormRow {
  listen: string;
  target: string;
  service: string;
}
interface RelayForm {
  agent_id: number;
  name: string;
  node_id: string;
  enabled: boolean;
  listen: string;
  links: LinkFormRow[];
  expose: ExposeFormRow[];
  ingress: IngressFormRow[];
  limits: { max_streams: number; hop_limit: number; open_timeout_ms: number };
  tls: { ca_file: string; cert_file: string; key_file: string; server_name: string };
  telemetry: { enabled: boolean; push_interval: string };
}

const { projectId, bindScope } = useProjectScope();
const rows = ref<RelayNode[]>([]);
const agents = ref<Agent[]>([]);
const loading = ref(false);
const saving = ref(false);
const applyingId = ref(0);
const keyword = ref('');
const statusFilter = ref('');
const editorVisible = ref(false);
const editorId = ref(0);
const yamlVisible = ref(false);
const yamlLoading = ref(false);
const yamlTitle = ref('');
const yamlText = ref('');

function emptyForm(): RelayForm {
  return {
    agent_id: 0,
    name: '',
    node_id: '',
    enabled: false,
    listen: '',
    links: [],
    expose: [],
    ingress: [],
    limits: { max_streams: 1024, hop_limit: 16, open_timeout_ms: 5000 },
    tls: { ca_file: '', cert_file: '', key_file: '', server_name: '' },
    telemetry: { enabled: false, push_interval: '60s' },
  };
}
const form = reactive<RelayForm>(emptyForm());

const statusOptions = [
  { value: 'enabled', label: '已启用' },
  { value: 'disabled', label: '未启用' },
  { value: 'running', label: '运行中' },
  { value: 'pending', label: '待下发' },
];

const columns = [
  { colKey: 'name', title: '节点', width: 230 },
  { colKey: 'agent', title: '绑定主机', width: 160 },
  { colKey: 'links', title: '上游链路', width: 220 },
  { colKey: 'expose', title: '暴露服务', width: 150 },
  { colKey: 'status', title: '运行状态', width: 120 },
  { colKey: 'enabled', title: '启用', width: 80 },
  { colKey: 'last_apply', title: '最近下发', width: 170 },
  { colKey: 'action', title: '操作', width: 230 },
];

const projectAgents = computed(() =>
  agents.value.filter((agent) => !projectId.value || agent.project_id === projectId.value),
);

function needsApply(row: RelayNode): boolean {
  if (!row.last_applied_at) return true;
  return Date.parse(row.updated_at) > Date.parse(row.last_applied_at);
}

const filtered = computed(() =>
  rows.value.filter((row) => {
    if (statusFilter.value === 'enabled' && !row.enabled) return false;
    if (statusFilter.value === 'disabled' && row.enabled) return false;
    if (statusFilter.value === 'running' && !row.plugin?.running) return false;
    if (statusFilter.value === 'pending' && !needsApply(row)) return false;
    const kw = keyword.value.trim().toLowerCase();
    if (kw) {
      const text = `${row.name} ${row.node_id} ${row.agent_hostname || ''} ${row.agent_ip || ''}`.toLowerCase();
      if (!text.includes(kw)) return false;
    }
    return true;
  }),
);

const enabledCount = computed(() => rows.value.filter((row) => row.enabled).length);
const runningCount = computed(() => rows.value.filter((row) => row.plugin?.running).length);
const pendingCount = computed(() => rows.value.filter((row) => needsApply(row)).length);

const topology = computed(() =>
  [...rows.value]
    .sort((a, b) => a.node_id.localeCompare(b.node_id))
    .map((row) => ({
      ...row,
      depth: row.node_id === '/' ? 0 : Math.max(0, row.node_id.split('/').filter(Boolean).length - 1),
      linkText: (row.links || [])
        .map((link) => `${link.dial === 'peer' ? '←' : '→'} ${link.peer_id}`)
        .join('  '),
    })),
);

function pluginStatusLabel(row: RelayNode): string {
  const plugin = row.plugin;
  if (!plugin?.reported) return '未上报';
  if (plugin.running) return '运行中';
  switch (plugin.status) {
    case 'disabled':
      return '已停用';
    case 'failed':
      return '失败';
    case 'crashloop':
      return '崩溃熔断';
    case 'backoff':
      return '重启中';
    default:
      return row.enabled ? '未运行' : '已停用';
  }
}

function pluginStatusTheme(row: RelayNode): string {
  const plugin = row.plugin;
  if (!plugin?.reported) return 'default';
  if (plugin.running) return 'success';
  if (plugin.status === 'failed' || plugin.status === 'crashloop') return 'danger';
  if (plugin.status === 'backoff') return 'warning';
  return 'default';
}

async function loadAgents() {
  try {
    const data = await manageApi.listAgents({ page: 1, page_size: 500 });
    agents.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载主机列表失败');
  }
}

async function load() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await relayApi.list(projectId.value);
    rows.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载中继节点失败');
  } finally {
    loading.value = false;
  }
}

function resetForm(row?: RelayNode) {
  if (!row) {
    Object.assign(form, emptyForm());
    // 默认只有一个主机时预选，减少一步操作。
    if (projectAgents.value.length === 1) form.agent_id = projectAgents.value[0].id;
    return;
  }
  Object.assign(form, {
    agent_id: row.agent_id,
    name: row.name,
    node_id: row.node_id,
    enabled: row.enabled,
    listen: row.listen || '',
    links: (row.links || []).map((link) => ({
      peer_id: link.peer_id || '',
      addr: link.addr || '',
      dial: link.dial || 'self',
    })),
    expose: (row.expose || []).map((item) => ({
      name: item.name || '',
      addr: item.addr || '',
      allow_from_text: (item.allow_from || []).join(', '),
    })),
    ingress: (row.ingress || []).map((item) => ({
      listen: item.listen || '',
      target: item.target || '',
      service: item.service || '',
    })),
    limits: {
      max_streams: row.limits?.max_streams || 1024,
      hop_limit: row.limits?.hop_limit || 16,
      open_timeout_ms: row.limits?.open_timeout_ms || 5000,
    },
    tls: {
      ca_file: row.tls?.ca_file || '',
      cert_file: row.tls?.cert_file || '',
      key_file: row.tls?.key_file || '',
      server_name: row.tls?.server_name || '',
    },
    telemetry: {
      enabled: row.telemetry?.enabled || false,
      push_interval: row.telemetry?.push_interval || '60s',
    },
  });
}

function openCreate() {
  editorId.value = 0;
  resetForm();
  editorVisible.value = true;
}

// 主机列表异步加载完成时若新建弹窗仍开着且只有一台候选主机，补上默认绑定。
watch(projectAgents, (list) => {
  if (editorVisible.value && !editorId.value && !form.agent_id && list.length === 1) {
    form.agent_id = list[0].id;
  }
});

function openEdit(row: RelayNode) {
  editorId.value = row.id;
  resetForm(row);
  editorVisible.value = true;
}

function addLink() {
  form.links.push({ peer_id: '', addr: '', dial: 'self' });
}
function addExpose() {
  form.expose.push({ name: '', addr: '', allow_from_text: '' });
}
function addIngress() {
  form.ingress.push({ listen: '', target: '', service: '' });
}

function buildPayload(): RelayNodeInput {
  const links = form.links
    .filter((item) => item.peer_id.trim() || item.addr.trim())
    .map((item) => ({
      peer_id: item.peer_id.trim(),
      addr: item.addr.trim(),
      dial: item.dial || 'self',
    }));
  const expose = form.expose
    .filter((item) => item.name.trim() || item.addr.trim())
    .map((item) => ({
      name: item.name.trim(),
      addr: item.addr.trim(),
      allow_from: item.allow_from_text
        .split(/[,\s]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    }));
  const ingress = form.ingress
    .filter((item) => item.listen.trim() || item.target.trim() || item.service.trim())
    .map((item) => ({
      listen: item.listen.trim(),
      target: item.target.trim(),
      service: item.service.trim(),
    }));
  return {
    agent_id: form.agent_id,
    name: form.name.trim(),
    node_id: form.node_id.trim(),
    enabled: form.enabled,
    listen: form.listen.trim(),
    links,
    expose,
    ingress,
    limits: {
      max_streams: Number(form.limits.max_streams) || 0,
      hop_limit: Number(form.limits.hop_limit) || 0,
      open_timeout_ms: Number(form.limits.open_timeout_ms) || 0,
    },
    tls: {
      ca_file: form.tls.ca_file.trim(),
      cert_file: form.tls.cert_file.trim(),
      key_file: form.tls.key_file.trim(),
      server_name: form.tls.server_name.trim(),
    },
    telemetry: {
      enabled: form.telemetry.enabled,
      push_interval: form.telemetry.push_interval.trim() || '60s',
    },
  };
}

async function submitForm(applyAfter: boolean) {
  if (!form.agent_id) {
    MessagePlugin.warning('请选择绑定主机');
    return;
  }
  if (!form.name.trim()) {
    MessagePlugin.warning('请填写名称');
    return;
  }
  if (!form.node_id.trim()) {
    MessagePlugin.warning('请填写节点前缀 node_id');
    return;
  }
  const payload = buildPayload();
  if (payload.enabled && payload.links.length === 0 && payload.expose.length === 0 && payload.ingress.length === 0) {
    MessagePlugin.warning('启用状态至少需要配置一项：上游链路 / 暴露服务 / 入口转发');
    return;
  }
  saving.value = true;
  try {
    const saved = editorId.value
      ? await relayApi.update(editorId.value, payload)
      : await relayApi.create(projectId.value, payload);
    editorVisible.value = false;
    if (applyAfter) {
      const applied = await relayApi.apply(saved.node.id);
      MessagePlugin.success(`已保存并下发（任务 #${applied.task.id}），agent 重启后生效`);
    } else {
      MessagePlugin.success('已保存；点击「下发」后写入绑定主机的 relay 插件清单');
    }
    await load();
  } catch (error: any) {
    notifyError(error, applyAfter ? '保存并下发失败' : '保存失败');
  } finally {
    saving.value = false;
  }
}

async function applyNode(row: RelayNode) {
  applyingId.value = row.id;
  try {
    const data = await relayApi.apply(row.id);
    MessagePlugin.success(`已下发（运维任务 #${data.task.id}），agent 重启后生效`);
    await load();
  } catch (error: any) {
    notifyError(error, '下发失败');
  } finally {
    applyingId.value = 0;
  }
}

function onDelete(row: RelayNode) {
  const dialog = DialogPlugin.confirm({
    header: '删除中继节点',
    body: `确定删除「${row.name}」（${row.node_id}）？仅删除控制台配置，不会停止节点上已安装的 relay 插件。`,
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await relayApi.remove(row.id);
        MessagePlugin.success('中继节点配置已删除');
        dialog.destroy();
        await load();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

async function previewYaml(row: RelayNode) {
  yamlTitle.value = row.name;
  yamlText.value = '';
  yamlVisible.value = true;
  yamlLoading.value = true;
  try {
    const data = await relayApi.yaml(row.id);
    yamlText.value = data.yaml || '';
  } catch (error: any) {
    notifyError(error, '加载下发清单失败');
    yamlVisible.value = false;
  } finally {
    yamlLoading.value = false;
  }
}

async function copyYaml() {
  try {
    await navigator.clipboard.writeText(yamlText.value);
    MessagePlugin.success('已复制 YAML');
  } catch {
    MessagePlugin.warning('复制失败，请手动选择文本复制');
  }
}

watch(projectId, (id) => {
  if (id) load();
});

onMounted(async () => {
  try {
    await bindScope();
    await loadAgents();
    await load();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.relay-title {
  font-size: 18px;
  font-weight: 600;
}

.relay-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin: 12px 0;
}

.relay-stat {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
}

.relay-stat__label {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.relay-stat__num {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 600;
  color: var(--td-text-color-primary);

  &.ok {
    color: var(--td-success-color);
  }

  &.bad {
    color: var(--td-error-color);
  }
}

.relay-name {
  font-weight: 500;
}

.relay-muted {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.relay-pending {
  color: var(--td-warning-color);
  font-size: 12px;
}

.relay-tag {
  margin: 1px 4px 1px 0;
}

.relay-topology {
  margin-top: 16px;
  padding: 14px 18px;
  background: #fafbfc;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
}

.relay-topology__head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}

.relay-topology__title {
  font-weight: 600;
  font-size: 14px;
}

.relay-topology__row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
  padding-bottom: 4px;
  font-size: 13px;
}

.relay-topology__icon {
  color: var(--td-brand-color);
}

.relay-topology__node {
  font-weight: 500;
}

.relay-topology__path {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.relay-topology__link {
  margin-left: auto;
  color: var(--td-brand-color);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.relay-section-title {
  margin: 14px 0 8px;
  font-size: 14px;
  font-weight: 600;
}

.relay-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.relay-form-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0 16px;
}

.relay-form-grid--three {
  grid-template-columns: repeat(3, 1fr);
}

.relay-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.relay-empty-row {
  margin-bottom: 8px;
  padding: 8px 12px;
  color: var(--td-text-color-placeholder);
  font-size: 12px;
  background: #f7f8fa;
  border-radius: 4px;
}

.relay-tls-tip {
  margin-top: 4px;
}

.relay-yaml {
  max-height: 460px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.5;
  background: #f7f8fa;
  border-radius: 4px;
  white-space: pre;
}
</style>
