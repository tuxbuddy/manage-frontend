<template>
  <el-card shadow="never" title="仓库运维">
    <!-- IA 引导（r47 评测）：本页是仓库域聚合视图（旧合并页），常规动线已拆分到
         仓库管理 / 任务总览 / 仓库节点 / 上游源 四个专用页；不删功能，只给指路。 -->
    <el-alert
      type="info"
      class="ops-guide"
      message="本页为仓库域聚合视图：常用操作建议使用左侧「仓库管理 / 任务总览 / 仓库节点 / 上游源」专用页面，本页保留全部进阶能力。"/>
    <template #actions>
      <el-select v-model="projectId" style="width: 200px" placeholder="项目" @change="loadRepositories">
        <el-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name"/>
      </el-select>
      <el-select v-model="repositoryId" style="width: 220px" placeholder="仓库" @change="loadAll">
        <el-option v-for="repo in repositories" :key="repo.id" :value="repo.id" :label="`${repo.name}（${repo.package_format}）`"/>
      </el-select>
      <el-button plain :loading="loading" @click="loadAll">刷新</el-button>
      <el-button plain :disabled="!repositoryId" @click="syncAsync">后台同步</el-button>
      <el-button plain :disabled="!repositoryId" @click="publishAsync">后台发布</el-button>
      <el-button plain :disabled="!repositoryId" @click="openAI">AI 分析</el-button>
      <el-button v-if="repositoryId" text size="small" @click="downloadDistributions">分发导出</el-button>
      <el-button type="danger" plain :disabled="!repositoryId" @click="removeRepository">删除仓库</el-button>
    </template>

    <el-empty v-if="!repositoryId" description="请选择项目和仓库"/>
    <template v-else>
      <el-row :gutter="16">
        <el-col :span="6">
          <el-card shadow="never" title="定时同步" >
            <el-form :model="scheduleForm" label-position="top" @submit.prevent="saveSchedule">
              <el-form-item label="间隔（秒，最小 60）">
                <el-input-number v-model="scheduleForm.interval_sec" :min="60" :step="60" style="width: 100%"/>
              </el-form-item>
              <el-form-item label="启用">
                <el-switch v-model="scheduleForm.enabled"/>
              </el-form-item>
              <div class="manage-dialog-actions">
                <el-button type="primary" native-type="submit" :loading="scheduleSaving">保存</el-button>
                <el-button plain @click="pauseSchedule">暂停</el-button>
                <el-button plain @click="resumeSchedule">恢复</el-button>
              </div>
            </el-form>
            <p v-if="schedule" class="manage-tip">
              下次执行：{{ formatTime(schedule.next_run_at as number) }}；上次：{{ schedule.last_run_at ? formatTime(schedule.last_run_at as number) : '-' }}
            </p>
          </el-card>
        </el-col>
        <el-col :span="6">
          <el-card shadow="never" title="包安装" >
            <el-form :model="installForm" label-position="top" @submit.prevent="installPackages">
              <el-form-item label="目标节点">
                <el-select v-model="installForm.agent_ids" multiple filterable clearable>
                  <el-option v-for="agent in agents" :key="agent.id" :value="agent.id"
                    :label="`${agent.hostname || agent.ip}（${agent.ip}）`"/>
                </el-select>
              </el-form-item>
              <el-form-item label="包名（逗号/换行分隔）">
                <el-input v-model="installForm.packagesText" :autosize="{ minRows: 2, maxRows: 4 }" type="textarea" />
              </el-form-item>
              <el-form-item label="动作">
                <el-select v-model="installForm.action">
                  <el-option value="install" label="安装"/>
                  <el-option value="remove" label="卸载"/>
                </el-select>
              </el-form-item>
              <el-button type="primary" native-type="submit" :loading="installing">下发安装任务</el-button>
            </el-form>
          </el-card>
        </el-col>
      </el-row>

      <el-card shadow="never" title="存储节点"  class="manage-section">
        <div class="manage-toolbar">
          <el-button plain @click="openNode">新建节点</el-button>
        </div>
        <MTable row-key="id" size="small" :data="storageNodes" :columns="nodeColumns">
          <template #node_action="{ row }">
            <el-space size="small">
              <el-button text size="small" @click="probeNode(row)">探测</el-button>
              <el-button text size="small" @click="preflightNode(row)">预检</el-button>
              <el-button text size="small" @click="migrateNode(row)">迁移</el-button>
              <el-button v-if="row.kind === 'remote'" text size="small" @click="syncRemoteNode(row)">远程同步</el-button>
              <el-button v-if="row.kind === 'remote'" text size="small" @click="publishRemoteNode(row)">远程发布</el-button>
              <el-button text size="small" @click="createEnrollment(row)">注册令牌</el-button>
              <el-button text size="small" @click="distributeNode(row)">分发最新版本</el-button>
              <el-button text size="small" type="danger" @click="removeNode(row)">删除</el-button>
            </el-space>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="远程节点任务"  class="manage-section">
        <el-empty v-if="nodeTasks.length === 0" description="暂无远程节点任务"/>
        <MTable v-else row-key="id" size="small" :data="nodeTasks" :columns="nodeTaskColumns">
          <template #node_task_progress="{ row }">
            <el-progress :percentage="Number(row.progress || 0)" size="small"/>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="GPG 公钥"  class="manage-section">
        <div class="manage-toolbar">
          <el-input v-model="gpgName" placeholder="密钥名称（可选）" style="width: 160px"/>
          <el-button plain @click="openGPG">登记公钥</el-button>
        </div>
        <MTable row-key="id" size="small" :data="gpgKeys" :columns="gpgColumns">
          <template #gpg_action="{ row }">
            <el-button text size="small" type="danger" @click="removeGPG(row.id)">删除</el-button>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="签名密钥"  class="manage-section">
        <el-empty v-if="signingKeys.length === 0" description="暂无签名记录（发布时未配置签名密钥）"/>
        <MTable v-else row-key="key_id" size="small" :data="signingKeys" :columns="signingKeyColumns">
          <template #current="{ row }">
            <el-tag v-if="row.current" type="success" effect="light">当前</el-tag>
            <span v-else>-</span>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="包上传"  class="manage-section">
        <div class="manage-toolbar">
          <input ref="packageFileInput" type="file" hidden @change="onPackageFile" />
          <el-button plain @click="packageFileInput?.click()">选择包文件</el-button>
          <span class="manage-tip">{{ packageFile?.name || '未选择文件' }}</span>
          <el-input v-model="uploadForm.name" placeholder="包名（可选）" style="width: 160px"/>
          <el-input v-model="uploadForm.version" placeholder="版本（可选）" style="width: 130px"/>
          <el-input v-model="uploadForm.release" placeholder="Release（可选）" style="width: 130px"/>
          <el-input v-model="uploadForm.arch" placeholder="架构（可选）" style="width: 120px"/>
          <el-button type="primary" :disabled="!packageFile" :loading="uploadingPkg" @click="uploadPackage">
            上传
          </el-button>
        </div>
        <el-progress v-if="uploadingPkg" :percentage="uploadPercent"/>
      </el-card>

      <el-card shadow="never" title="上游模板"  class="manage-section">
        <div class="manage-toolbar">
          <el-button plain @click="openProfile">新建模板</el-button>
        </div>
        <MTable row-key="id" size="small" :data="profiles" :columns="profileColumns">
          <template #profile_action="{ row }">
            <el-space size="small">
              <el-button text size="small" @click="editProfile(row)">编辑</el-button>
              <el-button text size="small" type="danger" @click="removeProfile(row)">删除</el-button>
            </el-space>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="节点物料"  class="manage-section">
        <div class="manage-toolbar">
          <el-button plain @click="openNodeArtifact">上传物料</el-button>
        </div>
        <MTable row-key="id" size="small" :data="nodeArtifacts" :columns="nodeArtifactColumns">
          <template #artifact_action="{ row }">
            <el-space size="small">
              <el-button text size="small" @click="downloadNodeArtifact(row)">下载</el-button>
              <el-button text size="small" type="danger" @click="removeNodeArtifact(row)">删除</el-button>
            </el-space>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="AI 分析"  class="manage-section">
        <MTable row-key="id" size="small" :data="aiAnalyses" :columns="aiColumns">
          <template #ai_answer="{ row }">
            <el-link underline="never" type="primary" @click="showAI(row)">查看分析</el-link>
          </template>
          <template #ai_feedback="{ row }">
            <el-space size="small">
              <el-input v-model="row.feedbackDraft" placeholder="反馈" size="small" style="width: 180px"/>
              <el-button text size="small" @click="submitAIFeedback(row)">提交</el-button>
            </el-space>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="注册 allowlist"  class="manage-section">
        <div class="manage-toolbar">
          <el-input v-model="allowForm.pattern" placeholder="IP / 主机名 / 通配符" style="width: 220px"/>
          <el-input v-model="allowForm.note" placeholder="备注" style="width: 200px"/>
          <el-button plain @click="createAllowlist">添加</el-button>
        </div>
        <MTable row-key="id" size="small" :data="allowlists" :columns="allowColumns">
          <template #allow_action="{ row }">
            <el-button text size="small" type="danger" @click="removeAllowlist(row)">删除</el-button>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="安装源"  class="manage-section">
        <div class="manage-toolbar">
          <el-input v-model="installSourceForm.name" placeholder="名称" style="width: 180px"/>
          <el-input v-model="installSourceForm.url" placeholder="URL" style="width: 320px"/>
          <el-button plain @click="createInstallSource">添加</el-button>
        </div>
        <MTable row-key="id" size="small" :data="installSources" :columns="installSourceColumns">
          <template #source_action="{ row }">
            <el-button text size="small" type="danger" @click="removeInstallSource(row)">删除</el-button>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="任务"  class="manage-section">
        <MTable row-key="id" size="small" :data="tasks" :columns="taskColumns">
          <template #task_action="{ row }">
            <el-space size="small">
              <el-button text size="small" @click="openTask(row)">日志</el-button>
              <el-button text size="small" @click="downloadDiagnosis(row.id)">诊断</el-button>
              <el-button text size="small" @click="downloadTaskLogs(row.id)">下载日志</el-button>
              <el-button v-if="['running','pending'].includes(row.status)" text size="small" type="danger" @click="cancelTask(row)">取消</el-button>
              <el-button v-if="['failed','partial','canceled'].includes(row.status)" text size="small" @click="retryTask(row)">重试</el-button>
            </el-space>
          </template>
        </MTable>
      </el-card>

      <el-card shadow="never" title="包索引"  class="manage-section">
        <div class="manage-toolbar">
          <el-input v-model="packageKeyword" placeholder="包名 / 摘要" clearable style="width: 240px" @enter="loadPackages"/>
          <el-button plain @click="loadPackages">查询</el-button>
          <el-button plain size="small" @click="downloadInventory">导出 CSV</el-button>
          <el-button plain @click="openInventoryImport">库存导入</el-button>
        </div>
        <MTable row-key="id" size="small" :data="packages" :columns="packageColumns">
          <template #pkg_action="{ row }">
            <el-space size="small">
              <el-button v-if="!row.quarantined" text size="small" type="warning" @click="quarantine(row)">隔离</el-button>
              <el-button v-else text size="small" @click="release(row)">解除隔离</el-button>
              <el-button text size="small" type="danger" @click="removePackage(row)">删除</el-button>
            </el-space>
          </template>
        </MTable>
        <div v-if="packageTotal > 0" class="manage-pager">
          <el-pagination v-model="packagePage" v-model:pageSize="packagePageSize" :total="packageTotal" @change="loadPackages"/>
        </div>
      </el-card>
    </template>

    <el-dialog v-model="gpgVisible" title="登记 GPG 公钥"  width="680px">
      <el-form :model="gpgForm" label-position="top" @submit.prevent="submitGPG">
        <el-form-item label="名称"><el-input v-model="gpgForm.name"/></el-form-item>
        <el-form-item label="ASCII-armored 公钥">
          <el-input v-model="gpgForm.public_key" :autosize="{ minRows: 8, maxRows: 16 }" type="textarea" />
        </el-form-item>
        <div class="manage-dialog-actions">
          <el-button plain @click="gpgVisible = false">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="gpgSaving">登记</el-button>
        </div>
      </el-form>
    </el-dialog>

    <el-dialog v-model="nodeVisible" title="新建存储节点"  width="520px">
      <el-form :model="nodeForm" label-position="top" @submit.prevent="submitNode">
        <el-form-item label="名称"><el-input v-model="nodeForm.name"/></el-form-item>
        <el-form-item label="类型">
          <el-select v-model="nodeForm.kind">
            <el-option value="local" label="local（本机目录）"/>
            <el-option value="remote" label="remote（repository-node）"/>
          </el-select>
        </el-form-item>
        <el-form-item label="根目录（local）"><el-input v-model="nodeForm.root_path"/></el-form-item>
        <el-form-item label="Base URL（remote）"><el-input v-model="nodeForm.base_url" placeholder="http://10.0.0.5:19090"/></el-form-item>
        <div class="manage-dialog-actions">
          <el-button plain @click="nodeVisible = false">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="nodeSaving">创建</el-button>
        </div>
      </el-form>
    </el-dialog>

    <el-drawer v-model="taskVisible" :title="`任务日志 · #${taskDetail?.task?.id || ''}`" size="720px" >
      <p v-if="taskDetail" class="manage-tip">{{ taskDetail.task.status }} · {{ taskDetail.task.summary }}</p>
      <el-timeline v-if="taskDetail">
        <el-timeline-item v-for="log in taskDetail.logs" :key="log.id" :label="formatTime(log.created_at)">
          {{ log.message }}
        </el-timeline-item>
      </el-timeline>
    </el-drawer>

    <el-dialog v-model="profileVisible" :title="profileForm.id ? '编辑上游模板' : '新建上游模板'"
       width="620px">
      <el-form :model="profileForm" label-position="top" @submit.prevent="submitProfile">
        <div class="manage-form-grid">
          <el-form-item label="名称"><el-input v-model="profileForm.name"/></el-form-item>
          <el-form-item label="系统产品"><el-input v-model="profileForm.system_product" placeholder="OpenCloudOS / Rocky / Ubuntu / Debian…"/></el-form-item>
          <el-form-item label="产品版本"><el-input v-model="profileForm.product_version" placeholder="9.6 / noble / bookworm…"/></el-form-item>
          <el-form-item label="渠道"><el-input v-model="profileForm.channel" placeholder="rpm: BaseOS/AppStream；deb 留空"/></el-form-item>
          <el-form-item label="架构"><el-input v-model="profileForm.arch" placeholder="x86_64"/></el-form-item>
          <el-form-item label="包格式">
            <el-select v-model="profileForm.package_format">
              <el-option value="rpm" label="rpm"/>
              <el-option value="deb" label="deb"/>
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="URL 模板">
          <el-input v-model="profileForm.url_template" placeholder="https://mirror/{{product}}/{{version}}/{{channel}}"/>
        </el-form-item>
        <el-form-item label="包含/排除包（逗号分隔）">
          <el-input v-model="profileForm.include_packages" placeholder="include"/>
          <el-input v-model="profileForm.exclude_packages" placeholder="exclude" style="margin-top: 8px"/>
        </el-form-item>
        <div class="manage-dialog-actions">
          <el-button plain @click="profileVisible = false">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="profileSaving">保存</el-button>
        </div>
      </el-form>
    </el-dialog>

    <el-dialog v-model="artifactVisible" title="上传节点物料"  width="520px">
      <el-form :model="artifactForm" label-position="top" @submit.prevent="submitNodeArtifact">
        <div class="manage-form-grid">
          <el-form-item label="名称"><el-input v-model="artifactForm.name"/></el-form-item>
          <el-form-item label="版本"><el-input v-model="artifactForm.version"/></el-form-item>
          <el-form-item label="架构"><el-input v-model="artifactForm.arch" placeholder="x86_64"/></el-form-item>
          <el-form-item label="节点 ID"><el-input-number v-model="artifactForm.node_id" :min="0"/></el-form-item>
        </div>
        <el-form-item label="文件">
          <input type="file" @change="onArtifactFile" />
        </el-form-item>
        <div class="manage-dialog-actions">
          <el-button plain @click="artifactVisible = false">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="artifactSaving">上传</el-button>
        </div>
      </el-form>
    </el-dialog>

    <el-dialog v-model="inventoryVisible" title="库存导入"  width="720px">
      <p class="manage-tip">粘贴 JSON 数组：[{"name":"nginx","version":"1.24","release":"1.el9","arch":"x86_64"}]</p>
      <el-input v-model="inventoryJSON" :autosize="{ minRows: 6, maxRows: 16 }" type="textarea" />
      <div class="manage-dialog-actions" style="margin-top: 12px">
        <el-button plain @click="previewInventory">预览</el-button>
        <el-button type="primary" :disabled="!inventoryPreview" @click="confirmInventory">确认导入</el-button>
      </div>
      <el-alert v-if="inventoryPreview" type="info"
        :message="`匹配 ${inventoryPreview.matched}/${inventoryPreview.total}，缺失 ${inventoryPreview.missing.length} 条`"/>
    </el-dialog>

    <el-dialog v-model="aiVisible" :title="`AI 分析 · #${aiCurrent?.id || ''}`"  width="760px">
      <pre class="manage-ai-answer">{{ aiCurrent?.answer }}</pre>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { useRoute } from 'vue-router';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  manageApi,
  downloadFile,
  repositoryAIApi,
  repositoryApi,
  repositoryContentApi,
  repositoryExtraApi,
  repositoryProfileApi,
  storageNodeApi,
  type Agent,
  type NodeArtifact,
  type Project,
  type Repository,
  type RepositoryAIAnalysis,
  type RepositoryPackage,
  type RepositoryTask,
  type RepositoryTaskLog,
  type StorageNode,
  type UpstreamProfile,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { fetchAllPages } from '@/manage/fetchAll';

