<template>
  <t-card :bordered="false" title="命令助手">
    <template #actions>
      <t-space>
        <t-select v-model="projectId" style="width: 220px" placeholder="选择项目" @change="onProjectChange">
          <t-option v-for="project in projects" :key="project.id" :value="project.id" :label="project.name" />
        </t-select>
        <t-button variant="outline" :loading="loading" @click="reloadCommands">刷新</t-button>
        <t-button theme="primary" :disabled="!projectId" @click="openCreate">新建命令</t-button>
      </t-space>
    </template>

    <div class="manage-toolbar">
      <t-input v-model="commandKeyword" placeholder="命令名称 / 说明 / 内容" clearable style="width: 240px" @enter="reloadCommands" />
      <t-select v-model="typeFilter" clearable placeholder="类型" style="width: 140px" @change="reloadCommands">
        <t-option value="" label="全部类型" />
        <t-option value="network" label="network" />
        <t-option value="system" label="system" />
        <t-option value="file" label="file" />
        <t-option value="process" label="process" />
        <t-option value="custom" label="custom" />
      </t-select>
      <t-button variant="outline" @click="reloadCommands">查询</t-button>
    </div>

    <t-loading :loading="loading">
      <t-empty v-if="!loading && commandRows.length === 0" title="暂无命令（先选择项目，或新建自定义命令）" />
      <t-table v-else row-key="id" hover stripe :data="commandRows" :columns="commandColumns">
        <template #title="{ row }">
          <span class="command-title">{{ row.title }}</span>
          <t-tag v-if="row.builtin" theme="primary" variant="light" size="small">内置</t-tag>
        </template>
        <template #params="{ row }">
          <span>{{ (row.params || []).length }} 个</span>
        </template>
        <template #timeout_sec="{ row }">{{ row.timeout_sec }}s</template>
        <template #action="{ row }">
          <t-space size="small">
            <t-button variant="text" size="small" @click="openRun(row)">执行</t-button>
            <template v-if="!row.builtin">
              <t-button variant="text" size="small" @click="openEdit(row)">编辑</t-button>
              <t-popconfirm content="删除后不可恢复，确认删除该命令？" @confirm="removeCommand(row)">
                <t-button variant="text" size="small" theme="danger">删除</t-button>
              </t-popconfirm>
            </template>
          </t-space>
        </template>
      </t-table>
    </t-loading>
    <div v-if="commandTotal > commandPageSize" class="manage-pager">
      <t-pagination v-model="commandPage" v-model:pageSize="commandPageSize" :total="commandTotal" @change="loadCommands" />
    </div>
    <p class="manage-tip">
      内置命令由平台维护、全局只读；项目自定义命令仅创建者或项目管理员可修改。参数由服务端按 shell 单引号转义后下发。
    </p>
  </t-card>

  <t-card :bordered="false" title="执行历史" class="history-card">
    <template #actions>
      <t-space>
        <t-select v-model="actionStatus" clearable placeholder="状态" style="width: 140px" @change="reloadActions">
          <t-option value="" label="全部状态" />
          <t-option v-for="item in statusOptions" :key="item.value" :value="item.value" :label="item.label" />
        </t-select>
        <t-input v-model="actionKeyword" placeholder="命令 / 节点 / 操作人" clearable style="width: 220px" @enter="reloadActions" />
        <t-button variant="outline" @click="reloadActions">查询</t-button>
      </t-space>
    </template>

    <t-loading :loading="actionLoading">
      <t-empty v-if="!actionLoading && actionRows.length === 0" title="暂无执行记录（执行一条命令后会出现在这里）" />
      <t-table v-else row-key="id" hover stripe :data="actionRows" :columns="actionColumns">
        <template #status="{ row }">
          <t-tag :theme="statusTheme(row.status)">{{ statusLabel(row.status) }}</t-tag>
        </template>
        <template #agent="{ row }">{{ row.agent_hostname || '-' }} · {{ row.agent_ip || '-' }}</template>
        <template #action="{ row }">
          <t-button variant="text" size="small" @click="openDetail(row)">详情</t-button>
        </template>
      </t-table>
    </t-loading>
    <div v-if="actionTotal > actionPageSize" class="manage-pager">
      <t-pagination v-model="actionPage" v-model:pageSize="actionPageSize" :total="actionTotal" @change="loadActions" />
    </div>
  </t-card>

  <!-- 新建 / 编辑命令 -->
  <t-dialog v-model:visible="formVisible" :header="form.id ? '编辑命令' : '新建命令'" :footer="false" width="720px">
    <t-form :data="form" label-align="top" @submit="submitForm">
      <div class="form-grid">
        <t-form-item label="名称" name="title" required-mark>
          <t-input v-model="form.title" placeholder="例如：查看 Nginx 错误日志" />
        </t-form-item>
        <t-form-item label="超时（秒）" name="timeout_sec">
          <t-input-number v-model="form.timeout_sec" :min="1" :max="900" theme="normal" />
        </t-form-item>
        <t-form-item label="类型" name="type">
          <t-input v-model="form.type" placeholder="network / system / custom" />
        </t-form-item>
        <t-form-item label="域" name="domain">
          <t-input v-model="form.domain" placeholder="网络 / 系统 / 自定义" />
        </t-form-item>
      </div>
      <t-form-item label="说明">
        <t-input v-model="form.detail" placeholder="给使用者看的用途说明" />
      </t-form-item>
      <t-form-item label="命令模板" name="content" required-mark>
        <t-textarea
          v-model="form.content"
          :autosize="{ minRows: 4, maxRows: 8 }"
          placeholder="支持 {param} 占位符，例如：tail -n {lines} {path}"
        />
      </t-form-item>

      <t-form-item label="参数定义">
        <div class="param-editor">
          <div v-for="(param, index) in form.params" :key="index" class="param-row">
            <t-input v-model="param.name" placeholder="名称" style="width: 120px" />
            <t-select v-model="param.type" style="width: 100px">
              <t-option value="input" label="input" />
              <t-option value="list" label="list" />
            </t-select>
            <t-input v-model="param.describe" placeholder="说明" style="width: 150px" />
            <t-input v-model="param.default" placeholder="默认值" style="width: 110px" />
            <t-input
              v-if="param.type === 'list'"
              v-model="param.optionsText"
              placeholder="选项，逗号分隔"
              style="width: 170px"
            />
            <t-checkbox v-model="param.required">必填</t-checkbox>
            <t-button variant="text" size="small" theme="danger" @click="removeParam(index)">删除</t-button>
          </div>
          <t-button variant="dashed" size="small" @click="addParam">添加参数</t-button>
          <p class="manage-tip">
            占位符写法为 <code>{name}</code>，名称需与参数一致；下发时参数值会自动加单引号，模板里不要再手动加引号。
          </p>
        </div>
      </t-form-item>

      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="formVisible = false">取消</t-button>
        <t-button theme="primary" type="submit" :loading="saving">{{ form.id ? '保存' : '创建' }}</t-button>
      </div>
    </t-form>
  </t-dialog>

  <!-- 执行命令 -->
  <t-dialog v-model:visible="runVisible" :header="`执行 · ${runCommand?.title || ''}`" :footer="false" width="620px">
    <template v-if="runCommand">
      <p class="manage-tip">{{ runCommand.detail || '选择节点并填写参数后下发。' }}</p>
      <pre class="manage-code">{{ runCommand.content }}</pre>
      <t-form label-align="top">
        <t-form-item v-for="param in runCommand.params" :key="param.name" :label="param.name" :required-mark="param.required">
          <t-select v-if="param.type === 'list'" v-model="runParams[param.name]">
            <t-option v-for="option in param.options || []" :key="option" :value="option" :label="option" />
          </t-select>
          <t-input v-else v-model="runParams[param.name]" :placeholder="param.describe || param.name" />
        </t-form-item>
        <t-form-item label="目标节点" required-mark>
          <t-select v-model="runAgentIds" multiple filterable clearable style="width: 100%" placeholder="选择节点（可多选）">
            <t-option
              v-for="agent in agents"
              :key="agent.id"
              :value="agent.id"
              :label="`${agent.hostname || agent.agent_uuid} · ${agent.ip || '?'} · ${agent.online === 'online' ? '在线' : '离线'}`"
            />
          </t-select>
        </t-form-item>
      </t-form>
      <p class="manage-tip">命令超时 {{ runCommand.timeout_sec }} 秒；节点需开启 control_plane.execute_commands 才会执行并回传。</p>
      <div v-if="previewLine" class="manage-preview">
        <div class="manage-tip">渲染后的命令：</div>
        <pre class="manage-code">{{ previewLine }}</pre>
      </div>
      <div class="manage-dialog-actions">
        <t-button variant="outline" @click="runVisible = false">取消</t-button>
        <t-button variant="outline" :loading="previewing" @click="previewCommandLine">预览</t-button>
        <t-button theme="primary" :loading="running" @click="submitRun">下发</t-button>
      </div>
    </template>
  </t-dialog>

  <!-- 执行详情 -->
  <t-drawer v-model:visible="detailVisible" header="执行详情" size="680px" :footer="false" @close="onDetailClose">
    <t-loading :loading="detailLoading">
      <template v-if="detail">
        <div class="detail-grid">
          <div class="detail-item"><span>状态</span><t-tag :theme="statusTheme(detail.status)">{{ statusLabel(detail.status) }}</t-tag></div>
          <div class="detail-item"><span>退出码</span><b>{{ detail.exit_code ?? 0 }}</b></div>
          <div class="detail-item"><span>命令</span><b>{{ detail.command_title }}</b></div>
          <div class="detail-item"><span>节点</span><b>{{ detail.agent_hostname }} · {{ detail.agent_ip }}</b></div>
          <div class="detail-item"><span>操作人</span><b>{{ detail.operator_name || '-' }}</b></div>
          <div class="detail-item"><span>批次</span><b>{{ detail.batch_id }}</b></div>
          <div class="detail-item"><span>下发时间</span><b>{{ formatTime(detail.created_at) }}</b></div>
          <div class="detail-item"><span>结束时间</span><b>{{ formatTime(detail.finished_at) }}</b></div>
        </div>

        <h4 class="detail-title">命令内容</h4>
        <pre class="manage-code">{{ detail.command_line }}</pre>
        <p v-if="Object.keys(detail.params || {}).length" class="manage-tip">
          参数：<code>{{ paramSummary(detail.params) }}</code>
        </p>

        <h4 class="detail-title">输出</h4>
        <pre class="manage-code manage-output">{{ detail.output || '（暂无输出）' }}</pre>
        <t-tag v-if="detail.output_truncated" theme="warning" variant="light">输出已截断</t-tag>
        <p v-if="detail.error" class="manage-error">{{ detail.error }}</p>
      </template>
    </t-loading>
  </t-drawer>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  commandApi,
  manageApi,
  type Agent,
  type Command,
  type CommandAction,
  type CommandParam,
  type Project,
} from '@/manage/api';
import { formatTime } from '@/manage/format';

