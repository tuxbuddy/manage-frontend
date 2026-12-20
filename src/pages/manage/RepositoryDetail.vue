<template>
  <!-- 仓库详情：复刻原版 detail.vue 五 Tab（概览/软件包/任务/节点分发/仓库配置）+
       头部操作（同步/发布/编辑/上传/回收/删除）+ 分片上传抽屉 + 活跃任务轮询。 -->
  <div v-if="repoLoaded && !repo" class="page-container">
    <t-empty title="仓库不存在或已被删除" />
    <div class="repo-missing-actions">
      <t-button variant="outline" @click="goBack">返回仓库列表</t-button>
    </div>
  </div>
  <div v-else class="page-container">
    <div class="repo-detail-header">
      <div class="repo-detail-header__left">
        <t-button variant="text" shape="square" @click="goBack">
          <template #icon><t-icon name="chevron-left" /></template>
        </t-button>
        <span class="repo-detail-header__name">{{ repo?.name || '…' }}</span>
        <t-tag v-if="repo" theme="primary" light variant="light-outline">{{ repo.package_format }}</t-tag>
        <t-tag v-if="repo" theme="default" light>{{ repo.arch }}</t-tag>
        <t-tag v-if="repo" :theme="repoStatusTheme(repo.status)" light>{{ repoStatusText(repo.status) }}</t-tag>
      </div>
      <t-space size="10px">
        <t-button variant="outline" @click="reloadAll">
          <template #icon><t-icon name="refresh" /></template>
          刷新
        </t-button>
        <t-button variant="outline" :loading="syncing" @click="onSync">同步</t-button>
        <t-button variant="outline" :loading="publishing" @click="onPublish">发布</t-button>
        <t-button variant="outline" @click="openEdit">编辑</t-button>
        <t-button v-if="repo?.allow_upload" theme="primary" @click="uploadVisible = true">
          <template #icon><t-icon name="upload" /></template>
          上传软件包
        </t-button>
        <t-dropdown
          :options="[
            { content: '回收旧版本', value: 'gc' },
            { content: '删除仓库', value: 'delete', theme: 'error' },
          ]"
          trigger="click"
          @click="onMoreAction"
        >
          <t-button variant="outline" shape="square">
            <template #icon><t-icon name="ellipsis" /></template>
          </t-button>
        </t-dropdown>
      </t-space>
    </div>

    <t-tabs v-model="activeTab">
      <t-tab-panel value="overview" label="概览">
        <div class="overview-metrics">
          <div class="overview-metric">
            <div class="overview-metric__label">软件包</div>
            <div class="overview-metric__num">{{ packageTotal }}</div>
          </div>
          <div class="overview-metric">
            <div class="overview-metric__label">发布版本</div>
            <div class="overview-metric__num">{{ revisionTotal }}</div>
          </div>
          <div class="overview-metric">
            <div class="overview-metric__label">上游源</div>
            <div class="overview-metric__num">{{ repo?.source_count ?? 0 }}</div>
          </div>
          <div class="overview-metric">
            <div class="overview-metric__label">当前发布</div>
            <div class="overview-metric__num overview-metric__num--small">
              <template v-if="currentRevision">{{ currentRevision.revision_key }}</template>
              <template v-else>尚未发布</template>
            </div>
          </div>
        </div>

        <t-collapse v-model="activePanels" class="overview-collapse">
          <t-collapse-panel value="config" header="低频配置">
            <t-descriptions :column="3" border>
              <t-descriptions-item label="系统/产品">{{ repo?.system_product || '-' }}</t-descriptions-item>
              <t-descriptions-item label="产品版本">{{ repo?.product_version || '-' }}</t-descriptions-item>
              <t-descriptions-item label="仓库类型">{{ repo?.type || '-' }}</t-descriptions-item>
              <t-descriptions-item label="镜像路径">{{ repo?.mirror_path }}</t-descriptions-item>
              <t-descriptions-item label="GPG 策略">{{ repo?.gpg_policy || '-' }}</t-descriptions-item>
              <t-descriptions-item label="同步模式">{{ repo?.sync_mode || '-' }}</t-descriptions-item>
              <t-descriptions-item label="允许上传">{{ repo?.allow_upload ? '是' : '否' }}</t-descriptions-item>
              <t-descriptions-item label="存储节点">{{ repo?.primary_storage_node_id || '-' }}</t-descriptions-item>
              <t-descriptions-item label="创建时间">{{ formatTime(repo?.created_at) }}</t-descriptions-item>
              <t-descriptions-item label="描述" :span="3">{{ repo?.description || '-' }}</t-descriptions-item>
            </t-descriptions>
          </t-collapse-panel>
          <t-collapse-panel value="schedule" header="定时同步">
            <div class="schedule-form">
              <t-space size="16px" align="center">
                <span>同步间隔（分钟）</span>
                <t-input-number v-model="schedule.interval_sec_min" :min="5" :max="1440" theme="column" style="width: 120px" />
                <t-switch v-model="schedule.enabled" :label="['启用', '停用']" />
                <t-button variant="outline" :loading="scheduleSaving" @click="saveSchedule">保存计划</t-button>
                <t-button v-if="schedule.enabled" variant="outline" @click="pauseSchedule">暂停</t-button>
                <t-button v-else variant="outline" @click="resumeSchedule">恢复</t-button>
              </t-space>
            </div>
          </t-collapse-panel>
        </t-collapse>
      </t-tab-panel>

      <t-tab-panel value="packages" :label="`软件包${quarantineCount ? `（隔离 ${quarantineCount}）` : ''}`">
        <t-radio-group v-model="packageView" variant="default-filled" @change="reloadPackages">
          <t-radio-button value="list">软件包清单</t-radio-button>
          <t-radio-button value="quarantine">隔离区{{ quarantineCount ? `（${quarantineCount}）` : '' }}</t-radio-button>
        </t-radio-group>
        <template v-if="packageView === 'list'">
          <SearchBox :show-query="false" class="package-search">
            <t-form-item label="关键字">
              <t-input v-model="packageKeyword" clearable placeholder="包名或摘要" @enter="reloadPackages" @clear="reloadPackages" />
            </t-form-item>
          </SearchBox>
          <t-table row-key="id" :data="packages" :columns="packageColumns" :loading="packagesLoading" stripe hover>
            <template #version="{ row }">
              {{ row.version }}<template v-if="row.release">-{{ row.release }}</template>
            </template>
            <template #checksum="{ row }">
              <code class="mono">{{ row.checksum?.slice(0, 8) }}</code>
            </template>
            <template #size="{ row }">{{ formatBytes(row.size) }}</template>
            <template #origin="{ row }">{{ originLabel(row.origin) }}</template>
            <template #created_at="{ row }">{{ row.created_at ? formatTime(row.created_at) : '-' }}</template>
          </t-table>
          <t-pagination
            v-model="packagePage"
            v-model:page-size="packagePageSize"
            :total="packageTotal"
            :page-size-options="[20, 50]"
            show-jumper
            style="margin-top: 12px; justify-content: flex-end"
            @change="reloadPackages"
          />
        </template>
        <template v-else>
          <t-table row-key="id" :data="quarantineList" :columns="quarantineColumns" :loading="quarantineLoading" stripe hover>
            <template #action="{ row }">
              <t-space size="8px" separator="|">
                <t-link theme="primary" @click="releasePackage(row)">解除隔离</t-link>
                <t-link theme="danger" @click="removePackage(row)">删除</t-link>
              </t-space>
            </template>
          </t-table>
        </template>
      </t-tab-panel>

      <t-tab-panel value="tasks" label="任务">
        <t-table row-key="id" :data="tasks" :columns="taskColumns" :loading="tasksLoading" stripe hover>
          <template #type="{ row }">{{ typeText(row.type) }}</template>
          <template #status="{ row }">
            <t-tag :theme="statusTheme(row.status)" light>{{ statusText(row.status) }}</t-tag>
          </template>
          <template #progress="{ row }">
            <t-progress v-if="row.total > 0" :value="row.succeeded / row.total" :label="`${row.succeeded}/${row.total}`" style="width: 120px" />
            <span v-else>-</span>
          </template>
          <template #created="{ row }">{{ formatTime(row.created_at) }}</template>
          <template #action="{ row }">
            <t-space size="8px" separator="|">
              <t-link theme="primary" @click="openTaskDetail(row)">详情</t-link>
              <t-link v-if="row.status === 'running' || row.status === 'pending'" theme="warning" @click="onCancelTask(row)">取消</t-link>
              <t-link v-if="row.status === 'failed' || row.status === 'canceled'" theme="primary" @click="onRetryTask(row)">重试</t-link>
            </t-space>
          </template>
        </t-table>
        <t-pagination
          v-model="taskPage"
          v-model:page-size="taskPageSize"
          :total="taskTotal"
          :page-size-options="[10, 20, 50]"
          style="margin-top: 12px; justify-content: flex-end"
          @change="loadTasks"
        />
      </t-tab-panel>

      <t-tab-panel value="distributions" label="节点分发">
        <div class="panel-toolbar">
          <span>把不可变发布版本分发到受管节点</span>
          <t-button theme="primary" :disabled="!currentRevision" @click="openDistribute">
            <template #icon><t-icon name="add" /></template>
            创建分发
          </t-button>
        </div>
        <t-alert v-if="!currentRevision" theme="warning">仓库发布首个版本后才能分发到节点。</t-alert>
        <t-table row-key="id" :data="distributions" :columns="distributionColumns" :loading="distributionsLoading" stripe hover>
          <template #revision="{ row }">
            <code class="mono">{{ row.revision_key?.slice(0, 8) }}</code>
          </template>
          <template #status="{ row }">
            <t-tag :theme="statusTheme(row.status)" light>{{ statusText(row.status) }}</t-tag>
          </template>
          <template #agent="{ row }">{{ row.agent_hostname }}（#{{ row.agent_id }}）</template>
          <template #created="{ row }">{{ formatTime(row.created_at) }}</template>
        </t-table>
      </t-tab-panel>

      <t-tab-panel value="config" label="仓库配置">
        <t-radio-group v-model="configView" variant="default-filled">
          <t-radio-button value="repo">Repo 配置</t-radio-button>
          <t-radio-button value="gpg">GPG 公钥与策略</t-radio-button>
        </t-radio-group>
        <template v-if="configView === 'repo'">
          <div class="panel-toolbar">
            <t-space size="10px" align="center">
              <t-select v-model="configRevision" clearable placeholder="当前发布版本" style="width: 220px" @change="loadNodeConfig">
                <t-option v-for="item in revisions" :key="item.id" :value="item.revision_key" :label="item.revision_key" />
              </t-select>
              <t-button variant="outline" @click="copyNodeConfig">复制配置</t-button>
              <t-button variant="outline" @click="downloadNodeConfig">下载</t-button>
            </t-space>
          </div>
          <t-loading :loading="nodeConfigLoading">
            <pre v-if="nodeConfigText" class="repo-config-pre">{{ nodeConfigText }}</pre>
            <div v-else class="task-log-empty">
              {{ !currentRevision ? '尚未发布，暂无 Repo 配置' : nodeConfigError ? `配置加载失败：${nodeConfigError}` : '正在加载 Repo 配置…' }}
            </div>
          </t-loading>
        </template>
        <template v-else>
          <t-alert theme="info">公钥只用于 RPM 包签名校验，私钥不进入控制面。</t-alert>
          <div class="panel-toolbar">
            <t-button variant="outline" @click="pickGpgKey">
              <template #icon><t-icon name="upload" /></template>
              注册公钥
            </t-button>
            <input ref="gpgInputRef" type="file" accept=".key,.asc,.pub,.pem" style="display: none" @change="onGpgFile" />
          </div>
          <t-table row-key="id" :data="gpgKeys" :columns="gpgColumns" :loading="gpgLoading" stripe hover>
            <template #created="{ row }">{{ formatTime(row.created_at) }}</template>
            <template #action="{ row }">
              <t-link theme="danger" @click="onDeleteGpgKey(row)">删除</t-link>
            </template>
          </t-table>
        </template>
      </t-tab-panel>
    </t-tabs>

    <!-- 编辑仓库 -->
    <t-dialog v-model:visible="editVisible" header="编辑仓库" :footer="false" width="560px" :close-on-overlay-click="false">
      <t-form :data="editForm" label-align="top" @submit="submitEdit">
        <t-form-item label="仓库名称">
          <t-input v-model="editForm.name" />
        </t-form-item>
        <t-form-item label="描述">
          <t-textarea v-model="editForm.description" :autosize="{ minRows: 3 }" />
        </t-form-item>
        <t-form-item label="启用仓库">
          <t-switch v-model="editForm.enabled" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="editVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="editSaving">保存</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>

    <!-- 上传软件包（分片 4MiB + 进度） -->
    <t-drawer v-model:visible="uploadVisible" header="上传软件包" size="480px" :footer="false" :close-on-overlay-click="false">
      <input ref="uploadInputRef" type="file" style="display: none" @change="onUploadFile" />
      <t-button theme="primary" block variant="outline" @click="uploadInputRef?.click()">
        <template #icon><t-icon name="add" /></template>
        选择 RPM/DEB 文件
      </t-button>
      <div v-if="uploadState.name" class="upload-progress">
        <div class="upload-progress__name">{{ uploadState.name }}（{{ formatBytes(uploadState.size) }}）</div>
        <t-progress :value="uploadState.percent" :status="uploadState.error ? 'error' : undefined" />
        <div class="upload-progress__hint">
          <template v-if="uploadState.error">{{ uploadState.error }}</template>
          <template v-else-if="uploadState.percent >= 100">校验入库中…</template>
          <template v-else>分片上传中（4 MiB/片）</template>
        </div>
        <t-space size="10px" style="margin-top: 10px">
          <t-button variant="outline" @click="uploadInputRef?.click()">重选文件</t-button>
          <t-button v-if="!uploadState.done" variant="outline" theme="danger" @click="abortUpload">取消上传</t-button>
        </t-space>
      </div>
    </t-drawer>

    <!-- 任务详情抽屉 -->
    <t-drawer v-model:visible="taskDrawerVisible" :header="`任务详情 #${currentTask?.id ?? ''}`" size="720px" :footer="false">
      <template v-if="currentTask">
        <t-descriptions :column="2" border>
          <t-descriptions-item label="类型">{{ typeText(currentTask.type) }}</t-descriptions-item>
          <t-descriptions-item label="状态">
            <t-tag :theme="statusTheme(currentTask.status)" light>{{ statusText(currentTask.status) }}</t-tag>
          </t-descriptions-item>
          <t-descriptions-item label="创建时间">{{ formatTime(currentTask.created_at) }}</t-descriptions-item>
          <t-descriptions-item label="结束时间">{{ formatTime(currentTask.finished_at) }}</t-descriptions-item>
          <t-descriptions-item label="摘要" :span="2">{{ currentTask.summary || '-' }}</t-descriptions-item>
        </t-descriptions>
        <div class="drawer-actions">
          <t-button variant="outline" @click="onDownloadTaskLogs(currentTask)">
            <template #icon><t-icon name="download" /></template>
            下载日志
          </t-button>
          <t-button v-if="canAnalyzeTask(currentTask)" variant="outline" :loading="aiLoading" @click="openAIAnalysis">
            <template #icon><t-icon name="chat" /></template>
            {{ aiAnalysis ? '查看分析' : 'AI 分析' }}
          </t-button>
        </div>
        <t-alert v-if="aiError" theme="error">{{ aiError }}</t-alert>
        <RepositoryAiAnalysisPanel
          v-if="taskDrawerVisible && aiAnalysis"
          :key="aiAnalysis.id"
          ref="aiPanelRef"
          :analysis-id="String(aiAnalysis.id)"
          :session-id="String(aiAnalysis.session_id)"
          :instruction="aiInstruction"
          hide-full-page
        />
        <pre v-if="taskDetailLogs" class="repo-config-pre">{{ taskDetailLogs }}</pre>
      </template>
    </t-drawer>

    <!-- 创建分发 -->
    <t-dialog v-model:visible="distributeVisible" header="创建分发" :footer="false" width="640px" :close-on-overlay-click="false">
      <t-form label-align="top" @submit="submitDistribute">
        <t-form-item label="发布版本">
          <t-select v-model="distributeForm.revision" :placeholder="currentRevision?.revision_key || '当前发布版本'">
            <t-option
              v-for="item in revisions"
              :key="item.id"
              :value="item.revision_key"
              :label="`${item.revision_key}（${item.package_count} 个包）`"
            />
          </t-select>
        </t-form-item>
        <t-form-item label="目标节点" help="分发会把版本目录与节点配置下发到所选节点">
          <t-select v-model="distributeForm.agent_ids" multiple :options="agentOptions" placeholder="选择受管节点" />
        </t-form-item>
        <div class="console-dialog-actions">
          <t-space size="10px">
            <t-button variant="outline" @click="distributeVisible = false">取消</t-button>
            <t-button theme="primary" type="submit" :loading="distributeSaving">创建分发任务</t-button>
          </t-space>
        </div>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch, watchEffect } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute, useRouter } from 'vue-router';
