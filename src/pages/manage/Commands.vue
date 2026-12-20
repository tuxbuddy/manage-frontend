<template>
  <!-- 命令助手：复刻原版 monitor/commandHelper（公共/自定义/执行记录三 Tab +
       命令卡片网格 + 执行参数弹窗 + 命令确认 + 记录轮询 + 重跑/复制）。 -->
  <div class="page-container cmd-page">
    <h3 class="cmd-intro">命令助手为用户提供各种常用且实用操作命令，可按类型筛选命令，选中命令后按表单填写参数并选择主机执行；执行记录支持实时刷新与重跑。</h3>
    <el-alert type="info" class="cmd-hint">
      命令由节点 agent 主动拉取执行，节点需开启命令执行能力（<code>execute_commands</code>）且在线。
      未开启或节点离线时，记录会停在「等待执行」，60 分钟内无人领取会自动置为「未执行」——
      命令从未在机器上运行，不是执行超时。
    </el-alert>

    <el-tabs v-model="activeTab">
      <el-tab-pane name="1"  label="公共命令">
        <div class="cmd-toolbar">
          <span class="cmd-toolbar__label">执行类型</span>
          <el-radio-group v-model="typeFilter"  @change="reloadCommands">
            <el-radio-button value="">全部</el-radio-button>
            <el-radio-button v-for="item in typeOptions" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button>
          </el-radio-group>
          <el-input ><template #prefix><span class="input-adorn">标题关键字</span></template>
            <el-input v-model="commandKeyword" clearable style="width: 220px" @enter="reloadCommands"/>
          </el-input>
          <el-button type="primary" @click="reloadCommands">
            <template #icon><MIcon name="search"/></template>
          </el-button>
        </div>
      </el-tab-pane>
      <el-tab-pane name="3"  label="自定义命令">
        <div class="cmd-toolbar">
          <el-input ><template #prefix><span class="input-adorn">命令标题</span></template>
            <el-input v-model="commandKeyword" clearable style="width: 220px" @enter="reloadCommands"/>
          </el-input>
          <el-button type="primary" @click="reloadCommands">
            <template #icon><MIcon name="search"/></template>
          </el-button>
          <el-button type="primary" @click="openCreate">
            <template #icon><MIcon name="add"/></template>
            新增命令
          </el-button>
        </div>
      </el-tab-pane>
      <el-tab-pane name="2"  label="执行记录">
        <div class="cmd-toolbar">
          <el-input ><template #prefix><span class="input-adorn">命令标题</span></template>
            <el-input v-model="actionKeyword" clearable style="width: 180px" @enter="reloadActions"/>
          </el-input>
          <el-input ><template #prefix><span class="input-adorn">IP</span></template>
            <el-input v-model="actionIp" clearable style="width: 160px" @enter="reloadActions"/>
          </el-input>
          <el-select v-model="actionStatus" clearable placeholder="状态" style="width: 130px" @change="reloadActions">
            <el-option v-for="item in statusOptions" :key="item.value" :value="item.value" :label="item.label"/>
          </el-select>
          <el-input ><template #prefix><span class="input-adorn">操作人</span></template>
            <el-input v-model="actionOperator" clearable style="width: 140px" @enter="reloadActions"/>
          </el-input>
          <el-button type="primary" @click="reloadActions">
            <template #icon><MIcon name="search"/></template>
          </el-button>
          <el-button plain type="danger" @click="cleanupActions">
            <template #icon><MIcon name="delete"/></template>
            清理历史
          </el-button>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 命令卡片网格（公共/自定义） -->
    <template v-if="activeTab !== '2'">
      <div v-loading="loading">
        <el-empty v-if="!loading && commandRows.length === 0" description="暂无命令"/>
        <div v-else class="cmd-grid">
          <el-card v-for="row in commandRows" :key="row.id"  hover-shadow class="cmd-card">
            <template #header>
              <div class="cmd-card__head">
                <div class="cmd-card__title-row">
                  <span class="cmd-card__title" :title="row.title">{{ row.title }}</span>
                  <span v-if="isHot(row)" class="cmd-card__hot" title="热门命令" />
                </div>
                <span class="cmd-card__sub">命令类型: {{ typeText(row.type) }} ｜ 作用范围: {{ row.domain || '-' }}</span>
              </div>
            </template>
            <div class="cmd-card__content" :title="row.detail">{{ row.detail || '暂无说明' }}</div>
            <template #footer>
              <div class="cmd-card__actions">
                <el-link underline="never" theme="primary" hover="color" @click="openRun(row)">执行命令</el-link>
                <el-divider layout="vertical"/>
                <el-link underline="never" theme="primary" hover="color" @click="copyCommand(row)">复制命令</el-link>
                <template v-if="!row.builtin">
                  <el-divider layout="vertical"/>
                  <el-link underline="never" theme="primary" hover="color" @click="openEdit(row)">修改命令</el-link>
                  <el-divider layout="vertical"/>
                  <el-link underline="never" theme="danger" hover="color" @click="removeCommand(row)">删除命令</el-link>
                </template>
              </div>
            </template>
          </el-card>
        </div>
      </div>
      <el-pagination
        v-if="commandTotal > commandPageSize"
        v-model="commandPage"
        v-model:page-size="commandPageSize"
        :total="commandTotal"
        style="margin-top: 12px; justify-content: flex-end"
        @change="loadCommands"/>
    </template>

    <!-- 执行记录 -->
    <template v-else>
      <div v-loading="actionLoading">
        <el-empty v-if="!actionLoading && actionRows.length === 0" description="暂无执行记录（执行一条命令后会出现在这里）"/>
        <MTable v-else row-key="id" hover stripe :data="actionRows" :columns="actionColumns">
          <template #index="{ rowIndex }">{{ (actionPage - 1) * actionPageSize + rowIndex + 1 }}</template>
          <template #status="{ row }">
            <el-tag v-if="row.status === 'running'" type="primary" light>
              <MIcon name="loading" spin style="margin-right: 4px"/>执行中
            </el-tag>
            <el-tooltip v-else-if="statusHint(row)" :content="statusHint(row)" placement="top-left">
              <el-tag :type="statusTheme(row.status)" light>{{ actionStatusLabel(row.status, row.error) }}</el-tag>
            </el-tooltip>
            <el-tag v-else :type="statusTheme(row.status)" light>{{ actionStatusLabel(row.status, row.error) }}</el-tag>
          </template>
          <template #agent_ip="{ row }">{{ row.agent_ip || '-' }}</template>
          <template #created_display="{ row }">{{ formatTime(row.created_at, 'm') }}</template>
          <template #action="{ row }">
            <el-space :size="8" separator="|">
              <el-link underline="never" theme="primary" @click="openDetail(row)">查看详情</el-link>
              <el-link underline="never" theme="primary" @click="rerun(row)">重跑</el-link>
            </el-space>
          </template>
        </MTable>
      </div>
      <el-pagination
        v-if="actionTotal > actionPageSize"
        v-model="actionPage"
        v-model:page-size="actionPageSize"
        :total="actionTotal"
        style="margin-top: 12px; justify-content: flex-end"
        @change="loadActions"/>
    </template>

    <!-- 新建 / 编辑命令 -->
    <el-dialog v-model="formVisible" :title="form.id ? '编辑命令' : '新增命令'"  width="720px" :close-on-click-modal="false">
      <el-form :model="form" label-position="top" @submit.prevent="submitForm">
        <div class="form-grid">
          <el-form-item label="命令名称" name="title" required-mark help="最多 50 字">
            <el-input v-model="form.title" :maxlength="50" placeholder="例如：查看 Nginx 错误日志"/>
          </el-form-item>
          <el-form-item label="超时时间" name="timeout_sec" help="1-15 分钟">
            <el-input-number v-model="form.timeoutMin" :min="1" :max="15"  style="width: 120px"/>
          </el-form-item>
        </div>
        <el-form-item label="命令描述" name="detail" required-mark help="最多 256 字">
          <el-input v-model="form.detail" :maxlength="256" placeholder="给使用者看的用途说明"/>
        </el-form-item>
        <el-form-item label="示例命令" name="content" required-mark>
          <el-input
            v-model="form.content"
            :autosize="{ minRows: 4, maxRows: 8 }"
            placeholder="支持 {param} 占位符，例如：tail -n {lines} {path}"/>
        </el-form-item>

        <el-form-item label="输入参数">
          <div class="param-editor">
            <div v-for="(param, index) in form.params" :key="index" class="param-row">
              <el-input v-model="param.name" placeholder="名称" style="width: 120px"/>
              <el-select v-model="param.type" style="width: 100px">
                <el-option value="input" label="input"/>
                <el-option value="list" label="list"/>
              </el-select>
              <el-input v-model="param.describe" placeholder="说明" style="width: 150px"/>
              <el-input v-model="param.default" placeholder="默认值" style="width: 110px"/>
              <el-input v-if="param.type === 'list'" v-model="param.optionsText" placeholder="选项，逗号分隔" style="width: 170px"/>
              <el-checkbox v-model="param.required">必填</el-checkbox>
              <el-button text size="small" type="danger" @click="removeParam(index)">删除</el-button>
            </div>
            <el-button plain size="small" @click="addParam">添加参数</el-button>
            <p class="cmd-tip">
              占位符写法为 <code>{name}</code>，名称需与参数一致；下发时参数值会自动加单引号，模板里不要再手动加引号。
            </p>
          </div>
        </el-form-item>

        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="formVisible = false">关闭</el-button>
            <el-button type="primary" native-native-type="submit" :loading="saving">提交</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 执行命令（参数 + 目标主机） -->
    <el-dialog v-model="runVisible" :title="runCommand ? (isRun ? '执行命令' : '查看命令') : ''"  width="680px" :close-on-click-modal="false">
      <template v-if="runCommand">
        <el-collapse :model="['content']">
          <el-collapse-item name="content"  title="命令内容">
            <div class="detail-grid">
              <div class="detail-item"><span>命令名称</span><b>{{ runCommand.title }}</b></div>
              <div class="detail-item"><span>命令类型</span><b>{{ typeText(runCommand.type) }}</b></div>
              <div class="detail-item"><span>作用范围</span><b>{{ runCommand.domain || '-' }}</b></div>
              <div class="detail-item"><span>超时时间</span><b>{{ Math.round(runCommand.timeout_sec / 60) }} min</b></div>
            </div>
            <pre class="cmd-code">{{ runCommand.content }}</pre>
          </el-collapse-item>
          <el-collapse-item name="params" v-if="(runCommand.params || []).length"  title="输入参数">
            <el-form label-position="top">
              <el-form-item
                v-for="param in runCommand.params"
                :key="param.name"
                :label="param.describe || param.name"
                :required-mark="param.required">
                <el-select v-if="param.type === 'list'" v-model="runParams[param.name]">
                  <el-option v-for="option in param.options || []" :key="option" :value="option" :label="option"/>
                </el-select>
                <el-input v-else v-model="runParams[param.name]" :placeholder="param.name"/>
              </el-form-item>
            </el-form>
          </el-collapse-item>
          <el-collapse-item name="hosts"  title="选择主机">
            <div class="cmd-toolbar">
              <el-input v-model="hostKeyword" clearable placeholder="搜索 IP / 主机名，可逗号分隔多个" style="width: 280px"/>
            </div>
            <MTable
              row-key="id"
              :data="hostCandidates"
              :columns="hostColumns"
              max-height="280"
              :selected-row-keys="runAgentIds"
              :ellipsis="true"
              @select-change="(keys: number[]) => (runAgentIds = keys)">
              <template #status="{ row }">
                <el-tag :type="row.online === 'online' ? 'success' : 'default'" light>{{ row.online === 'online' ? '在线' : '离线' }}</el-tag>
              </template>
            </MTable>
            <p class="cmd-tip">
              节点需开启命令执行能力（<code>execute_commands</code>）才会领取命令；未开启或离线时记录会停在「等待执行」，
              60 分钟后置为「未执行」，不会真正执行。
            </p>
          </el-collapse-item>
        </el-collapse>
        <div v-if="previewLine" class="cmd-preview">
          <div class="cmd-tip">渲染后的命令（可复制至设备上执行）：</div>
          <pre class="cmd-code">{{ previewLine }}</pre>
        </div>
        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="runVisible = false">关闭</el-button>
            <el-button plain :loading="previewing" @click="previewCommandLine">预览</el-button>
            <el-button type="primary" :loading="running" @click="confirmRun">执行</el-button>
          </el-space>
        </div>
      </template>
    </el-dialog>

    <!-- 执行详情 -->
    <el-drawer v-model="detailVisible" title="任务详情" size="680px"  @close="onDetailClose">
      <div v-loading="detailLoading">
        <template v-if="detail">
          <div class="detail-grid">
            <div class="detail-item"><span>状态</span><el-tag :type="statusTheme(detail.status)" light>{{ actionStatusLabel(detail.status, detail.error) }}</el-tag></div>
            <div class="detail-item"><span>退出码</span><b>{{ actionExitCodeText(detail.exit_code, detail.started_at) }}</b></div>
            <div class="detail-item"><span>命令</span><b>{{ detail.command_title }}</b></div>
            <div class="detail-item"><span>节点</span><b>{{ detail.agent_hostname }} · {{ detail.agent_ip }}</b></div>
            <div class="detail-item"><span>操作人</span><b>{{ detail.operator_name || '-' }}</b></div>
            <div class="detail-item"><span>批次</span><b>{{ detail.batch_id }}</b></div>
            <div class="detail-item"><span>下发时间</span><b>{{ formatTime(detail.created_at) }}</b></div>
            <div class="detail-item"><span>结束时间</span><b>{{ formatTime(detail.finished_at) }}</b></div>
          </div>

          <el-alert
            v-if="detailNotice"
            :theme="detailNotice.theme"
            :message="detailNotice.title"
            :description="detailNotice.text"
            class="cmd-alert"/>

          <h4 class="detail-title">命令内容</h4>
          <pre class="cmd-code">{{ detail.command_line }}</pre>
          <p v-if="Object.keys(detail.params || {}).length" class="cmd-tip">
            参数：<code>{{ paramSummary(detail.params) }}</code>
          </p>

          <h4 class="detail-title">输出内容</h4>
          <pre class="cmd-code cmd-output">{{ detail.output || actionOutputPlaceholder(detail.status, detail.error) }}</pre>
          <el-tag v-if="detail.output_truncated" type="warning" light>输出已截断</el-tag>
          <p v-if="detail.error" class="cmd-error">服务端信息：{{ failureReason(detail.error) }}</p>
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePolling } from '@/manage/usePolling';
import { usePublishSelection } from '@/manage/pageContext';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  commandApi,
  manageApi,
  type Agent,
  type Command,
  type CommandAction,
  type CommandParam,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import {
  actionExitCodeText,
  actionNotice,
  actionOutputPlaceholder,
  actionReasonShort,
  actionStatusLabel,
} from '@/pages/manage/utils/command-action';
import { failureReason } from '@/pages/manage/utils/ops-labels';
import { fetchAllPages } from '@/manage/fetchAll';