interface ParamEditor extends CommandParam {
  optionsText?: string;
}

const projects = ref<Project[]>([]);
const projectId = ref<number | undefined>(undefined);
const agents = ref<Agent[]>([]);

// 命令库
const loading = ref(false);
const commandKeyword = ref('');
const typeFilter = ref('');
const commands = ref<Command[]>([]);
const commandPage = ref(1);
const commandPageSize = ref(20);
const commandTotal = ref(0);

const commandColumns = [
  { colKey: 'title', title: '命令', width: 220 },
  { colKey: 'type', title: '类型', width: 100 },
  { colKey: 'domain', title: '域', width: 100 },
  { colKey: 'detail', title: '说明', ellipsis: true },
  { colKey: 'params', title: '参数', width: 80 },
  { colKey: 'timeout_sec', title: '超时', width: 80 },
  { colKey: 'creator_name', title: '创建者', width: 140 },
  { colKey: 'action', title: '操作', width: 170 },
];
const commandRows = computed(() =>
  commands.value.map((item) => ({
    ...item,
    params: item.params || [],
  })),
);

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  if (!projectId.value && projects.value.length > 0) {
    projectId.value = projects.value[0].id;
  }
}

async function loadAgents() {
  try {
    const data = await manageApi.listAgents({ page: 1, page_size: 100 });
    agents.value = data.list || [];
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载节点失败');
  }
}

