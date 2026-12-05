<template>
    <t-dialog
    :header="`关联${GLOBAL_TERMS.INSTANCE}到${GLOBAL_TERMS.CLUSTER}`"
    mode="modal"
    destroy-on-close
    width="860"
    :closeOnOverlayClick="false"
    :footer="false"
    :visible="isShow"
    @close="onCreateCancel"
  >
    <t-alert
      theme="info"
      class="associate-tip"
      :message="`本操作仅把 ${GLOBAL_TERMS.INSTANCE} IP 关联到指定 ${GLOBAL_TERMS.CLUSTER}，不会自动安装 Agent。Agent 在主机自行部署后会自动上报状态。`"
    />
    <t-form
      ref="editForm"
      label-width="100px"
      label-align="right"
      class="associate-form"
      :data="formData"
      :rules="rules"
      @submit="onSubmit"
    >
      <t-form-item :label="`目标${GLOBAL_TERMS.CLUSTER}`" name="cluster_id">
        <t-select
          v-model="formData.cluster_id"
          clearable
          filterable
          :placeholder="`请选择归属${GLOBAL_TERMS.CLUSTER}`"
          :popup-props="{ overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` }) }"
        >
          <t-option
            v-for="(item, index) in clusterOptions"
            :value="item.id"
            :disabled="item.disabled"
            :label="item.name"
            :key="index"
          />
        </t-select>
      </t-form-item>

      <t-form-item :label="`候选${GLOBAL_TERMS.INSTANCE}`" name="selected_ips">
        <div class="instance-picker">
          <div class="picker-toolbar">
            <t-input
              v-model="pickerKeyword"
              placeholder="搜索 IP / 固资 / 发行版"
              clearable
              class="picker-keyword"
            >
              <template #prefix-icon><search-icon /></template>
            </t-input>
            <span class="picker-summary">
              已选
              <em>{{ formData.selected_ips.length }}</em>
              / 共 {{ filteredCandidates.length }}
              <template v-if="filteredCandidates.length !== candidates.length">
                （总 {{ candidates.length }}）
              </template>
            </span>
          </div>
          <t-table
            row-key="ip"
            size="small"
            :data="filteredCandidates"
            :columns="pickerColumns"
            :loading="pickerLoading"
            :max-height="320"
            :selected-row-keys="formData.selected_ips"
            :pagination="false"
            empty="默认环境暂无已上报主机"
            @select-change="onPickerSelect"
          />
        </div>
      </t-form-item>

      <t-form-item class="associate-footer">
        <t-space size="10px">
          <t-button id="instance-add-confirm" theme="primary" type="submit">确认</t-button>
          <t-button id="instance-add-cancel" theme="default" variant="base" @click="onCreateCancel">取消</t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch, h } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { useRoute } from 'vue-router';
import { projectsApi } from '@/service/index';
import { GLOBAL_TERMS, INSTANCE_STATUS_OPTIONS } from '@/config/global';

const STATUS_COLOR_MAP: Record<number, string> = {
  1: '#0052d9',
  2: '#008858',
  3: '#f5222d',
};

const emit = defineEmits(['close', 'confirm', 'refresh']);
const props = defineProps({
  isShow: {
    type: Boolean,
    default: false,
  },
  editData: {
    type: Object,
    default: () => null,
  },
});
const route = useRoute();

interface FormState {
  cluster_id: number | '';
  selected_ips: string[];
}

const formData = ref<FormState>({
  cluster_id: '',
  selected_ips: [],
});
const clusterOptions = ref<Array<{ id: number; name: string; disabled?: boolean }>>([]);
const candidates = ref<Array<Record<string, any>>>([]);
const pickerLoading = ref(false);
const pickerKeyword = ref('');

const pickerColumns = [
  { colKey: 'row-select', type: 'multiple', width: 48, fixed: 'left' as const },
  { colKey: 'ip', title: 'IP', width: 140, ellipsis: true },
  {
    colKey: 'status',
    title: 'Agent 状态',
    width: 100,
    cell: (_h: any, { row }: { row: any }) => {
      const opt = INSTANCE_STATUS_OPTIONS[row.status as 1 | 2 | 3] || { label: '-' };
      const color = STATUS_COLOR_MAP[row.status as number] || 'inherit';
      return h('span', { style: { color } }, opt.label || '-');
    },
  },
  {
    colKey: 'clusters',
    title: '已关联环境',
    minWidth: 160,
    cell: (_h: any, { row }: { row: any }) => {
      const list: string[] = row.clusters || [];
      if (!list.length) return h('span', { style: { color: 'var(--td-text-color-placeholder)' } }, '-');
      return h(
        'span',
        { style: { display: 'inline-flex', flexWrap: 'wrap', gap: '4px' } },
        list.map((name) =>
          h(
            'span',
            {
              style: {
                fontSize: '12px',
                lineHeight: '20px',
                padding: '0 8px',
                borderRadius: '4px',
                background: 'var(--td-bg-color-component)',
                color: 'var(--td-text-color-secondary)',
              },
            },
            name,
          ),
        ),
      );
    },
  },
  { colKey: 'os_name', title: '发行版', minWidth: 160, ellipsis: true },
  { colKey: 'asset_id', title: '固资', width: 140, ellipsis: true },
];