import { DialogPlugin } from 'tdesign-vue-next/es/dialog';
import { MessagePlugin } from 'tdesign-vue-next/es/message';
import {
  downloadFile,
  manageApi,
  repositoryApi,
  repositoryContentApi,
  repositoryExtraApi,
  repositoryAIApi,
  type Agent,
  type RepositoryAIAnalysis,
  type Repository,
  type RepositoryDistribution,
  type RepositoryPackage,
  type RepositoryRevision,
  type RepositoryTask,
  type StorageNode,
} from '@/manage/api';
import { formatBytes, formatTime, shortDigest } from '@/manage/format';
import { fetchAllPages } from '@/manage/fetchAll';
import { usePolling } from '@/manage/usePolling';
import SearchBox from '@/manage/components/SearchBox.vue';
import { publishPageSelection } from '@/manage/pageContext';
import RepositoryAiAnalysisPanel from '@/pages/repository/components/RepositoryAIAnalysisPanel.vue';

const route = useRoute();
const router = useRouter();
const repositoryId = computed(() => Number(route.params.id || 0));

const repo = ref<Repository | null>(null);
// 仓库单查失败且列表回退也未命中时置 true：展示空状态，避免继续向子资源接口打请求并重复弹错。
const repoLoaded = ref(false);
const activeTab = ref('overview');