interface ParamEditor extends CommandParam {
  optionsText?: string;
}

const { projectId, bindScope } = useProjectScope();
const agents = ref<Agent[]>([]);
const activeTab = ref('1');

// 命令库
const loading = ref(false);
const commandKeyword = ref('');
const typeFilter = ref('');
const commands = ref<Command[]>([]);

usePublishSelection(() => {
  const cmd = runCommand.value;
  if (cmd) return { kind: '命令执行', name: (cmd as { name?: string }).name, tab: activeTab.value };
  const filter: Record<string, unknown> = { kind: '命令助手', count: commands.value.length };
  if (commandKeyword.value) filter.keyword = commandKeyword.value;
  if (typeFilter.value) filter.type = typeFilter.value;
  return filter;
});
const commandPage = ref(1);
const commandPageSize = ref(20);
const commandTotal = ref(0);

const typeOptions = [
  { value: 'audit', label: '审计' },
  { value: 'network', label: '网络' },
  { value: 'system', label: '系统' },
  { value: 'file', label: '文件' },
  { value: 'process', label: '进程' },
  { value: 'custom', label: '自定义' },
];

// 原版 HOT 标来自后端 is_hot；manage-service 暂未返回该字段，这里按常用内置命令兜底。
const HOT_TITLES = new Set([
  '查看审计事件',
  '监听端口',
  'CPU 占用 TOP',
  '主机信息',
  '磁盘使用率',
  'Ping 连通性',
]);