async function loadCommands() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await commandApi.list(projectId.value, {
      page: commandPage.value,
      page_size: commandPageSize.value,
      keyword: commandKeyword.value || undefined,
      type: typeFilter.value || undefined,
    });
    commands.value = data.list || [];
    commandTotal.value = data.total;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载命令失败');
  } finally {
    loading.value = false;
  }
}

function reloadCommands() {
  commandPage.value = 1;
  loadCommands();
}

function onProjectChange() {
  commands.value = [];
  actions.value = [];
  commandPage.value = 1;
  actionPage.value = 1;
  loadCommands();
  loadActions();
}

// 新建 / 编辑
const formVisible = ref(false);
const saving = ref(false);
const form = reactive({
  id: 0,
  title: '',
  type: 'custom',
  domain: '自定义',
  detail: '',
  content: '',
  timeout_sec: 120,
  params: [] as ParamEditor[],
});

function resetForm() {
  form.id = 0;
  form.title = '';
  form.type = 'custom';
  form.domain = '自定义';
  form.detail = '';
  form.content = '';
  form.timeout_sec = 120;
  form.params = [];
}

function openCreate() {
  resetForm();
  formVisible.value = true;
}

function openEdit(row: Command) {
  resetForm();
  form.id = row.id;
  form.title = row.title;
  form.type = row.type;
  form.domain = row.domain;
  form.detail = row.detail;
  form.content = row.content;
  form.timeout_sec = row.timeout_sec;
  form.params = (row.params || []).map((param) => ({
    ...param,
    optionsText: (param.options || []).join(','),
  }));
  formVisible.value = true;
}