// 页面上下文：仓库详情把当前仓库交给 AI（"这个仓库怎么同步"不用再贴 ID）。
watchEffect(() => {
  publishPageSelection(
    {
      kind: 'repository',
      repository_id: repositoryId.value || undefined,
      name: repo.value?.name,
      status: repo.value?.status,
    },
    `/manage/repositories/${repositoryId.value}`,
  );
});

const STATUS_TEXT: Record<string, { text: string; theme: 'success' | 'warning' | 'danger' | 'default' }> = {
  READY: { text: '可用', theme: 'success' },
  ready: { text: '可用', theme: 'success' },
  DRAFT_READY: { text: '草稿就绪', theme: 'warning' },
  EMPTY: { text: '暂无软件包', theme: 'default' },
  MIGRATION_REQUIRED: { text: '需要迁移', theme: 'warning' },
  disabled: { text: '已停用', theme: 'default' },
};
const TASK_TYPE: Record<string, string> = {
  sync: '远程同步',
  sync_upstream: '远程同步',
  upload: '内容上传',
  package_delete: '删除软件包',
  rebuild_metadata: '重建元数据',
  publish: '发布仓库',
  validate: '校验仓库',
  migrate: '迁移仓库',
  package_install: '安装软件包',
  check: '上游源检查',
  remote_sync: '远程同步',
  remote_publish: '远程发布',
};
const TASK_STATUS: Record<string, { text: string; theme: 'success' | 'danger' | 'warning' | 'primary' | 'default' }> = {
  pending: { text: '等待执行', theme: 'warning' },
  running: { text: '执行中', theme: 'primary' },
  success: { text: '已完成', theme: 'success' },
  partial_success: { text: '部分成功', theme: 'warning' },
  failed: { text: '失败', theme: 'danger' },
  timeout: { text: '超时', theme: 'danger' },
  canceled: { text: '已取消', theme: 'default' },
};