const projects = ref<Project[]>([]);
const route = useRoute();
const projectId = ref(0);
const repositories = ref<Repository[]>([]);
const repositoryId = ref(0);
const agents = ref<Agent[]>([]);
const loading = ref(false);

const packageFileInput = ref<HTMLInputElement | null>(null);
const packageFile = ref<File | null>(null);
const uploadForm = reactive({ name: '', version: '', release: '', arch: '' });
const uploadingPkg = ref(false);
const uploadPercent = ref(0);

const profiles = ref<UpstreamProfile[]>([]);
const profileVisible = ref(false);
const profileSaving = ref(false);
const profileForm = reactive({
  id: 0, name: '', system_product: '', product_version: '', channel: '',
  url_template: '', package_format: 'rpm', arch: 'x86_64',
  include_packages: '', exclude_packages: '',
});
const profileColumns = [
  { colKey: 'name', title: '名称', width: 160 },
  { colKey: 'system_product', title: '产品', width: 130 },
  { colKey: 'product_version', title: '版本', width: 110 },
  { colKey: 'channel', title: '渠道', width: 100 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'profile_action', title: '操作', width: 140 },
];

const nodeArtifacts = ref<NodeArtifact[]>([]);
const artifactVisible = ref(false);
const artifactSaving = ref(false);
const artifactFile = ref<File | null>(null);
const artifactForm = reactive({ name: '', version: '', arch: 'x86_64', node_id: 0 });
const nodeArtifactColumns = [
  { colKey: 'name', title: '名称', width: 160 },
  { colKey: 'version', title: '版本', width: 110 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'filename', title: '文件', width: 200 },
  { colKey: 'size', title: '大小', width: 100 },
  { colKey: 'artifact_action', title: '操作', width: 140 },
];

