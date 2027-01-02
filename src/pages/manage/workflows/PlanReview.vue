<template>
  <el-drawer
    :model-value="true"
    :title="'修复计划 · #' + planId"
    size="min(920px,100%)"
    :close-on-click-modal="false"
    :show-close="!busy"
    :close-on-press-escape="!busy"
    @close="emit('close')">
    <div class="wf-bar">
      <b>{{ plan?.name }}</b>
      <el-tag v-if="plan?.retry_of" type="info">源计划 #{{ plan.retry_of }}</el-tag>
      <el-tag v-if="plan" :type="tone(plan.status)">{{ states[plan.status] || plan.status }}</el-tag>
      <span class="wf-spacer" />
      <el-button :loading="busy" @click="load">刷新</el-button>
      <el-button v-if="canEdit && active" :disabled="busy" @click="operate('reconcile')">核对回执</el-button>
    </div>
    <template v-if="plan">
      <el-alert
        v-if="approvable && unsupported.length"
        type="warning"
        show-icon
        :closable="false"
        :title="unsupported.length + ' 台主机未声明' + (reboot ? '重启' : '补丁安装') + '能力，暂不可审批'"
        :description="
          unsupported
            .slice(0, 6)
            .map((t) => t.hostname || t.resource_id)
            .join('、') + '。请核对节点策略和最新清单。'
        " />
      <div class="wf-grid">
        <div class="wf-panel">
          目标主机<strong>{{ targets.length }}</strong>
        </div>
        <div class="wf-panel">
          待安装软件包<strong>{{ plan.risk?.missing_total || 0 }}</strong>
        </div>
        <div class="wf-panel">
          严重项<strong>{{ plan.risk?.critical_total || 0 }}</strong>
        </div>
        <div class="wf-panel">
          待重启主机<strong>{{ rebootTargets.length }}</strong>
        </div>
      </div>
      <div v-if="plan.policy" class="wf-wrap">
        每批 {{ plan.policy.batch_size }} 台 · 容许失败 {{ plan.policy.max_failures }} 台 ·
        {{ plan.policy.window_start ? plan.policy.window_start + ' – ' + plan.policy.window_end + ' UTC' : '不限时段' }}
      </div>
      <p class="wf-muted">
        {{ plan.created_name }} · {{ formatTime(plan.created_at)
        }}<span v-if="plan.reviewer_id"> · 安装审批人 #{{ plan.reviewer_id }}</span
        ><span v-if="plan.reboot_reviewer_id"> · 重启审批人 #{{ plan.reboot_reviewer_id }}</span>
      </p>
      <el-alert v-if="plan.message" type="info" :closable="false" :title="plan.message" class="wf-table" />
      <el-alert
        v-if="reboot"
        title="重启将中断服务。仅重启已安装补丁且有重启要求的主机，须重新审批。"
        type="warning"
        show-icon
        :closable="false"
        class="wf-table" />
      <el-alert
        v-if="plan.verify_pending"
        title="正在等待安装后的新清单或复核结果。请勿重复下发。"
        type="warning"
        :closable="false"
        class="wf-table" />
      <el-table :data="targets.slice((page - 1) * 30, page * 30)" row-key="id" class="wf-table">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="wf-panel">
              <div class="wf-muted">
                主机 #{{ row.agent_id }} · {{ row.resource_id }} · {{ row.family }} {{ row.arch }}
              </div>
              <p>
                安装任务 {{ row.ops_task_id || '—' }} · 重启任务 {{ row.reboot_ops_task_id || '—' }} · 复核时间
                {{ formatTime(row.verified_at) }}
              </p>
              <p v-if="row.message">{{ row.message }}</p>
              <el-table :data="row.packages || []" size="small">
                <el-table-column prop="package" label="软件包" min-width="120" />
                <el-table-column prop="installed_version" label="原版本" min-width="130" />
                <el-table-column prop="fixed_version" label="要求版本" min-width="130" />
                <el-table-column label="回执版本" min-width="130"
                  ><template #default="cell">{{
                    row.proof?.after?.[cell.row.package] || '—'
                  }}</template></el-table-column
                >
                <el-table-column label="清单版本" min-width="130"
                  ><template #default="cell">{{
                    row.proof?.inventory?.[cell.row.package] || '—'
                  }}</template></el-table-column
                >
              </el-table>
              <p v-if="row.verification_id" class="wf-muted wf-wrap">版本证据 {{ row.verification_id }}</p>
              <p v-if="row.proof?.boot_changed">已确认启动标识变化</p>
              <pre v-if="row.proof" class="wf-code">{{ pretty(row.proof) }}</pre>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="主机" min-width="150"
          ><template #default="{ row }"
            >{{ row.hostname || row.resource_id }}
            <div v-if="approvable" class="wf-muted">
              {{
                reboot
                  ? row.capabilities?.reboot
                    ? '可重启'
                    : '未声明重启'
                  : row.capabilities?.['patch.apply']
                    ? '可安装'
                    : '未声明安装'
              }}
            </div>
          </template></el-table-column
        >
        <el-table-column label="批次" width="65"
          ><template #default="{ row }">{{ row.wave || '—' }}</template></el-table-column
        >
        <el-table-column label="软件包" min-width="220"
          ><template #default="{ row }"
            ><div v-for="pkg in row.packages" :key="pkg.package">
              {{ pkg.package }} · {{ pkg.installed_version || '未知' }} → {{ pkg.fixed_version }}
            </div></template
          ></el-table-column
        >
        <el-table-column label="进度" width="115"
          ><template #default="{ row }"
            ><el-tag :type="tone(row.stage)">{{ states[row.stage] || row.stage }}</el-tag></template
          ></el-table-column
        >
        <el-table-column label="重启" width="106"
          ><template #default="{ row }">{{
            row.needs_reboot
              ? row.reboot_status === 'none'
                ? '需要'
                : states[row.reboot_status] || row.reboot_status
              : '—'
          }}</template></el-table-column
        >
      </el-table>
      <el-pagination
        v-model:current-page="page"
        :page-size="30"
        :total="targets.length"
        small
        layout="total,prev,pager,next"
        hide-on-single-page />
      <div class="wf-bar">
        <b>复核与归档</b>
        <el-button v-if="plan.verification_run_id" link type="primary" @click="emit('detail', plan.verification_run_id)"
          >查看评估 #{{ plan.verification_run_id }}</el-button
        >
        <el-tag v-if="plan.case_id" type="success">案例 {{ plan.case_id }}</el-tag>
        <span v-else-if="plan.case_attempts" class="wf-muted">归档重试 {{ plan.case_attempts }} 次</span>
      </div>
      <div class="wf-status">
        <template v-for="refId in plan.evidence_refs" :key="refId">
          <el-tag v-if="/^(artifact|diagnosis|alert):/.test(refId)" type="info">{{ refId }}</el-tag>
          <el-button v-else link type="primary" @click="emit('evidence', refId)">{{ refId }}</el-button>
        </template>
      </div>
      <p class="wf-muted">版本复核只反映软件包和基线状态。业务恢复情况需结合告警和业务指标确认。</p>
      <details class="wf-wrap">
        <summary>审批校验值</summary>
        <p>目标 {{ plan.target_hash }}</p>
        <p>软件包 {{ plan.patches_hash }}</p>
      </details>
    </template>
    <template #footer>
      <div class="wf-bar">
        <el-button
          v-if="canEdit && plan && !plan.cancel_requested && (active || approvable)"
          :disabled="busy"
          @click="operate('cancel')"
          >取消计划</el-button
        >
        <span class="wf-spacer" />
        <el-button v-if="canEdit && retryTargets.length" type="primary" :disabled="busy" @click="retry"
          >生成重试草稿</el-button
        >
        <template v-if="canEdit && approvable && !unsupported.length">
          <span v-if="credential" class="wf-muted">审批有效至 {{ formatTime(credential.expires_at) }}</span>
          <el-button v-if="!credential" type="warning" :loading="busy" @click="approve">{{
            reboot ? '审批重启' : '审批安装'
          }}</el-button>
          <el-button v-else :type="reboot ? 'danger' : 'primary'" :loading="busy" @click="execute">{{
            reboot ? '确认重启' : '确认安装'
          }}</el-button>
        </template>
      </div>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { patchApi, type PatchPlan, type PatchCredential } from '@/manage/api/patch';