const filteredCandidates = computed(() => {
  const kw = pickerKeyword.value.trim().toLowerCase();
  if (!kw) return candidates.value;
  return candidates.value.filter((row) => {
    return (
      (row.ip || '').toLowerCase().includes(kw) ||
      (row.asset_id || '').toLowerCase().includes(kw) ||
      (row.os_name || '').toLowerCase().includes(kw) ||
      (row.clusters || []).some((c: string) => c.toLowerCase().includes(kw))
    );
  });
});

const onCreateCancel = () => emit('close');
const onReset = () => {
  formData.value = { cluster_id: '', selected_ips: [] };
  pickerKeyword.value = '';
};

const onPickerSelect = (selectedKeys: Array<string | number>) => {
  formData.value.selected_ips = selectedKeys.map((k) => String(k));
};

const pickerIpValidator = () => {
  return new Promise((resolve) => {
    if (formData.value.selected_ips.length === 0) {
      return resolve({ result: false, message: `请至少勾选一台${GLOBAL_TERMS.INSTANCE}`, type: 'error' });
    }
    return resolve({ result: true });
  });
};

const rules = computed(() => ({
  cluster_id: [{ required: true, message: `${GLOBAL_TERMS.CLUSTER}不能为空` }],
  selected_ips: [{ validator: pickerIpValidator }],
}));

const onQueryClusterData = async () => {
  const page_request = { page_size: 999, page_number: 1 };
  projectsApi
    .getClusterList({ page_request, project_id: route.query.project_id })
    .then((data: any) => {
      if (data) clusterOptions.value = data.clusters;
    })
    .catch((error: any) => {
      clusterOptions.value = [];
      MessagePlugin.error(error.msg);
    });
};

// 候选主机来源 = 当前项目下所有已上报主机（按 IP 去重）。
// 不限定 cluster_id：目标环境由用户在弹窗中选择，已存在的关联由后端幂等处理。
const fetchCandidates = async () => {
  const projectId = String(route.query.project_id || '');
  if (!projectId) {
    MessagePlugin.error('当前页面缺少 project_id 参数，无法加载候选主机');
    candidates.value = [];
    return;
  }
  pickerLoading.value = true;
  try {
    const data: any = await projectsApi.getClusterInstanceMappingsList({
      project_id: projectId,
      page_request: { page_size: 999, page_number: 1 },
    });
    const rows: any[] = data?.instances || [];
    // 同一台主机若关联到多个环境，会出现多条 mapping；按 IP 聚合，合并 cluster 名称
    const grouped = new Map<string, any>();
    rows.forEach((it: any) => {
      const clusterName = resolveClusterName(it);
      if (!grouped.has(it.ip)) {
        grouped.set(it.ip, {
          ip: it.ip,
          status: it.status,
          os_name: it.os_name || '-',
          asset_id: it.asset_id || '-',
          clusters: clusterName ? [clusterName] : [],
        });
      } else if (clusterName) {
        const existing = grouped.get(it.ip);
        if (!existing.clusters.includes(clusterName)) existing.clusters.push(clusterName);
      }
    });
    candidates.value = Array.from(grouped.values());
  } catch (e: any) {
    candidates.value = [];
    MessagePlugin.error(e?.msg || '获取候选主机失败');
  } finally {
    pickerLoading.value = false;
  }
};

// 从一条 mapping 记录中解析出对应的 cluster 名称
const resolveClusterName = (row: any): string => {
  if (!row || typeof row.projects === 'string') return '';
  const project = row.projects?.[0];
  if (!project?.clusters) return '';
  const hit = project.clusters.find((c: any) => String(c.cluster_id) === String(row.cluster_id));
  return hit?.cluster_name || '';
};

const onSubmit = ({ validateResult }: any) => {
  if (validateResult !== true) return;
  const projectId = String(route.query.project_id || '');
  if (!projectId) {
    MessagePlugin.error('当前页面缺少 project_id 参数');
    return;
  }
  const { cluster_id } = formData.value;
  const uniqIps = Array.from(new Set(formData.value.selected_ips));
  if (uniqIps.length === 0) return;
  emit('confirm', {
    cluster_id,
    project_id: projectId,
    ips: JSON.stringify(uniqIps),
  });
};

watch(
  () => props.editData,
  (val) => {
    if (val) Object.assign(formData.value, val);
  },
);
watch(
  () => props.isShow,
  (val) => {
    if (val) {
      onReset();
      onQueryClusterData();
      fetchCandidates();
    }
  },
);
</script>

<style lang="less" scoped>
.associate-tip {
  margin-bottom: 16px;
}
.associate-form {
  :deep(.t-form__label) {
    color: var(--td-text-color-secondary);
    font-size: 13px;
  }
}
.instance-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  border: 1px solid var(--td-component-stroke);
  border-radius: 6px;
  padding: 10px 12px;
  background: var(--td-bg-color-container);
}
.picker-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  .picker-keyword {
    max-width: 320px;
  }
  .picker-summary {
    margin-left: auto;
    font-size: 12px;
    color: var(--td-text-color-secondary);
    em {
      font-style: normal;
      color: var(--td-brand-color);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  }
}
.associate-footer {
  margin-top: 8px;
  :deep(.t-form__controls) {
    margin-left: 0 !important;
  }
  display: flex;
  justify-content: flex-end;
}
</style>