const aiAnalyses = ref<Array<RepositoryAIAnalysis & { feedbackDraft?: string }>>([]);
const aiVisible = ref(false);
const aiCurrent = ref<RepositoryAIAnalysis | null>(null);
const aiColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'created_at', title: '时间', width: 180 },
  { colKey: 'ai_answer', title: '分析', width: 120 },
  { colKey: 'ai_feedback', title: '反馈', width: 280 },
];

const allowlists = ref<Array<Record<string, unknown>>>([]);
const allowForm = reactive({ pattern: '', note: '' });
const allowColumns = [
  { colKey: 'pattern', title: 'Pattern', width: 260 },
  { colKey: 'note', title: '备注', width: 260 },
  { colKey: 'allow_action', title: '操作', width: 100 },
];
const installSources = ref<Array<Record<string, unknown>>>([]);
const installSourceForm = reactive({ name: '', url: '' });
const installSourceColumns = [
  { colKey: 'name', title: '名称', width: 200 },
  { colKey: 'url', title: 'URL', ellipsis: true },
  { colKey: 'source_action', title: '操作', width: 100 },
];

const inventoryVisible = ref(false);
const inventoryJSON = ref('[]');
const inventoryPreview = ref<{ total: number; matched: number; missing: unknown[] } | null>(null);