function isHot(row: { title: string; builtin: boolean }): boolean {
  return row.builtin && HOT_TITLES.has(row.title);
}

const commandRows = computed(() => {
  // 公共命令 tab 只看内置；自定义 tab 只看非内置（与原版口径一致）。
  const list = commands.value.filter((item) =>
    activeTab.value === '3' ? !item.builtin : item.builtin || item.type !== 'custom');
  return list.map((item) => ({ ...item, params: item.params || [] }));
});

function typeText(type: string) {
  return typeOptions.find((item) => item.value === type)?.label || type;
}

async function loadAgents() {
  try {
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const result = await fetchAllPages<Agent>((page, pageSize) =>
      manageApi.listAgents({ page, page_size: pageSize }),
    );
    // 后端 /agents 不带项目过滤，前端按当前项目裁剪（与整机监控一致）。
    agents.value = result.items.filter((item) => item.project_id === projectId.value);
    if (result.capped) MessagePlugin.warning(`节点超过 ${result.items.length} 台，主机下拉仅显示前 ${result.items.length} 台`);
  } catch (error: any) {
    notifyError(error, '加载节点失败');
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
      type: activeTab.value === '3' ? 'custom' : typeFilter.value || undefined,
    });
    commands.value = data.list || [];
    commandTotal.value = data.total;
  } catch (error: any) {
    notifyError(error, '加载命令失败');
  } finally {
    loading.value = false;
  }
}