function addParam() {
  form.params.push({ name: '', type: 'input', required: false, default: '', describe: '' });
}

function removeParam(index: number) {
  form.params.splice(index, 1);
}

async function submitForm() {
  if (!projectId.value) return;
  if (!form.title.trim()) {
    MessagePlugin.warning('请填写命令名称');
    return;
  }
  if (!form.content.trim()) {
    MessagePlugin.warning('请填写命令模板');
    return;
  }
  const params = form.params
    .filter((param) => param.name.trim())
    .map((param) => ({
      name: param.name.trim(),
      type: param.type,
      required: param.required,
      default: param.default || '',
      describe: param.describe || '',
      options:
        param.type === 'list'
          ? (param.optionsText || '')
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean)
          : undefined,
    }));
  const payload = {
    title: form.title.trim(),
    type: form.type.trim(),
    domain: form.domain.trim(),
    detail: form.detail.trim(),
    content: form.content,
    timeout_sec: form.timeout_sec,
    params,
  };
  saving.value = true;
  try {
    if (form.id) {
      await commandApi.update(form.id, payload);
      MessagePlugin.success('命令已保存');
    } else {
      await commandApi.create(projectId.value, payload);
      MessagePlugin.success('命令已创建');
    }
    formVisible.value = false;
    loadCommands();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

async function removeCommand(row: Command) {
  try {
    await commandApi.remove(row.id);
    MessagePlugin.success('命令已删除');
    loadCommands();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '删除失败');
  }
}

// 执行
const runVisible = ref(false);
const running = ref(false);
const runCommand = ref<Command | null>(null);
const runAgentIds = ref<number[]>([]);
const runParams = reactive<Record<string, string>>({});
const previewLine = ref('');
const previewing = ref(false);

function openRun(row: Command) {
  runCommand.value = row;
  runAgentIds.value = [];
  Object.keys(runParams).forEach((key) => delete runParams[key]);
  for (const param of row.params || []) {
    runParams[param.name] = param.default || '';
  }
  previewLine.value = '';
  runVisible.value = true;
}

async function previewCommandLine() {
  if (!projectId.value || !runCommand.value) return;
  previewing.value = true;
  try {
    const data = await commandApi.preview(projectId.value, runCommand.value.id, { ...runParams });
    previewLine.value = data.command_line;
  } catch (error: any) {
    MessagePlugin.error(error?.message || '预览失败');
  } finally {
    previewing.value = false;
  }
}

async function submitRun() {
  if (!projectId.value || !runCommand.value) return;
  if (runAgentIds.value.length === 0) {
    MessagePlugin.warning('请选择至少一个节点');
    return;
  }
  for (const param of runCommand.value.params || []) {
    if (param.required && !String(runParams[param.name] || '').trim()) {
      MessagePlugin.warning(`参数 ${param.name} 不能为空`);
      return;
    }
  }
  running.value = true;
  try {
    const data = await commandApi.run(projectId.value, runCommand.value.id, {
      agent_ids: runAgentIds.value,
      params: { ...runParams },
    });
    const batch = data.list?.[0]?.batch_id || '-';
    MessagePlugin.success(`已下发 ${data.list?.length || 0} 个节点，批次 ${batch}`);
    runVisible.value = false;
    actionPage.value = 1;
    loadActions();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '下发失败');
  } finally {
    running.value = false;
  }
}

// 执行历史
const actionLoading = ref(false);
const actions = ref<CommandAction[]>([]);
const actionPage = ref(1);
const actionPageSize = ref(10);
const actionTotal = ref(0);
const actionStatus = ref('');
const actionKeyword = ref('');