const schedule = ref<Record<string, unknown> | null>(null);
const scheduleForm = reactive({ interval_sec: 3600, enabled: true });
const scheduleSaving = ref(false);

const gpgKeys = ref<Array<Record<string, unknown>>>([]);
const gpgColumns = [
  { colKey: 'name', title: '名称', width: 180 },
  { colKey: 'fingerprint', title: '指纹', width: 320, ellipsis: true },
  { colKey: 'gpg_action', title: '操作', width: 100 },
];
const signingKeys = ref<Array<Record<string, unknown>>>([]);
const signingKeyColumns = [
  { colKey: 'key_id', title: 'Key ID', width: 180 },
  { colKey: 'key_name', title: '名称', width: 160 },
  { colKey: 'revisions', title: '发布版本数', width: 110 },
  { colKey: 'last_used', title: '最近使用', width: 180 },
  { colKey: 'current', title: '当前密钥', width: 100 },
];
const nodeTasks = ref<Array<Record<string, unknown>>>([]);
const nodeTaskColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'node_id', title: '节点', width: 80 },
  { colKey: 'type', title: '类型', width: 180 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'node_task_progress', title: '进度', width: 140 },
  { colKey: 'message', title: '结果', ellipsis: true },
];
const gpgVisible = ref(false);
const gpgSaving = ref(false);
const gpgName = ref('');
const gpgForm = reactive({ name: '', public_key: '' });

const storageNodes = ref<StorageNode[]>([]);
const nodeColumns = [
  { colKey: 'name', title: '名称', width: 150 },
  { colKey: 'kind', title: '类型', width: 90 },
  { colKey: 'status', title: '状态', width: 100 },
  { colKey: 'worker_version', title: 'Worker', width: 90 },
  { colKey: 'signing_key_name', title: '签名密钥', width: 140 },
  { colKey: 'base_url', title: '地址', ellipsis: true },
  { colKey: 'root_path', title: '根目录', ellipsis: true },
  { colKey: 'node_action', title: '操作', width: 400 },
];
const nodeVisible = ref(false);
const nodeSaving = ref(false);
const nodeForm = reactive({ name: '', kind: 'local', root_path: '', base_url: '' });

