<template>
  <div class="page-container">
    <tool-box tips="物料按 sha256 内容寻址存储，重复上传自动去重。">
      <template #left>
        <span class="artifact-title">物料管理</span>
        <el-upload
          :auto-upload="false"
          :limit="1"
          :show-file-list="false"
          :on-change="onFileChangeEl">
          <el-button type="primary" :loading="uploading">
            <template #icon><MIcon name="upload"/></template>
            上传文件
          </el-button>
        </el-upload>
        <el-button plain :loading="loading" @click="load">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
      </template>
    </tool-box>

    <search-box :show-query="false">
      <el-form-item label="关键字">
        <el-input v-model="keyword" placeholder="名称 / 文件名 / sha256" clearable style="width: 280px" @enter="reload" @clear="reload"/>
      </el-form-item>
    </search-box>

    <div v-loading="loading">
      <el-empty v-if="!loading && rows.length === 0" description="暂无物料"/>
      <MTable v-else row-key="id" hover stripe :data="tableRows" :columns="columns">
        <template #size_display="{ row }">{{ formatSize(row.size) }}</template>
        <template #action="{ row }">
          <el-space size="small">
            <el-button text size="small" @click="download(row)">下载</el-button>
            <el-button text size="small" type="danger" @click="remove(row)">删除</el-button>
          </el-space>
        </template>
      </MTable>
    </div>
    <el-pagination
      v-if="total > 0"
      v-model:current-page="page"
      v-model:page-size="pageSize"
      :total="total"
      style="margin-top: 12px; justify-content: flex-end"
      @change="load"/>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { notifyError } from '@/manage/notify';
import { usePublishSelection } from '@/manage/pageContext';
import { ElMessage as MessagePlugin } from 'element-plus';
import { DialogPlugin } from '@/manage/confirm';
import { artifactApi, downloadFile, type Artifact } from '@/manage/api';
import { formatTime } from '@/manage/format';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

defineOptions({ name: 'ManageArtifacts' });

const loading = ref(false);
const uploading = ref(false);
const keyword = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const rows = ref<Artifact[]>([]);

usePublishSelection(() => {
  const filter: Record<string, unknown> = { kind: '物料列表', total: total.value };
  if (keyword.value) filter.keyword = keyword.value;
  return filter;
});

const columns = [
  { colKey: 'id', title: 'ID', width: 70 },
  { colKey: 'name', title: '名称', width: 180 },
  { colKey: 'filename', title: '文件名', width: 180 },
  { colKey: 'size_display', title: '大小', width: 100 },
  { colKey: 'sha256_short', title: 'SHA256', width: 150 },
  { colKey: 'created_name', title: '上传人', width: 110 },
  { colKey: 'created_display', title: '上传时间', width: 170 },
  { colKey: 'action', title: '操作', width: 140 },
];
const tableRows = computed(() =>
  rows.value.map((row) => ({
    ...row,
    sha256_short: row.sha256 ? `${row.sha256.slice(0, 12)}…` : '-',
    created_display: formatTime(row.created_at),
  })),
);

async function download(row: Artifact) {
  try {
    await downloadFile(artifactApi.downloadUrl(row.id), row.filename || `artifact-${row.id}`);
  } catch (error: any) {
    notifyError(error, '下载失败');
  }
}

function formatSize(size: number) {
  if (!size) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = size;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

async function load() {
  loading.value = true;
  try {
    const data = await artifactApi.list({ page: page.value, page_size: pageSize.value, keyword: keyword.value || undefined });
    rows.value = data.list || [];
    total.value = data.total || 0;
  } catch (error: any) {
    notifyError(error, '加载物料失败');
  } finally {
    loading.value = false;
  }
}
function reload() {
  page.value = 1;
  load();
}

async function onFileChange(files: any[]) {
  const file = files?.[0]?.raw;
  if (!file) return;
  uploading.value = true;
  try {
    await artifactApi.upload(file, file.name);
    MessagePlugin.success('上传成功');
    await reload();
  } catch (error: any) {
    notifyError(error, '上传失败');
  } finally {
    uploading.value = false;
  }
}

// EP el-upload on-change 回调 (uploadFile, uploadFiles)；取 raw 原生 File 复用原上传逻辑
function onFileChangeEl(uploadFile: { raw?: File }) {
  return onFileChange(uploadFile ? [uploadFile] : []);
}

function remove(row: Artifact) {
  // 物料删除不可恢复，与主机/仓库/用户保持一致，先二次确认。
  const dialog = DialogPlugin.confirm({
    header: '删除物料',
    body: `将永久删除物料「${row.name}」（${formatSize(row.size)}），删除后无法恢复。确认删除？`,
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await artifactApi.remove(row.id);
        MessagePlugin.success('已删除');
        dialog.destroy();
        await load();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

onMounted(load);
</script>
<style lang="less" scoped>
@import '@/manage/style/page';

.artifact-title {
  font-size: 18px;
  font-weight: 600;
}
</style>
