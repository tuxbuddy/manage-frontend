<template>
  <div class="schedule-panel">
    <div class="schedule-heading">
      <div>
        <strong>定时同步</strong>
        <span>调度任务继续使用现有预检、Mutation Lock、Worker 和不可变 Revision。</span>
      </div>
      <t-tag v-if="schedule" :theme="statusTheme" variant="light">{{ statusLabel }}</t-tag>
    </div>
    <t-form layout="inline" :data="form" label-align="top">
      <t-form-item label="周期">
        <t-select v-model="form.cadence" :options="cadenceOptions" class="short-field" />
      </t-form-item>
      <t-form-item v-if="form.cadence === RepositorySyncScheduleCadence.Weekly" label="星期">
        <t-select v-model="form.day_of_week" :options="weekdayOptions" class="short-field" />
      </t-form-item>
      <t-form-item label="时区">
        <t-select v-model="form.timezone" :options="timezoneOptions" filterable class="timezone-field" />
      </t-form-item>
      <t-form-item label="执行时间">
        <t-time-picker v-model="executionTime" format="HH:mm" :clearable="false" />
      </t-form-item>
      <t-form-item label="失败暂停阈值">
        <t-input-number v-model="form.failure_threshold" :min="1" :max="100" />
      </t-form-item>
    </t-form>
    <div class="schedule-footer">
      <div class="schedule-meta">
        <span>下次同步：{{ formatTimestamp(schedule?.next_run_at) }}</span>
        <span>连续失败：{{ schedule?.consecutive_failures || 0 }}</span>
        <span v-if="schedule?.last_error_code" class="schedule-error">
          {{ schedule.last_error_code }} · {{ schedule.last_error_message }}
        </span>
      </div>
      <t-space>
        <t-button
          v-if="schedule && schedule.status !== RepositorySyncScheduleStatus.Paused"
          variant="outline"
          :loading="statusChanging"
          @click="changeStatus('pause')"
        >
          暂停
        </t-button>
        <t-button v-else-if="schedule" variant="outline" :loading="statusChanging" @click="changeStatus('resume')">
          恢复
        </t-button>
        <t-button theme="primary" :loading="saving" @click="save">保存计划</t-button>
      </t-space>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { repositoryApi } from '@/service';
import { RepositorySyncSchedule, RepositorySyncScheduleCadence, RepositorySyncScheduleStatus } from '../types';
import { formatTimestamp, repositoryErrorMessage } from '../utils';

const props = defineProps<{ repositoryId: string }>();
const emit = defineEmits<{ (event: 'updated'): void }>();
const schedule = ref<RepositorySyncSchedule | null>(null);
const saving = ref(false);
const statusChanging = ref(false);
const executionTime = ref('02:00');
/** defaultForm：封装本页面复用的数据转换或交互步骤。 */
const defaultForm = () => ({
  cadence: RepositorySyncScheduleCadence.Daily,
  timezone: 'Asia/Shanghai',
  day_of_week: 1,
  hour: 2,
  minute: 0,
  failure_threshold: 3,
});
const form = reactive(defaultForm());
const cadenceOptions = [
  { label: '每天', value: RepositorySyncScheduleCadence.Daily },
  { label: '每周', value: RepositorySyncScheduleCadence.Weekly },
];
const weekdayOptions = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map((label, value) => ({
  label,
  value,
}));
const timezoneOptions = ['Asia/Shanghai', 'UTC'].map((value) => ({ label: value, value }));
const statusLabel = computed(() => {
  if (schedule.value?.status === RepositorySyncScheduleStatus.Enabled) return '已启用';
  if (schedule.value?.status === RepositorySyncScheduleStatus.AutoPaused) return '连续失败，已自动暂停';
  return '已暂停';
});
const statusTheme = computed(() => {
  if (schedule.value?.status === RepositorySyncScheduleStatus.Enabled) return 'success';
  if (schedule.value?.status === RepositorySyncScheduleStatus.AutoPaused) return 'danger';
  return 'warning';
});

/** applySchedule：应用用户选择的配置并刷新相关视图。 */
function applySchedule(value: RepositorySyncSchedule) {
  schedule.value = value;
  form.cadence = value.cadence;
  form.timezone = value.timezone;
  form.day_of_week = value.day_of_week;
  form.hour = value.hour;
  form.minute = value.minute;
  form.failure_threshold = value.failure_threshold;
  executionTime.value = `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}`;
}

/** resetSchedule：重置本页面的临时状态。 */
function resetSchedule() {
  schedule.value = null;
  Object.assign(form, defaultForm());
  executionTime.value = '02:00';
}

/** load：读取服务端数据并维护当前页面的加载状态。 */
async function load() {
  const { repositoryId } = props;
  resetSchedule();
  try {
    const response: any = await repositoryApi.describeRepositorySyncSchedule({ repository_id: repositoryId });
    if (props.repositoryId === repositoryId && response?.schedule) applySchedule(response.schedule);
  } catch (error: any) {
    if (props.repositoryId !== repositoryId) return;
    const message = repositoryErrorMessage(error, '读取定时同步计划失败');
    if (/not found|不存在|未创建/i.test(message)) {
      return;
    }
    MessagePlugin.error(message);
  }
}

/** save：封装本页面复用的数据转换或交互步骤。 */
async function save() {
  const [hour, minute] = executionTime.value.split(':').map(Number);
  form.hour = hour;
  form.minute = minute;
  saving.value = true;
  try {
    const response: any = await repositoryApi.upsertRepositorySyncSchedule({
      repository_id: props.repositoryId,
      spec: { ...form },
    });
    if (response?.schedule) applySchedule(response.schedule);
    MessagePlugin.success('定时同步计划已保存');
    emit('updated');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '保存定时同步计划失败'));
  } finally {
    saving.value = false;
  }
}

/** changeStatus：封装本页面复用的数据转换或交互步骤。 */
async function changeStatus(action: 'pause' | 'resume') {
  statusChanging.value = true;
  try {
    const method =
      action === 'pause' ? repositoryApi.pauseRepositorySyncSchedule : repositoryApi.resumeRepositorySyncSchedule;
    const response: any = await method({ repository_id: props.repositoryId });
    if (response?.schedule) applySchedule(response.schedule);
    MessagePlugin.success(action === 'pause' ? '定时同步已暂停' : '定时同步已恢复');
    emit('updated');
  } catch (error: any) {
    MessagePlugin.error(repositoryErrorMessage(error, '更新定时同步状态失败'));
  } finally {
    statusChanging.value = false;
  }
}

watch(
  () => props.repositoryId,
  (repositoryId, previousRepositoryId) => {
    if (repositoryId && repositoryId !== previousRepositoryId) load();
  },
  { immediate: true },
);
</script>

<style scoped lang="less">
.schedule-panel {
  display: grid;
  gap: 16px;
  width: 100%;
  padding: 18px;
  border: 1px solid var(--td-component-stroke);
}

.schedule-heading,
.schedule-footer,
.schedule-meta {
  display: flex;
  align-items: center;
}

.schedule-heading,
.schedule-footer {
  justify-content: space-between;
  gap: 20px;
}

.schedule-heading > div {
  display: grid;
  gap: 4px;
}

.schedule-heading span,
.schedule-meta {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.schedule-meta {
  flex-wrap: wrap;
  gap: 16px;
}

.schedule-error {
  color: var(--td-error-color);
}

.short-field {
  width: 120px;
}

.timezone-field {
  width: 180px;
}

@media (max-width: 900px) {
  .schedule-heading,
  .schedule-footer {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