const tasks = ref<RepositoryTask[]>([]);
const taskColumns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'type', title: '类型', width: 170 },
  { colKey: 'status', title: '状态', width: 110 },
  { colKey: 'summary', title: '摘要', ellipsis: true },
  { colKey: 'created_at_display', title: '时间', width: 170 },
  { colKey: 'task_action', title: '操作', width: 280 },
];
const taskVisible = ref(false);
const taskDetail = ref<{ task: RepositoryTask; logs: RepositoryTaskLog[] } | null>(null);

const packages = ref<RepositoryPackage[]>([]);
const packageTotal = ref(0);
const packagePage = ref(1);
const packagePageSize = ref(20);
const packageKeyword = ref('');
const packageColumns = [
  { colKey: 'name', title: '包名', width: 200 },
  { colKey: 'version', title: '版本', width: 150 },
  { colKey: 'release', title: 'Release', width: 130 },
  { colKey: 'arch', title: '架构', width: 100 },
  { colKey: 'location', title: '路径', ellipsis: true },
  { colKey: 'pkg_action', title: '操作', width: 180 },
];
const inventoryExportUrl = computed(() => (repositoryId.value ? repositoryExtraApi.inventoryExportUrl(repositoryId.value) : '#'));

const installForm = reactive({ agent_ids: [] as number[], packagesText: '', action: 'install' });
const installing = ref(false);

async function loadProjects() {
  const data = await manageApi.listProjects({ page: 1, page_size: 100 });
  projects.value = data.list || [];
  const fromQuery = Number(route.query.project_id || 0);
  if (fromQuery && projects.value.some((item) => item.id === fromQuery)) {
    projectId.value = fromQuery;
  }
  if (!projectId.value && projects.value.length) projectId.value = projects.value[0].id;
}
async function loadRepositories() {
  if (!projectId.value) return;
  repositoryId.value = 0;
  const data = await repositoryApi.list(projectId.value, { page: 1, page_size: 100 });
  repositories.value = data.list || [];
  const wanted = Number(route.query.repository_id || 0);
  if (wanted && repositories.value.some((item) => item.id === wanted)) {
    repositoryId.value = wanted;
  } else if (repositories.value.length) {
    repositoryId.value = repositories.value[0].id;
  }
  await loadAll();
}
async function syncAsync() {
  try {
    await repositoryExtraApi.syncAsync(repositoryId.value);
    MessagePlugin.success('同步任务已排队，稍后刷新任务列表');
  } catch (error: any) {
    notifyError(error, '排队失败');
  }
}
async function publishAsync() {
  try {
    await repositoryExtraApi.publishAsync(repositoryId.value);
    MessagePlugin.success('发布任务已排队，稍后刷新任务列表');
  } catch (error: any) {
    notifyError(error, '排队失败');
  }
}

async function loadNodes() {
  if (!projectId.value) return;
  const data = await storageNodeApi.list(projectId.value);
  storageNodes.value = data.list || [];
}
function openNode() {
  nodeForm.name = '';
  nodeForm.kind = 'local';
  nodeForm.root_path = '';
  nodeForm.base_url = '';
  nodeVisible.value = true;
}
async function submitNode() {
  nodeSaving.value = true;
  try {
    const result = await storageNodeApi.create(projectId.value, { ...nodeForm });
    if (result.token) {
      MessagePlugin.success('节点已创建；worker token：' + result.token);
    } else {
      MessagePlugin.success('节点已创建');
    }
    nodeVisible.value = false;
    await loadNodes();
  } catch (error: any) {
    notifyError(error, '创建失败');
  } finally {
    nodeSaving.value = false;
  }
}
async function probeNode(row: StorageNode) {
  try {
    const result = await storageNodeApi.probe(row.id);
    MessagePlugin.success('探测结果：' + result.node.status + ' ' + result.node.message);
    await loadNodes();
  } catch (error: any) {
    notifyError(error, '探测失败');
  }
}
async function distributeNode(row: StorageNode) {
  if (!repositoryId.value) return;
  try {
    await storageNodeApi.distribute(repositoryId.value, { node_id: row.id });
    MessagePlugin.success(row.kind === 'remote' ? '已下发到远程节点队列' : '已分发最新版本到 ' + row.name);
    await Promise.all([loadTasks(), loadNodeTasks()]);
  } catch (error: any) {
    notifyError(error, '分发失败');
  }
}
async function removeNode(row: StorageNode) {
  try {
    await storageNodeApi.remove(row.id);
    MessagePlugin.success('已删除');
    await loadNodes();
  } catch (error: any) {
    notifyError(error, '删除失败');
  }
}

async function loadAll() {
  if (!repositoryId.value) return;
  loading.value = true;
  try {
    await Promise.all([loadSchedule(), loadGPG(), loadTasks(), loadPackages(), loadNodes(),
      loadProfiles(), loadNodeArtifacts(), loadAI(), loadAllowlists(), loadInstallSources(),
      loadSigningKeys(), loadNodeTasks()]);
  } finally {
    loading.value = false;
  }
}
async function loadSchedule() {
  try {
    const data = await repositoryExtraApi.getSchedule(repositoryId.value);
    schedule.value = data.schedule;
    scheduleForm.interval_sec = Number(data.schedule.interval_sec || 3600);
    scheduleForm.enabled = Boolean(data.schedule.enabled);
  } catch {
    schedule.value = null;
  }
}
async function saveSchedule() {
  scheduleSaving.value = true;
  try {
    await repositoryExtraApi.upsertSchedule(repositoryId.value, {
      interval_sec: scheduleForm.interval_sec, enabled: scheduleForm.enabled,
    });
    MessagePlugin.success('定时同步已保存');
    await loadSchedule();
  } catch (error: any) {
    notifyError(error, '保存失败');
  } finally {
    scheduleSaving.value = false;
  }
}
async function pauseSchedule() {
  await repositoryExtraApi.pauseSchedule(repositoryId.value);
  await loadSchedule();
}
async function resumeSchedule() {
  await repositoryExtraApi.resumeSchedule(repositoryId.value);
  await loadSchedule();
}