import { useAction, states, formatTime, tone, pretty, requestKey } from './shared';

const props = defineProps<{ project: number; planId: number; canEdit: boolean }>();
const emit = defineEmits<{ close: []; created: [id: number]; detail: [run: number]; evidence: [id: string] }>();
const { busy, run, confirm } = useAction();
const plan = ref<PatchPlan>();
const credential = ref<PatchCredential>();
const page = ref(1);
const targets = computed(() => plan.value?.targets || []);
const rebootTargets = computed(() => targets.value.filter((t) => t.needs_reboot && t.stage === 'reboot_pending'));
const reboot = computed(() => plan.value?.status === 'pending_reboot');
const unsupported = computed(() =>
  reboot.value
    ? rebootTargets.value.filter((t) => !t.capabilities?.reboot)
    : targets.value.filter((t) => !t.capabilities?.['patch.apply']),
);
const active = computed(() => ['running', 'unknown'].includes(plan.value?.status || ''));
const approvable = computed(
  () =>
    !!plan.value &&
    !plan.value.cancel_requested &&
    (reboot.value ? rebootTargets.value.length > 0 : plan.value.status === 'draft' && targets.value.length > 0),
);
function update(data: PatchPlan) {
  if (
    plan.value?.status !== data.status ||
    plan.value?.revision !== data.revision ||
    plan.value?.target_hash !== data.target_hash ||
    plan.value?.patches_hash !== data.patches_hash
  )
    credential.value = undefined;
  plan.value = data;
}
async function refresh() {
  update((await patchApi.getPlan(props.project, props.planId)).plan);
}
function load() {
  return run(refresh);
}
const retryTargets = computed(() => targets.value.filter((t) => !!t.failed_receipt_at));
const retryKey = requestKey();
function retry() {
  return run(async () => {
    await confirm(
      `将核对 ${retryTargets.value.length} 台明确回报安装失败的主机。只为最新清单仍缺失的原补丁建立草稿，需重新审批。`,
      '重试失败的安装',
      '创建草稿',
    );
    const result = await patchApi.retryPlan(props.project, props.planId, retryKey);
    emit('created', result.plan.id);
  });
}
function approve() {
  return run(async () => {
    const count = reboot.value ? rebootTargets.value.length : targets.value.length;
    await confirm(
      `请核对计划 #${props.planId} 和 ${count} 台主机。审批只签发一次性凭证。`,
      reboot.value ? '审批重启' : '审批补丁安装',
      '确认审批',
    );
    const grant = reboot.value ? patchApi.grantRebootApproval : patchApi.grantApproval;
    credential.value = (await grant(props.project, props.planId)).credential;
  });
}
function execute() {
  return run(async () => {
    if (!credential.value) return;
    await confirm(
      reboot.value
        ? `将重启 ${rebootTargets.value.length} 台主机，期间服务将中断。`
        : `在 ${targets.value.length} 台主机上分批安装已核对的软件包。`,
      reboot.value ? '确认重启' : '确认安装',
      reboot.value ? '下发重启' : '下发安装',
    );
    const dispatch = reboot.value ? patchApi.requestReboot : patchApi.executePlan;
    const { token } = credential.value;
    credential.value = undefined;
    try {
      update((await dispatch(props.project, props.planId, token)).plan);
    } catch (error) {
      await refresh();
      throw error;
    }
  });
}
function operate(op: 'cancel' | 'reconcile') {
  return run(async () => {
    const cancel = op === 'cancel';
    await confirm(
      cancel ? '后续批次将停止，已安装的软件包不会回滚。' : '将核对回执并根据策略继续下发符合条件的批次。',
      cancel ? '取消计划' : '核对回执',
      '确认',
    );
    credential.value = undefined;
    update((await (cancel ? patchApi.cancelPlan : patchApi.reconcilePlan)(props.project, props.planId)).plan);
  });
}
let timer: ReturnType<typeof setInterval>;
onMounted(() => {
  load();
  timer = setInterval(() => {
    if (!document.hidden && (active.value || plan.value?.verify_pending || plan.value?.case_next_attempt)) load();
  }, 5000);
});
onBeforeUnmount(() => clearInterval(timer));
</script>