function repoStatusText(status?: string) {
  return STATUS_TEXT[status || '']?.text || status || '-';
}
function repoStatusTheme(status?: string) {
  return STATUS_TEXT[status || '']?.theme || 'default';
}
function typeText(type: string) {
  return TASK_TYPE[type] || type;
}
function statusText(status: string) {
  return TASK_STATUS[status]?.text || status;
}
function statusTheme(status: string) {
  return TASK_STATUS[status]?.theme || 'default';
}

async function loadRepo() {
  // 直接打开或刷新详情页时 URL 上没有 project_id，原来按项目列表拉再 find 会拿到 null，
  // 且请求异常会中断 reloadAll()，整页静默空白（名称/创建时间为空、软件包 0 条、无任何报错）。
  // 优先按 id 单查，失败再回退到列表扫描；本函数不再向外抛错，避免拖垮后续加载。
  try {
    try {
      const data = await repositoryApi.get(repositoryId.value);
      repo.value = data.repository || null;
      return;
    } catch {
      // 落到下面的回退逻辑
    }
    const projectId = Number(route.query.project_id || 0);
    if (!projectId) {
      repo.value = null;
      return;
    }
    try {
      // 回退路径：按 id 单查失败时扫列表。服务端分页上限 100（issue #24），
      // 按 100/页循环取全量，不再 page_size:200 静默截断。
      const result = await fetchAllPages((page, pageSize) =>
        repositoryApi.list(projectId, { page, page_size: pageSize }),
      );
      repo.value = result.items.find((item) => item.id === repositoryId.value) || null;
    } catch {
      repo.value = null;
    }
  } finally {
    repoLoaded.value = true;
  }
}

async function reloadAll() {
  await loadRepo();
  // 仓库不存在：只展示空状态，不再并行请求软件包/任务/版本/分发（否则每个 404 各弹一次错）。
  if (!repo.value) return;
  const jobs = [reloadPackages(), loadTasks(), loadRevisions(), loadDistributions()];
  // 只有用户看过计划面板才刷新它，避免回到页面就产生 404。
  if (scheduleLoaded.value) jobs.push(loadSchedule());
  await Promise.all(jobs);
}