async function loadGPG() {
  const data = await repositoryExtraApi.listGPGKeys(repositoryId.value);
  gpgKeys.value = data.list || [];
}
async function loadSigningKeys() {
  try {
    const data = await repositoryContentApi.signingKeys(repositoryId.value);
    signingKeys.value = data.list || [];
  } catch {
    signingKeys.value = [];
  }
}
async function loadNodeTasks() {
  try {
    const data = await repositoryContentApi.nodeTasks(repositoryId.value);
    nodeTasks.value = data.list || [];
  } catch {
    nodeTasks.value = [];
  }
}
function openGPG() {
  gpgForm.name = gpgName.value;
  gpgForm.public_key = '';
  gpgVisible.value = true;
}
async function submitGPG() {
  gpgSaving.value = true;
  try {
    await repositoryExtraApi.createGPGKey(repositoryId.value, { ...gpgForm });
    MessagePlugin.success('公钥已登记');
    gpgVisible.value = false;
    await loadGPG();
  } catch (error: any) {
    notifyError(error, '登记失败');
  } finally {
    gpgSaving.value = false;
  }
}
async function removeGPG(id: number) {
  await repositoryExtraApi.deleteGPGKey(repositoryId.value, id);
  MessagePlugin.success('已删除');
  await loadGPG();
}

async function loadTasks() {
  const data = await repositoryApi.listTasks(repositoryId.value, { page: 1, page_size: 50 });
  tasks.value = (data.list || []).map((row) => ({ ...row, created_at_display: formatTime(row.created_at) }));
}
async function openTask(row: RepositoryTask) {
  try {
    const data = await repositoryExtraApi.taskDetail(repositoryId.value, row.id);
    taskDetail.value = data;
    taskVisible.value = true;
  } catch (error: any) {
    notifyError(error, '加载日志失败');
  }
}
async function cancelTask(row: RepositoryTask) {
  await repositoryExtraApi.cancelTask(repositoryId.value, row.id);
  MessagePlugin.success('已取消');
  await loadTasks();
}
async function retryTask(row: RepositoryTask) {
  await repositoryExtraApi.retryTask(repositoryId.value, row.id);
  MessagePlugin.success('已触发重试');
  await loadTasks();
}