function reloadCommands() {
  commandPage.value = 1;
  loadCommands();
}

function copyCommand(row: Command) {
  navigator.clipboard
    ?.writeText(row.content)
    .then(() => MessagePlugin.success('复制成功'))
    .catch(() => MessagePlugin.error('复制失败'));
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
  timeoutMin: 2,
  params: [] as ParamEditor[],
});

function resetForm() {
  form.id = 0;
  form.title = '';
  form.type = 'custom';
  form.domain = '自定义';
  form.detail = '';
  form.content = '';
  form.timeoutMin = 2;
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
  form.timeoutMin = Math.max(1, Math.round(row.timeout_sec / 60));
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
    timeout_sec: form.timeoutMin * 60,
    params,
  };
  saving.value = true;
  try {
    if (form.id) {
      await commandApi.update(form.id, payload);
      MessagePlugin.success('编辑成功');
    } else {
      await commandApi.create(projectId.value, payload);
      MessagePlugin.success('新增成功');
    }
    formVisible.value = false;
    loadCommands();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    saving.value = false;
  }
}

async function removeCommand(row: Command) {
  const dialog = DialogPlugin.confirm({
    header: '删除命令',
    body: '你确定要删除该命令？',
    confirmBtn: { content: '确定', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await commandApi.remove(row.id);
        MessagePlugin.success('删除成功！');
        dialog.destroy();
        loadCommands();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

// 执行
const runVisible = ref(false);
const running = ref(false);
const runCommand = ref<Command | null>(null);
const runAgentIds = ref<number[]>([]);
const runParams = reactive<Record<string, string>>({});
const previewLine = ref('');
const previewing = ref(false);
const hostKeyword = ref('');
const isRun = computed(() => Boolean(runCommand.value));

const hostColumns = [
  { colKey: 'row-select', type: 'multiple', width: 46 },
  { colKey: 'ip', title: 'IP', width: 140 },
  { colKey: 'asset_id', title: '固资', width: 120 },
  { colKey: 'agent_version', title: 'Agent 版本', width: 110 },
  { colKey: 'status', title: '状态', width: 90 },
];

const hostCandidates = computed(() => {
  const kws = hostKeyword.value.split(/[,;\s]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!kws.length) return agents.value;
  return agents.value.filter((agent) =>
    kws.some(
      (kw) =>
        agent.ip.toLowerCase().includes(kw) ||
        (agent.hostname || '').toLowerCase().includes(kw) ||
        (agent.asset_id || '').toLowerCase().includes(kw),
    ),
  );
});

function openRun(row: Command) {
  runCommand.value = row;
  runAgentIds.value = [];
  Object.keys(runParams).forEach((key) => delete runParams[key]);
  for (const param of row.params || []) {
    runParams[param.name] = param.default || '';
  }
  previewLine.value = '';
  hostKeyword.value = '';
  runVisible.value = true;
}

// 重跑：按原记录回填参数与目标节点（复刻原版 rerun 流程）
function rerun(row: CommandAction) {
  const command = commands.value.find((item) => item.id === row.command_id);
  if (!command) {
    MessagePlugin.warning('原命令已被删除或不在当前列表，无法重跑');
    return;
  }
  openRun(command);
  Object.assign(runParams, row.params || {});
  if (row.agent_id) runAgentIds.value = [row.agent_id];
}

async function previewCommandLine() {
  if (!projectId.value || !runCommand.value) return;
  previewing.value = true;
  try {
    const data = await commandApi.preview(projectId.value, runCommand.value.id, { ...runParams });
    previewLine.value = data.command_line;
  } catch (error: any) {
    notifyError(error, '预览失败');
  } finally {
    previewing.value = false;
  }
}

async function submitRun() {
  if (!projectId.value || !runCommand.value) return;
  running.value = true;
  try {
    const data = await commandApi.run(projectId.value, runCommand.value.id, {
      agent_ids: runAgentIds.value,
      params: { ...runParams },
    });
    const batch = data.list?.[0]?.batch_id || '-';
    MessagePlugin.success(`已下发 ${data.list?.length || 0} 个节点，批次 ${batch}`);
    runVisible.value = false;
    activeTab.value = '2';
    actionPage.value = 1;
    loadActions();
  } catch (error: any) {
    notifyError(error, '下发失败');
  } finally {
    running.value = false;
  }
}

// 命令确认（复刻原版风险提示弹窗）
function confirmRun() {
  if (!runCommand.value) return;
  if (runAgentIds.value.length === 0) {
    MessagePlugin.warning('请选择主机');
    return;
  }
  for (const param of runCommand.value.params || []) {
    if (param.required && !String(runParams[param.name] || '').trim()) {
      MessagePlugin.warning(`参数 ${param.describe || param.name} 不能为空`);
      return;
    }
  }
  const dialog = DialogPlugin.confirm({
    header: '命令确认',
    body: `本命令操作可能存在引发安全风险或性能损耗等不确定性风险，相关风险将由设备负责人承担。即将向 ${runAgentIds.value.length} 台主机下发「${runCommand.value.title}」，确定执行？`,
    confirmBtn: { content: '确认', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: () => {
      dialog.destroy();
      submitRun();
    },
    onClose: () => dialog.destroy(),
  });
}

// 执行记录
const actionLoading = ref(false);
const actions = ref<CommandAction[]>([]);
const actionPage = ref(1);
const actionPageSize = ref(10);
const actionTotal = ref(0);
const actionStatus = ref('');
const actionKeyword = ref('');
const actionIp = ref('');
const actionOperator = ref('');

const statusOptions = [
  { value: 'pending', label: '等待执行' },
  { value: 'running', label: '执行中' },
  { value: 'success', label: '已完成' },
  { value: 'failed', label: '执行失败' },
  { value: 'timeout', label: '超时 / 未执行' },
];
const actionColumns = [
  { colKey: 'index', title: '序号', width: 70 },
  { colKey: 'command_title', title: '命令标题', width: 190, ellipsis: true },
  { colKey: 'agent_ip', title: 'IP', width: 130 },
  { colKey: 'operator_name', title: '操作人', width: 110 },
  { colKey: 'created_display', title: '操作时间', width: 160 },
  { colKey: 'status', title: '状态', width: 110 },
  // 失败/未执行记录直接给出原因，不必逐条打开详情
  { colKey: 'reason_display', title: '原因', width: 220, ellipsis: true },
  { colKey: 'action', title: '操作', width: 130, fixed: 'right' },
];
const actionRows = computed(() =>
  actions.value.map((row) => ({
    ...row,
    reason_display: actionReasonShort(row.status, row.error),
  })),
);

function statusHint(row: CommandAction): string {
  const notice = actionNotice(row.status, row.error, row.created_at);
  return notice ? `${notice.title}：${notice.text}` : '';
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

async function fetchActions() {
  if (!projectId.value) return;
  const data = await commandApi.listActions(projectId.value, {
    page: actionPage.value,
    page_size: actionPageSize.value,
    status: actionStatus.value || undefined,
    keyword: [actionKeyword.value, actionIp.value, actionOperator.value].filter(Boolean).join(' ').trim() || undefined,
  });
  actions.value = data.list || [];
  actionTotal.value = data.total;
}

function hasActiveActions(): boolean {
  return actions.value.some((item) => item.status === 'pending' || item.status === 'running');
}

// 在途记录 5s 静默轮询：失败按指数退避重试，不再一次失败就永久停在「执行中」；
// 隐藏标签页暂停、卸载清理由 usePolling 统一负责（issue #23）。
const actionPoller = usePolling(
  async () => {
    await fetchActions();
    if (!hasActiveActions()) return false;
  },
  { interval: 5000, backoffBase: 5000, immediate: false },
);

async function loadActions(showLoading = true) {
  if (!projectId.value) return;
  if (showLoading) actionLoading.value = true;
  try {
    await fetchActions();
    // 手动刷新后按需启停轮询；start() 在已运行时为 no-op，不会打断现有节奏
    if (hasActiveActions()) actionPoller.start();
    else actionPoller.stop();
  } catch (error: any) {
    notifyError(error, '加载执行记录失败');
  } finally {
    if (showLoading) actionLoading.value = false;
  }
}

// 归档清理：先 dry-run 看命中数，确认后再真删；在途记录后端一律保留。
async function cleanupActions() {
  if (!projectId.value) return;
  let matched = 0;
  try {
    const dry = await commandApi.cleanupActions(projectId.value, { dry_run: true });
    matched = dry.matched;
  } catch (error: any) {
    notifyError(error, '统计可清理记录失败');
    return;
  }
  if (!matched) {
    MessagePlugin.info('没有可清理的终态记录（执行中与等待执行的记录不参与清理）');
    return;
  }
  const dialog = DialogPlugin.confirm({
    header: '清理执行记录',
    body: `将永久删除 ${matched} 条终态记录（已完成 / 执行失败 / 执行超时 / 未执行）。执行中与等待执行的记录会保留。`,
    confirmBtn: '删除',
    theme: 'danger',
    onConfirm: async () => {
      dialog.hide();
      try {
        const res = await commandApi.cleanupActions(projectId.value as number, { dry_run: false });
        MessagePlugin.success(`已清理 ${res.deleted} 条执行记录`);
        await loadActions();
      } catch (error: any) {
        notifyError(error, '清理失败');
      }
    },
  });
}

function reloadActions() {
  actionPage.value = 1;
  loadActions();
}

// 详情
const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<CommandAction | null>(null);
const detailNotice = computed(() =>
  detail.value ? actionNotice(detail.value.status, detail.value.error, detail.value.created_at) : null,
);
function paramSummary(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join('  ');
}

// 详情 2.5s 静默轮询：仅进行中的记录继续；失败退避重试（issue #23）
const detailPoller = usePolling(
  async () => {
    const current = detail.value;
    if (!current || !detailVisible.value) return false;
    const data = await commandApi.getAction(current.id);
    detail.value = data.action;
    detailLoading.value = false;
    const status = detail.value?.status;
    if (status !== 'pending' && status !== 'running') return false;
  },
  { interval: 2500, backoffBase: 2500 },
);

function openDetail(row: CommandAction) {
  detail.value = row;
  detailVisible.value = true;
  detailLoading.value = true;
  detailPoller.start();
}

function onDetailClose() {
  detailPoller.stop();
}

onMounted(async () => {
  try {
    await bindScope();
    await loadAgents();
    if (projectId.value) {
      loadCommands();
      loadActions();
    }
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.cmd-page {
  padding: 24px 32px;
}

.cmd-intro {
  margin: 0 0 12px;
  color: var(--td-text-color-secondary);
  font-size: 14px;
  font-weight: 400;
}

.cmd-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 14px;

  &__label {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}

.cmd-grid {
  display: grid;
  /* 与原版一致：3 列卡片 */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.cmd-card__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}

.cmd-card__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}

/* 复刻原版 hot-icon.svg：卡片右上角 32×32 */
.cmd-card__hot {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin-left: auto;
  background: url('@/assets/hot-icon.svg') no-repeat;
  background-position: top;
  background-size: 100% auto;
}

.cmd-card {
  &__title {
    display: -webkit-box;
    overflow: hidden;
    color: var(--td-brand-color);
    font-weight: 600;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    word-break: break-all;
  }

  &__sub {
    color: var(--td-text-color-placeholder);
    font-size: 12px;
  }

  &__content {
    height: 72px;
    overflow: hidden;
    color: var(--td-text-color-secondary);
    font-size: 13px;
    line-height: 24px;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
  }

  &__actions {
    display: flex;
    align-items: center;
  }
}

.cmd-tip {
  margin: 8px 0 0;
  color: var(--td-text-color-placeholder);
  font-size: 12px;
  line-height: 1.6;
}

.cmd-code {
  max-height: 240px;
  padding: 10px 12px;
  overflow: auto;
  background: #2d2d2d;
  color: #ccc;
  font-size: 12px;
  line-height: 18px;
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-all;
}

.cmd-preview {
  margin-top: 10px;
}

.cmd-output {
  max-height: 440px;
}

.cmd-alert {
  margin-bottom: 12px;
}

.cmd-error {
  margin-top: 8px;
  color: #d54941;
  font-size: 12px;
  white-space: pre-wrap;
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
  gap: 8px;
  align-items: center;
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
  gap: 8px;
  align-items: center;
  font-size: 13px;

  span {
    flex-shrink: 0;
    min-width: 64px;
    color: var(--td-text-color-secondary);
  }
}

.detail-title {
  margin: 16px 0 8px;
  font-size: 14px;
}

.console-dialog-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