const statusOptions = [
  { value: 'pending', label: '等待执行' },
  { value: 'running', label: '执行中' },
  { value: 'success', label: '成功' },
  { value: 'failed', label: '失败' },
  { value: 'timeout', label: '超时' },
];
const actionColumns = [
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'command_title', title: '命令', width: 180 },
  { colKey: 'agent', title: '节点', width: 220 },
  { colKey: 'operator_name', title: '操作人', width: 110 },
  { colKey: 'exit_code', title: '退出码', width: 90 },
  { colKey: 'created_display', title: '下发时间', width: 170 },
  { colKey: 'action', title: '操作', width: 80 },
];
const actionRows = computed(() =>
  actions.value.map((item) => ({
    ...item,
    exit_code: item.exit_code ?? 0,
    created_display: formatTime(item.created_at),
  })),
);

function statusLabel(status: string): string {
  return statusOptions.find((item) => item.value === status)?.label || status;
}

function statusTheme(status: string): 'success' | 'danger' | 'warning' | 'primary' | 'default' {
  switch (status) {
    case 'success':
      return 'success';
    case 'failed':
      return 'danger';
    case 'timeout':
      return 'warning';
    case 'running':
      return 'primary';
    default:
      return 'default';
  }
}

let actionPollTimer: number | undefined;

function scheduleActionPoll() {
  if (actionPollTimer) window.clearTimeout(actionPollTimer);
  const active = actions.value.some((item) => item.status === 'pending' || item.status === 'running');
  if (!active) return;
  actionPollTimer = window.setTimeout(() => loadActions(false), 3000);
}

async function loadActions(showLoading = true) {
  if (!projectId.value) return;
  if (showLoading) actionLoading.value = true;
  try {
    const data = await commandApi.listActions(projectId.value, {
      page: actionPage.value,
      page_size: actionPageSize.value,
      status: actionStatus.value || undefined,
      keyword: actionKeyword.value || undefined,
    });
    actions.value = data.list || [];
    actionTotal.value = data.total;
    scheduleActionPoll();
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载执行历史失败');
  } finally {
    if (showLoading) actionLoading.value = false;
  }
}

function reloadActions() {
  actionPage.value = 1;
  loadActions();
}

// 详情
const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<CommandAction | null>(null);
let detailPollTimer: number | undefined;

function paramSummary(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join('  ');
}

async function loadDetail(id: number) {
  detailLoading.value = true;
  try {
    const data = await commandApi.getAction(id);
    detail.value = data.action;
    if (detail.value && (detail.value.status === 'pending' || detail.value.status === 'running')) {
      detailPollTimer = window.setTimeout(() => loadDetail(id), 2500);
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '加载详情失败');
  } finally {
    detailLoading.value = false;
  }
}

function openDetail(row: CommandAction) {
  detail.value = row;
  detailVisible.value = true;
  loadDetail(row.id);
}

function onDetailClose() {
  if (detailPollTimer) window.clearTimeout(detailPollTimer);
  detailPollTimer = undefined;
}

onMounted(async () => {
  try {
    await loadProjects();
    await loadAgents();
    if (projectId.value) {
      loadCommands();
      loadActions();
    }
  } catch (error: any) {
    MessagePlugin.error(error?.message || '初始化失败');
  }
});

onUnmounted(() => {
  if (actionPollTimer) window.clearTimeout(actionPollTimer);
  if (detailPollTimer) window.clearTimeout(detailPollTimer);
});
</script>

<style lang="less" scoped>
.history-card {
  margin-top: 16px;
}

.command-title {
  margin-right: 6px;
}

.manage-toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.manage-tip {
  margin-top: 8px;
  color: #888;
  font-size: 12px;
  line-height: 1.6;
}

.manage-pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

.manage-code {
  background: #f7f8fa;
  border: 1px solid #e7e7e7;
  border-radius: 4px;
  padding: 10px 12px;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 240px;
  overflow: auto;
}

.manage-output {
  max-height: 440px;
}

.manage-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
}

.param-editor {
  width: 100%;
}

.param-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
  margin-bottom: 12px;
}

.detail-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;

  span {
    color: #888;
    min-width: 64px;
  }
}

.detail-title {
  margin: 16px 0 8px;
  font-size: 14px;
}

.manage-error {
  color: #d54941;
  font-size: 12px;
  margin-top: 8px;
  white-space: pre-wrap;
}
</style>