async function loadPackages() {
  const data = await repositoryApi.listPackages(repositoryId.value, {
    page: packagePage.value, page_size: packagePageSize.value,
    keyword: packageKeyword.value || undefined,
  });
  packages.value = data.list || [];
  packageTotal.value = data.total || 0;
}
async function quarantine(row: RepositoryPackage) {
  await repositoryExtraApi.quarantine(repositoryId.value, row.id, 'manual quarantine');
  MessagePlugin.success('已隔离');
  await loadPackages();
}
async function release(row: RepositoryPackage) {
  await repositoryExtraApi.release(repositoryId.value, row.id);
  MessagePlugin.success('已解除隔离');
  await loadPackages();
}
async function removePackage(row: RepositoryPackage) {
  const dialog = DialogPlugin.confirm({
    header: '删除包',
    body: `确认删除「${row.name}-${row.version}」？会同时删除镜像包体。`,
    onConfirm: async () => {
      try {
        await repositoryExtraApi.removePackage(repositoryId.value, row.id);
        MessagePlugin.success('已删除');
        await loadPackages();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
      dialog.hide();
    },
  });
}

function removeRepository() {
  const repo = repositories.value.find((item) => item.id === repositoryId.value);
  const dialog = DialogPlugin.confirm({
    header: '删除仓库',
    body: `确认删除仓库「${repo?.name || ''}」？有运行中任务时会被拒绝。`,
    onConfirm: async () => {
      try {
        await repositoryExtraApi.remove(repositoryId.value);
        MessagePlugin.success('仓库已删除');
        await loadRepositories();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
      dialog.hide();
    },
  });
}

async function installPackages() {
  installing.value = true;
  try {
    const packagesList = installForm.packagesText.split(/[\s,，]+/).filter(Boolean);
    if (packagesList.length === 0) throw new Error('请输入包名');
    await repositoryExtraApi.install(repositoryId.value, {
      agent_ids: installForm.agent_ids, packages: packagesList, action: installForm.action,
    });
    MessagePlugin.success('安装任务已下发，可在运维任务页查看');
  } catch (error: any) {
    notifyError(error, '下发失败');
  } finally {
    installing.value = false;
  }
}

function onPackageFile(event: Event) {
  const input = event.target as HTMLInputElement;
  packageFile.value = input.files?.[0] || null;
  uploadForm.name = '';
  uploadForm.version = '';
  uploadForm.release = '';
  uploadForm.arch = '';
}

async function uploadPackage() {
  if (!packageFile.value || !repositoryId.value) return;
  const file = packageFile.value;
  const chunkSize = 4 * 1024 * 1024;
  uploadingPkg.value = true;
  uploadPercent.value = 0;
  let uploadId = 0;
  try {
    const begin = await repositoryContentApi.beginUpload(repositoryId.value, {
      filename: file.name, size: file.size, chunk_size: chunkSize,
      name: uploadForm.name || undefined, version: uploadForm.version || undefined,
      release: uploadForm.release || undefined, arch: uploadForm.arch || undefined,
    });
    uploadId = begin.upload.id;
    const totalChunks = begin.upload.total_chunks;
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * chunkSize;
      const blob = file.slice(start, Math.min(start + chunkSize, file.size));
      await repositoryContentApi.putChunk(repositoryId.value, uploadId, index, blob);
      uploadPercent.value = Math.floor(((index + 1) / totalChunks) * 100);
    }
    await repositoryContentApi.completeUpload(repositoryId.value, uploadId);
    MessagePlugin.success('包已上传并生成元数据');
    packageFile.value = null;
    await loadPackages();
  } catch (error: any) {
    if (uploadId) {
      try { await repositoryContentApi.abortUpload(repositoryId.value, uploadId); } catch { /* ignore */ }
    }
    notifyError(error, '上传失败');
  } finally {
    uploadingPkg.value = false;
  }
}

async function loadAllowlists() {
  if (!projectId.value) return;
  try {
    const data = await repositoryProfileApi.allowlists(projectId.value);
    allowlists.value = data.list || [];
  } catch {
    allowlists.value = [];
  }
}
async function createAllowlist() {
  if (!allowForm.pattern.trim()) return;
  try {
    await repositoryProfileApi.createAllowlist(projectId.value, {
      pattern: allowForm.pattern.trim(), note: allowForm.note.trim() || undefined,
    });
    allowForm.pattern = '';
    allowForm.note = '';
    await loadAllowlists();
  } catch (error: any) {
    notifyError(error, '添加失败');
  }
}
async function removeAllowlist(row: Record<string, unknown>) {
  try {
    await repositoryProfileApi.deleteAllowlist(projectId.value, Number(row.id));
    await loadAllowlists();
  } catch (error: any) {
    notifyError(error, '删除失败');
  }
}
async function loadInstallSources() {
  if (!repositoryId.value) return;
  try {
    const data = await repositoryProfileApi.installSources(repositoryId.value);
    installSources.value = data.list || [];
  } catch {
    installSources.value = [];
  }
}
async function createInstallSource() {
  if (!installSourceForm.name.trim() || !installSourceForm.url.trim()) return;
  try {
    await repositoryProfileApi.createInstallSource(repositoryId.value, {
      name: installSourceForm.name.trim(), url: installSourceForm.url.trim(),
    });
    installSourceForm.name = '';
    installSourceForm.url = '';
    await loadInstallSources();
  } catch (error: any) {
    notifyError(error, '添加失败');
  }
}
async function removeInstallSource(row: Record<string, unknown>) {
  try {
    await repositoryProfileApi.deleteInstallSource(repositoryId.value, Number(row.id));
    await loadInstallSources();
  } catch (error: any) {
    notifyError(error, '删除失败');
  }
}
async function createEnrollment(row: StorageNode) {
  try {
    const data = await repositoryProfileApi.createEnrollment(repositoryId.value, {
      node_id: row.id, ttl_hours: 24,
    });
    DialogPlugin.alert({
      header: '节点注册令牌',
      body: `令牌只显示一次：${data.token_value}\n\n在节点上启动：\nrepository-node -root /data/repositories -service-url https://<manage-service> -enroll-token ${data.token_value}`,
      confirmBtn: '知道了',
    });
  } catch (error: any) {
    notifyError(error, '创建注册令牌失败');
  }
}

async function loadProfiles() {
  if (!projectId.value) return;
  try {
    const data = await repositoryProfileApi.list(projectId.value);
    profiles.value = data.list || [];
  } catch {
    profiles.value = [];
  }
}
function openProfile() {
  Object.assign(profileForm, {
    id: 0, name: '', system_product: '', product_version: '', channel: '',
    url_template: '', package_format: 'rpm', arch: 'x86_64', include_packages: '', exclude_packages: '',
  });
  profileVisible.value = true;
}
function editProfile(row: UpstreamProfile) {
  Object.assign(profileForm, row);
  profileVisible.value = true;
}
async function submitProfile() {
  if (!profileForm.name.trim() || !profileForm.url_template.trim()) {
    MessagePlugin.warning('名称和 URL 模板必填');
    return;
  }
  profileSaving.value = true;
  try {
    const payload = { ...profileForm } as Record<string, unknown>;
    delete payload.id;
    if (profileForm.id) {
      await repositoryProfileApi.update(profileForm.id, payload);
    } else {
      await repositoryProfileApi.create(projectId.value, payload);
    }
    profileVisible.value = false;
    await loadProfiles();
  } catch (error: any) {
    notifyError(error, '保存模板失败');
  } finally {
    profileSaving.value = false;
  }
}
async function removeProfile(row: UpstreamProfile) {
  try {
    await repositoryProfileApi.remove(row.id);
    await loadProfiles();
  } catch (error: any) {
    notifyError(error, '删除模板失败');
  }
}

async function preflightNode(row: StorageNode) {
  try {
    const data = await repositoryProfileApi.preflight(repositoryId.value, row.id);
    MessagePlugin.success(`预检完成：${JSON.stringify(data.record).slice(0, 120)}`);
  } catch (error: any) {
    notifyError(error, '预检失败');
  }
}
async function migrateNode(row: StorageNode) {
  try {
    await repositoryProfileApi.migrate(repositoryId.value, row.id);
    MessagePlugin.success('迁移任务已下发');
    await loadTasks();
  } catch (error: any) {
    notifyError(error, '迁移失败');
  }
}
async function syncRemoteNode(row: StorageNode) {
  try {
    await repositoryProfileApi.syncRemote(repositoryId.value, row.id);
    MessagePlugin.success('远程同步任务已下发');
    await Promise.all([loadTasks(), loadNodeTasks()]);
  } catch (error: any) {
    notifyError(error, '远程同步失败');
  }
}
async function publishRemoteNode(row: StorageNode) {
  try {
    await repositoryProfileApi.publishRemote(repositoryId.value, row.id);
    MessagePlugin.success('远程发布任务已下发');
    await Promise.all([loadTasks(), loadNodeTasks(), loadSigningKeys()]);
  } catch (error: any) {
    notifyError(error, '远程发布失败');
  }
}

async function loadNodeArtifacts() {
  if (!repositoryId.value) return;
  try {
    const data = await repositoryContentApi.nodeArtifacts(repositoryId.value);
    nodeArtifacts.value = data.list || [];
  } catch {
    nodeArtifacts.value = [];
  }
}
function openNodeArtifact() {
  artifactFile.value = null;
  Object.assign(artifactForm, { name: '', version: '', arch: 'x86_64', node_id: 0 });
  artifactVisible.value = true;
}
function onArtifactFile(event: Event) {
  const input = event.target as HTMLInputElement;
  artifactFile.value = input.files?.[0] || null;
}
async function submitNodeArtifact() {
  if (!artifactFile.value) {
    MessagePlugin.warning('请选择文件');
    return;
  }
  artifactSaving.value = true;
  try {
    const form = new FormData();
    form.append('file', artifactFile.value);
    form.append('name', artifactForm.name || artifactFile.value.name);
    form.append('version', artifactForm.version);
    form.append('arch', artifactForm.arch);
    form.append('node_id', String(artifactForm.node_id || 0));
    await repositoryContentApi.uploadNodeArtifact(repositoryId.value, form);
    artifactVisible.value = false;
    await loadNodeArtifacts();
  } catch (error: any) {
    notifyError(error, '上传物料失败');
  } finally {
    artifactSaving.value = false;
  }
}
async function removeNodeArtifact(row: NodeArtifact) {
  try {
    await repositoryContentApi.deleteNodeArtifact(repositoryId.value, row.id);
    await loadNodeArtifacts();
  } catch (error: any) {
    notifyError(error, '删除物料失败');
  }
}
function nodeArtifactDownloadUrl(id: number) {
  return repositoryContentApi.nodeArtifactDownloadUrl(repositoryId.value, id);
}
async function downloadNodeArtifact(row: NodeArtifact) {
  try {
    await downloadFile(nodeArtifactDownloadUrl(row.id), row.filename || `node-artifact-${row.id}`);
  } catch (error: any) {
    notifyError(error, '下载失败');
  }
}
async function downloadInventory() {
  try {
    await downloadFile(inventoryExportUrl.value, `repository-${repositoryId.value}-inventory.csv`);
  } catch (error: any) {
    notifyError(error, '导出失败');
  }
}
function diagnosisDownloadUrl(taskId: number) {
  return repositoryContentApi.diagnosisDownloadUrl(repositoryId.value, taskId);
}
function taskLogsDownloadUrl(taskId: number) {
  return repositoryContentApi.taskLogsUrl(repositoryId.value, taskId);
}
async function downloadDiagnosis(taskId: number) {
  try {
    await downloadFile(diagnosisDownloadUrl(taskId), `task-${taskId}-diagnosis.json`);
  } catch (error: any) {
    notifyError(error, '下载诊断失败');
  }
}
async function downloadTaskLogs(taskId: number) {
  try {
    await downloadFile(taskLogsDownloadUrl(taskId), `task-${taskId}.log`);
  } catch (error: any) {
    notifyError(error, '下载日志失败');
  }
}

async function loadAI() {
  if (!repositoryId.value) return;
  try {
    const data = await repositoryAIApi.analyses(repositoryId.value);
    aiAnalyses.value = (data.list || []).map((item) => ({ ...item, feedbackDraft: item.feedback }));
  } catch {
    aiAnalyses.value = [];
  }
}
async function openAI() {
  if (!repositoryId.value) return;
  loading.value = true;
  try {
    await repositoryAIApi.analyze(repositoryId.value);
    await loadAI();
    MessagePlugin.success('AI 分析完成');
  } catch (error: any) {
    const raw = String(error?.message || '');
    // 仓库 AI 分析走控制面自己的 AI_BASE_URL（OpenAI 兼容），与 ai-service 的
    // AI 助手是两套配置；未配置时后端返回英文 503，这里换成可操作的中文提示。
    if (/AI is not configured|AI_BASE_URL/i.test(raw)) {
      MessagePlugin.error('控制面未配置仓库 AI 分析服务（需设置 AI_BASE_URL / AI_API_KEY / AI_MODEL）；AI 智能助手走 ai-service，不受影响');
    } else {
      MessagePlugin.error(raw || '分析失败');
    }
  } finally {
    loading.value = false;
  }
}
function showAI(row: RepositoryAIAnalysis) {
  aiCurrent.value = row;
  aiVisible.value = true;
}
async function submitAIFeedback(row: RepositoryAIAnalysis & { feedbackDraft?: string }) {
  try {
    const data = await repositoryAIApi.feedback(row.id, {
      feedback: row.feedbackDraft || '', rating: row.rating || 0,
    });
    row.feedback = data.analysis.feedback;
    MessagePlugin.success('反馈已保存');
  } catch (error: any) {
    notifyError(error, '反馈失败');
  }
}

const distributionsExportUrl = computed(() =>
  repositoryId.value ? repositoryContentApi.distributionsExportUrl(repositoryId.value) : '#');
async function downloadDistributions() {
  try {
    await downloadFile(distributionsExportUrl.value, `repository-${repositoryId.value}-distributions.csv`);
  } catch (error: any) {
    notifyError(error, '导出失败');
  }
}

function openInventoryImport() {
  inventoryPreview.value = null;
  inventoryVisible.value = true;
}
function parseInventoryRows(): Array<Record<string, unknown>> {
  const rows = JSON.parse(inventoryJSON.value);
  if (!Array.isArray(rows)) throw new Error('必须是 JSON 数组');
  return rows;
}
async function previewInventory() {
  try {
    const data = await repositoryContentApi.previewInventory(repositoryId.value, parseInventoryRows());
    inventoryPreview.value = { total: data.total, matched: data.matched, missing: data.missing };
  } catch (error: any) {
    notifyError(error, '预览失败');
  }
}
async function confirmInventory() {
  try {
    const data = await repositoryContentApi.confirmInventory(repositoryId.value, parseInventoryRows());
    MessagePlugin.success(`已更新 ${data.updated} 条`);
    inventoryVisible.value = false;
    await loadPackages();
  } catch (error: any) {
    notifyError(error, '导入失败');
  }
}

onMounted(async () => {
  try {
    await loadProjects();
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:200 静默截断。
    const agentResult = await fetchAllPages((page, pageSize) =>
      manageApi.listAgents({ page, page_size: pageSize }),
    );
    agents.value = agentResult.items;
    await loadRepositories();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script><style lang="less" scoped>
.ops-guide {
  margin-bottom: 12px;
}
</style>