// ---------- 概览 ----------
const schedule = reactive({ interval_sec_min: 30, enabled: false });
const scheduleSaving = ref(false);
/** 概览折叠面板：定时同步默认收起，展开才请求计划——否则每个仓库都会打一条
 *  /sync-schedule 404（未配置计划时后端就是 404），浏览器网络面板长期有噪音。 */
const activePanels = ref<Array<string | number>>(['config']);
const scheduleLoaded = ref(false);

watch(activePanels, (panels) => {
  const open = Array.isArray(panels) ? panels.includes('schedule') : panels === 'schedule';
  if (open && !scheduleLoaded.value) {
    scheduleLoaded.value = true;
    void loadSchedule();
  }
});

async function loadSchedule() {
  try {
    const data = await repositoryExtraApi.getSchedule(repositoryId.value);
    const raw = data.schedule as { interval_sec?: number; enabled?: boolean };
    if (raw) {
      schedule.interval_sec_min = Math.round((raw.interval_sec || 1800) / 60);
      schedule.enabled = Boolean(raw.enabled);
    }
  } catch {
    // 无计划时保持默认
  }
}

async function saveSchedule() {
  scheduleSaving.value = true;
  try {
    await repositoryExtraApi.upsertSchedule(repositoryId.value, {
      interval_sec: schedule.interval_sec_min * 60,
      enabled: schedule.enabled,
    });
    MessagePlugin.success('定时同步计划已保存');
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    scheduleSaving.value = false;
  }
}

async function pauseSchedule() {
  try {
    await repositoryExtraApi.pauseSchedule(repositoryId.value);
    schedule.enabled = false;
    MessagePlugin.success('定时同步已暂停');
  } catch (error: any) {
    notifyError(error, '操作失败');
  }
}

async function resumeSchedule() {
  try {
    await repositoryExtraApi.resumeSchedule(repositoryId.value);
    schedule.enabled = true;
    MessagePlugin.success('定时同步已恢复');
  } catch (error: any) {
    notifyError(error, '操作失败');
  }
}

// ---------- 软件包 ----------
const packageView = ref('list');
const packages = ref<RepositoryPackage[]>([]);
const packageTotal = ref(0);
const packagePage = ref(1);
const packagePageSize = ref(20);
const packageKeyword = ref('');
const packagesLoading = ref(false);
const quarantineList = ref<Array<Record<string, any>>>([]);
const quarantineLoading = ref(false);
const quarantineCount = computed(() => quarantineList.value.length);

const packageColumns = [
  { colKey: 'name', title: '软件包', width: 260, ellipsis: true },
  { colKey: 'version', title: '版本', width: 180 },
  { colKey: 'arch', title: '架构', width: 110 },
  { colKey: 'origin', title: '来源', width: 90 },
  { colKey: 'checksum', title: 'SHA-256', width: 110 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'size', title: '大小', width: 110 },
  { colKey: 'created_at', title: '入库时间', width: 170 },
];

const quarantineColumns = [
  { colKey: 'filename', title: '文件', ellipsis: true },
  { colKey: 'reason', title: '拒绝原因', ellipsis: true },
  { colKey: 'created_at', title: '时间' },
  { colKey: 'action', title: '操作', width: 170 },
];

async function reloadPackages() {
  if (packageView.value === 'quarantine') {
    await loadQuarantine();
    return;
  }
  packagesLoading.value = true;
  try {
    const data = await repositoryApi.listPackages(repositoryId.value, {
      page: packagePage.value,
      page_size: packagePageSize.value,
      keyword: packageKeyword.value || undefined,
    });
    packages.value = data.list || [];
    packageTotal.value = data.total || 0;
  } catch (error: any) {
    notifyError(error, '加载软件包失败');
  } finally {
    packagesLoading.value = false;
  }
}

async function loadQuarantine() {
  quarantineLoading.value = true;
  try {
    const data = await repositoryExtraApi.listQuarantine(repositoryId.value);
    quarantineList.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载隔离区失败');
  } finally {
    quarantineLoading.value = false;
  }
}

async function releasePackage(row: Record<string, any>) {
  try {
    await repositoryExtraApi.release(repositoryId.value, row.id);
    MessagePlugin.success('已解除隔离');
    loadQuarantine();
  } catch (error: any) {
    notifyError(error, '操作失败');
  }
}

async function removePackage(row: Record<string, any>) {
  const dialog = DialogPlugin.confirm({
    header: '删除软件包',
    body: '删除会创建一个删除任务，从当前版本移除该包。确认继续？',
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await repositoryExtraApi.removePackage(repositoryId.value, row.id);
        MessagePlugin.success('删除任务已创建');
        dialog.destroy();
        loadQuarantine();
        loadTasks();
      } catch (error: any) {
        notifyError(error, '操作失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

// ---------- 任务 ----------
const tasks = ref<RepositoryTask[]>([]);
const taskTotal = ref(0);
const taskPage = ref(1);
const taskPageSize = ref(10);
const tasksLoading = ref(false);
const taskDrawerVisible = ref(false);
const currentTask = ref<RepositoryTask | null>(null);
const taskDetailLogs = ref('');

// 仓库 AI 辅助分析（REST：/repositories/:id/ai-analysis，会话由控制面创建）
const aiAnalysis = ref<RepositoryAIAnalysis | null>(null);
const aiInstruction = ref('');
const aiLoading = ref(false);
const aiError = ref('');
const aiPanelRef = ref<InstanceType<typeof RepositoryAiAnalysisPanel> | null>(null);

/** 只有失败/部分成功的任务值得做辅助分析。 */
function canAnalyzeTask(task: RepositoryTask | null): boolean {
  const status = String(task?.status || '').toLowerCase();
  return status === 'failed' || status === 'partial_success';
}

function resetAIAnalysis() {
  aiAnalysis.value = null;
  aiInstruction.value = '';
  aiError.value = '';
}

/** 创建分析会话并展开嵌入面板；会话 id 由控制面返回（v2 会沿用该 id）。 */
async function openAIAnalysis() {
  if (!repo.value || aiLoading.value) return;
  // 已创建过分析：滚动到面板即可，重复创建要再等 20 多秒且会多一条分析记录。
  if (aiAnalysis.value) {
    await nextTick();
    aiPanelRef.value?.focusAnalysis();
    return;
  }
  aiLoading.value = true;
  aiError.value = '';
  try {
    const response = await repositoryAIApi.analyze(repo.value.id);
    const analysis = response?.analysis;
    if (!analysis?.id || !analysis.session_id) throw new Error('分析会话返回不完整');
    aiAnalysis.value = analysis;
    aiInstruction.value = analysis.question || '请分析这个仓库的健康状况，并给出下一步排查命令。';
    await nextTick();
    aiPanelRef.value?.focusAnalysis();
  } catch (error) {
    aiError.value = error instanceof Error ? error.message : '创建 AI 分析失败';
  } finally {
    aiLoading.value = false;
  }
}

const taskColumns = [
  { colKey: 'id', title: 'ID', width: 80 },
  { colKey: 'type', title: '类型', width: 120 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'progress', title: '进度', width: 140 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'created', title: '创建时间', width: 170 },
  { colKey: 'action', title: '操作', width: 130 },
];

async function loadTasks() {
  tasksLoading.value = true;
  try {
    await refreshTasks();
    // 有在途任务保持 5s 静默轮询（start 已运行时为 no-op），空闲停轮（issue #25）。
    if (hasActiveRepoTasks()) taskPoller.start();
    else taskPoller.stop();
  } catch (error: any) {
    notifyError(error, '加载任务失败');
  } finally {
    tasksLoading.value = false;
  }
}

function hasActiveRepoTasks(): boolean {
  return tasks.value.some((row) => row.status === 'running' || row.status === 'pending');
}

async function refreshTasks() {
  const data = await repositoryApi.listTasks(repositoryId.value, { page: taskPage.value, page_size: taskPageSize.value });
  tasks.value = data.list || [];
  taskTotal.value = data.total || 0;
}

// 5s 静默轮询（issue #25）改 usePolling：不再每轮置 loading 闪表格，
// in-flight 守卫 / document.hidden 暂停 / 恢复可见补拉 / 卸载清理由 usePolling 统一负责。
const taskPoller = usePolling(
  async () => {
    await refreshTasks();
    if (!hasActiveRepoTasks()) return false;
  },
  { interval: 5000, backoffBase: 5000, immediate: false },
);

async function openTaskDetail(row: RepositoryTask) {
  currentTask.value = row;
  taskDetailLogs.value = '';
  resetAIAnalysis();
  taskDrawerVisible.value = true;
  try {
    const data = await repositoryContentApi.taskLogs(repositoryId.value, row.id);
    taskDetailLogs.value = (data.list || [])
      .map((entry) => `[${formatTime(entry.created_at as number)}] [${entry.level}] ${entry.message}`)
      .join('\n');
  } catch {
    taskDetailLogs.value = '';
  }
}

async function onCancelTask(row: RepositoryTask) {
  try {
    await repositoryExtraApi.cancelTask(repositoryId.value, row.id);
    MessagePlugin.success(row.status === 'pending' ? '任务已取消' : '取消请求已提交，等待安全停止');
    loadTasks();
  } catch (error: any) {
    notifyError(error, '取消失败');
  }
}

async function onRetryTask(row: RepositoryTask) {
  try {
    const data = await repositoryExtraApi.retryTask(repositoryId.value, row.id);
    MessagePlugin.success(`重试任务已创建：${data.task?.id ?? row.id}`);
    loadTasks();
  } catch (error: any) {
    notifyError(error, '重试失败');
  }
}

async function onDownloadTaskLogs(row: RepositoryTask) {
  try {
    await downloadFile(repositoryContentApi.taskLogsUrl(repositoryId.value, row.id), `repository-task-${row.id}-logs.tar.gz`);
  } catch (error: any) {
    notifyError(error, '下载失败');
  }
}

// ---------- 版本 / 分发 ----------
const revisions = ref<RepositoryRevision[]>([]);
const currentRevision = computed(() => revisions.value.find((item) => item.status === 'current') || revisions.value[0] || null);
const revisionTotal = ref(0);
const distributions = ref<RepositoryDistribution[]>([]);
const distributionsLoading = ref(false);
const agents = ref<Agent[]>([]);

const distributionColumns = [
  { colKey: 'id', title: 'ID', width: 80 },
  { colKey: 'revision', title: '发布版本', width: 130 },
  { colKey: 'agent', title: '目标节点', width: 220, ellipsis: true },
  { colKey: 'status', title: '状态', width: 110 },
  { colKey: 'message', title: '结果', ellipsis: true },
  { colKey: 'created', title: '创建时间', width: 170 },
];

async function loadRevisions() {
  try {
    const data = await repositoryApi.listRevisions(repositoryId.value, { page: 1, page_size: 50 });
    revisions.value = data.list || [];
    revisionTotal.value = data.total || 0;
  } catch {
    revisions.value = [];
  }
}

async function loadDistributions() {
  distributionsLoading.value = true;
  try {
    const data = await repositoryApi.listDistributions(repositoryId.value, { page: 1, page_size: 100 });
    distributions.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载分发记录失败');
  } finally {
    distributionsLoading.value = false;
  }
}

const agentOptions = computed(() =>
  agents.value.map((agent) => ({
    value: agent.id,
    label: `${agent.hostname || agent.ip}（${agent.ip}）`,
  })),
);

const distributeVisible = ref(false);
const distributeSaving = ref(false);
const distributeForm = reactive({ revision: '', agent_ids: [] as number[] });

function openDistribute() {
  distributeForm.revision = '';
  distributeForm.agent_ids = [];
  distributeVisible.value = true;
}

async function submitDistribute() {
  if (!distributeForm.agent_ids.length) {
    MessagePlugin.warning('请选择目标节点');
    return;
  }
  distributeSaving.value = true;
  try {
    await repositoryApi.createDistribution(repositoryId.value, {
      agent_ids: distributeForm.agent_ids,
      revision: distributeForm.revision || undefined,
    });
    MessagePlugin.success('分发任务已创建');
    distributeVisible.value = false;
    loadDistributions();
  } catch (error: any) {
    notifyError(error, '创建失败');
  } finally {
    distributeSaving.value = false;
  }
}

// ---------- 仓库配置 ----------
const configView = ref('repo');
const configRevision = ref('');
const nodeConfigLoading = ref(false);
const nodeConfigText = ref('');
const nodeConfigError = ref('');
const gpgKeys = ref<Array<Record<string, any>>>([]);
const gpgLoading = ref(false);
const gpgInputRef = ref<HTMLInputElement>();

const gpgColumns = [
  { colKey: 'key_id', title: 'Key ID', width: 180 },
  { colKey: 'fingerprint', title: '指纹', ellipsis: true },
  { colKey: 'created', title: '注册时间', width: 170 },
  { colKey: 'action', title: '操作', width: 90 },
];

async function loadNodeConfig() {
  nodeConfigLoading.value = true;
  nodeConfigError.value = '';
  try {
    const data = await repositoryApi.getNodeConfig(repositoryId.value, configRevision.value || undefined);
    const parts: string[] = [];
    (data.config?.files || []).forEach((file) => {
      parts.push(`# ${file.path}\n${file.content}`);
    });
    if (data.config?.commands?.length) {
      parts.push(`# 应用命令\n${data.config.commands.join('\n')}`);
    }
    nodeConfigText.value = parts.join('\n\n');
  } catch (error: any) {
    nodeConfigText.value = '';
    nodeConfigError.value = error?.message || '加载失败';
  } finally {
    nodeConfigLoading.value = false;
  }
}

async function copyNodeConfig() {
  try {
    await navigator.clipboard.writeText(nodeConfigText.value);
    MessagePlugin.success('Repo 配置已复制');
  } catch {
    MessagePlugin.error('复制失败');
  }
}

async function downloadNodeConfig() {
  const blob = new Blob([nodeConfigText.value], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${repo.value?.name || 'repository'}.repo`;
  a.click();
  URL.revokeObjectURL(url);
}

async function loadGpgKeys() {
  gpgLoading.value = true;
  try {
    const data = await repositoryExtraApi.listGPGKeys(repositoryId.value);
    gpgKeys.value = (data.list || []).map((item: any) => ({
      ...item,
      created: item.created_at,
    }));
  } catch {
    gpgKeys.value = [];
  } finally {
    gpgLoading.value = false;
  }
}

function pickGpgKey() {
  gpgInputRef.value?.click();
}

async function onGpgFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    MessagePlugin.warning('公钥文件大小必须在 1 B 至 1 MiB 之间');
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      await repositoryExtraApi.createGPGKey(repositoryId.value, { public_key: String(reader.result || '') });
      MessagePlugin.success('GPG 公钥已注册');
      loadGpgKeys();
    } catch (error: any) {
      notifyError(error, '注册失败');
    }
  };
  reader.readAsText(file);
  (event.target as HTMLInputElement).value = '';
}

function onDeleteGpgKey(row: Record<string, any>) {
  const dialog = DialogPlugin.confirm({
    header: '删除 GPG 公钥',
    body: '当前发布版本仍有软件包时，系统会拒绝删除正在使用的公钥。确认删除？',
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await repositoryExtraApi.deleteGPGKey(repositoryId.value, row.id);
        MessagePlugin.success('GPG 公钥已删除');
        dialog.destroy();
        loadGpgKeys();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

// ---------- 头部操作 ----------
const syncing = ref(false);
const publishing = ref(false);

async function onSync() {
  syncing.value = true;
  try {
    const data = await repositoryApi.triggerSync(repositoryId.value);
    MessagePlugin.success(`同步任务已创建：${data.task?.id ?? ''}`);
    activeTab.value = 'tasks';
    loadTasks();
  } catch (error: any) {
    notifyError(error, '同步失败');
  } finally {
    syncing.value = false;
  }
}

async function onPublish() {
  publishing.value = true;
  try {
    const data = await repositoryApi.publish(repositoryId.value);
    MessagePlugin.success(`发布任务已创建：${data.task?.id ?? ''}`);
    activeTab.value = 'tasks';
    loadTasks();
  } catch (error: any) {
    notifyError(error, '发布失败');
  } finally {
    publishing.value = false;
  }
}

function onMoreAction(item: { value: string }) {
  if (item.value === 'gc') {
    DialogPlugin.confirm({
      header: '回收旧版本',
      body: '将清理历史发布版本目录（保留当前发布版本）。确认继续？',
      confirmBtn: '回收',
      cancelBtn: '取消',
      onConfirm: async () => {
        try {
          const data = await repositoryApi.gcRevisions(repositoryId.value);
          MessagePlugin.success(`已回收 ${data.removed ?? 0} 个旧版本`);
          loadRevisions();
        } catch (error: any) {
          notifyError(error, '回收失败');
        }
      },
    });
  } else if (item.value === 'delete') {
    const dialog = DialogPlugin.confirm({
      header: '删除仓库',
      body: `确定删除仓库「${repo.value?.name}」？该操作不可恢复。`,
      confirmBtn: { content: '删除', theme: 'danger' },
      cancelBtn: '取消',
      onConfirm: async () => {
        try {
          await repositoryExtraApi.remove(repositoryId.value);
          MessagePlugin.success('仓库已删除');
          dialog.destroy();
          goBack();
        } catch (error: any) {
          notifyError(error, '删除失败');
        }
      },
      onClose: () => dialog.destroy(),
    });
  }
}

const editVisible = ref(false);
const editSaving = ref(false);
const editForm = reactive({ name: '', description: '', enabled: true });

function openEdit() {
  Object.assign(editForm, {
    name: repo.value?.name || '',
    description: repo.value?.description || '',
    enabled: repo.value?.status !== 'disabled',
  });
  editVisible.value = true;
}

async function submitEdit() {
  editSaving.value = true;
  try {
    await repositoryApi.update(repositoryId.value, {
      name: editForm.name,
      description: editForm.description,
      status: editForm.enabled ? 'enabled' : 'disabled',
    });
    MessagePlugin.success('仓库已更新');
    editVisible.value = false;
    loadRepo();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    editSaving.value = false;
  }
}

// ---------- 分片上传 ----------
const uploadVisible = ref(false);
const uploadInputRef = ref<HTMLInputElement>();
const uploadState = reactive({ name: '', size: 0, percent: 0, error: '', done: false });
const CHUNK_SIZE = 4 * 1024 * 1024;

async function onUploadFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  (event.target as HTMLInputElement).value = '';
  Object.assign(uploadState, { name: file.name, size: file.size, percent: 0, error: '', done: false });
  let uploadId = 0;
  try {
    const begin = await repositoryContentApi.beginUpload(repositoryId.value, {
      filename: file.name,
      size: file.size,
      chunk_size: CHUNK_SIZE,
    });
    uploadId = begin.upload.id;
    const chunks = Math.ceil(file.size / CHUNK_SIZE);
    for (let index = 0; index < chunks; index += 1) {
      const blob = file.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
      await repositoryContentApi.putChunk(repositoryId.value, uploadId, index, blob);
      uploadState.percent = Math.round(((index + 1) / chunks) * 95);
    }
    await repositoryContentApi.completeUpload(repositoryId.value, uploadId);
    uploadState.percent = 100;
    uploadState.done = true;
    MessagePlugin.success('上传完成，已入库');
    reloadPackages();
  } catch (error: any) {
    uploadState.error = error?.message || '上传失败';
    if (uploadId) {
      try {
        await repositoryContentApi.abortUpload(repositoryId.value, uploadId);
      } catch {
        // 忽略清理失败
      }
    }
  }
}

async function abortUpload() {
  MessagePlugin.info('已取消');
  uploadVisible.value = false;
}

function goBack() {
  router.push({ path: '/manage/repositories', query: route.query.project_id ? { project_id: route.query.project_id } : {} });
}

onMounted(async () => {
  try {
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const agentResult = await fetchAllPages((page, pageSize) =>
      manageApi.listAgents({ page, page_size: pageSize }),
    );
    agents.value = agentResult.items;
  } catch {
    agents.value = [];
  }
  await reloadAll();
  if (!repo.value) return;
  await loadGpgKeys();
  // 已发布仓库直接展示当前发布版本的 Repo 配置，避免「尚未发布」的误导空态。
  if (currentRevision.value) await loadNodeConfig();
});
watch(activeTab, (tab) => {
  if (tab === 'config' && !nodeConfigText.value && !nodeConfigLoading.value && currentRevision.value) {
    loadNodeConfig();
  }
});

// 包来源：库里存的是 sync / upload，界面上按中文显示；缺失时显示 '-' 而不是空白。
const ORIGIN_LABEL: Record<string, string> = { sync: '同步', upload: '上传' };
function originLabel(origin?: string): string {
  return ORIGIN_LABEL[origin || ''] || origin || '-';
}

</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.repo-missing-actions {
  display: flex;
  justify-content: center;
  margin-top: 12px;
}

.repo-detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0 14px;

  &__left {
    display: flex;
    gap: 8px;
    align-items: center;
    // 仓库名不折行：窄视口下省略号而不是把名字拆成两行（oc9-base-/x86_64）
    min-width: 0;
  }

  &__name {
    font-size: 18px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.overview-metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 12px;
}

.overview-metric {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  &__label {
    margin-bottom: 4px;
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }

  &__num {
    font-size: 26px;
    font-weight: 600;

    &--small {
      font-size: 15px;
      line-height: 32px;
      word-break: break-all;
    }
  }
}

.overview-collapse {
  margin-top: 4px;
}

.schedule-form {
  padding-top: 4px;
}

.package-search {
  margin-top: 12px;
}

.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0;
}

.mono {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
}

.repo-config-pre,
.task-log-pre {
  max-height: 480px;
  padding: 12px;
  overflow: auto;
  font-size: 12px;
  line-height: 18px;
  background: var(--td-gray-color-14, #1c1f23);
  color: #e6e8ea;
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-all;
}

.drawer-actions {
  margin: 14px 0;
}

.upload-progress {
  margin-top: 16px;

  &__name {
    margin-bottom: 8px;
    font-size: 13px;
    word-break: break-all;
  }

  &__hint {
    margin-top: 6px;
    color: var(--td-text-color-secondary);
    font-size: 12px;
  }
}

.task-log-empty {
  padding: 24px 0;
  color: var(--td-text-color-placeholder);
  text-align: center;
}
</style>
