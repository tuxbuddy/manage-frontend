<template>
  <div class="wf-bar">
    <el-button
      v-if="canEdit"
      type="primary"
      @click="
        form = empty();
        editor = true;
      "
      >登记补丁</el-button
    >
    <el-button v-if="canEdit" :disabled="busy" @click="sync">从漏洞清单同步</el-button>
    <el-input
      v-model="term"
      clearable
      placeholder="软件包或公告"
      :disabled="busy"
      @keyup.enter="search"
      @clear="search" />
    <el-select v-model="level" clearable placeholder="全部等级" :disabled="busy" @change="search">
      <el-option v-for="s in levels" :key="s" :value="s" :label="severity[s]" />
    </el-select>
    <el-button :loading="busy" @click="search">查询</el-button>
  </div>
  <el-table v-loading="busy" row-key="id" :data="rows">
    <el-table-column label="软件包 / 公告" min-width="218"
      ><template #default="{ row }"
        ><b>{{ row.package_name }}</b>
        <div class="wf-muted">{{ row.advisory_id }}</div></template
      ></el-table-column
    >
    <el-table-column label="风险" width="88"
      ><template #default="{ row }"
        ><el-tag :type="tone(row.severity.toLowerCase())">{{
          severity[row.severity] || row.severity
        }}</el-tag></template
      ></el-table-column
    >
    <el-table-column prop="fixed_version" label="修复版本" min-width="152" />
    <el-table-column label="发行版 / 架构" min-width="166"
      ><template #default="{ row }"
        >{{ row.distro || '通用' }} · {{ row.arch || '全部架构' }}</template
      ></el-table-column
    >
    <el-table-column label="重启要求" min-width="104"
      ><template #default="{ row }">{{ row.reboot_required ? '必须重启' : '由节点判定' }}</template></el-table-column
    >
    <el-table-column label="来源" width="94"
      ><template #default="{ row }">{{ row.source === 'manual' ? '人工登记' : '漏洞同步' }}</template></el-table-column
    >
    <el-table-column prop="title" label="标题" min-width="158" show-overflow-tooltip />
  </el-table>
  <el-pagination
    v-model:current-page="page"
    :total="total"
    :disabled="busy"
    :page-size="25"
    small
    layout="total,prev,pager,next"
    @current-change="load" />
  <el-drawer v-model="editor" title="登记补丁" size="min(580px,100%)" destroy-on-close>
    <el-form label-position="top">
      <div class="wf-grid">
        <el-form-item label="软件包" required><el-input v-model="form.package_name" /></el-form-item>
        <el-form-item label="完整修复版本" required
          ><el-input v-model="form.fixed_version" placeholder="含发行修订号"
        /></el-form-item>
      </div>
      <el-form-item label="公告编号"
        ><el-input v-model="form.advisory_id" maxlength="128" placeholder="留空自动生成"
      /></el-form-item>
      <el-form-item label="标题"><el-input v-model="form.title" maxlength="512" /></el-form-item>
      <div class="wf-grid">
        <el-form-item label="类别"
          ><el-select v-model="form.kind">
            <el-option value="security" label="安全修复" /><el-option value="bugfix" label="缺陷修复" /><el-option
              value="enhancement"
              label="功能改进" /> </el-select
        ></el-form-item>
        <el-form-item label="风险"
          ><el-select v-model="form.severity">
            <el-option v-for="s in levels" :key="s" :label="severity[s]" :value="s" /> </el-select
        ></el-form-item>
      </div>
      <div class="wf-grid">
        <el-form-item label="发行版"><el-input v-model="form.distro" placeholder="如 ubuntu" /></el-form-item>
        <el-form-item label="架构"><el-input v-model="form.arch" placeholder="如 x86_64" /></el-form-item>
      </div>
      <el-form-item label="CVE（逗号分隔）"><el-input v-model="form.cves" /></el-form-item>
      <el-checkbox v-model="form.reboot_required">安装后必须重启</el-checkbox>
      <p class="wf-muted">此条目将参与匹配基线的评估。相同公告、包、版本、发行版和架构的条目会被更新。</p>
    </el-form>
    <template #footer>
      <el-button @click="editor = false">取消</el-button>
      <el-button
        :loading="busy"
        :disabled="!form.package_name.trim() || !form.fixed_version.trim()"
        type="primary"
        @click="save"
        >保存条目</el-button
      >
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { patchApi, type PatchCatalogEntry } from '@/manage/api/patch';
import { levels, severity } from './patchInputs';
import { useAction, tone } from './shared';

const props = defineProps<{ project: number; canEdit: boolean }>();
const { run, busy } = useAction();
const term = ref('');
const level = ref('');
const page = ref(1);
const total = ref(0);
const rows = ref<PatchCatalogEntry[]>([]);
const editor = ref(false);
const empty = () => ({
  package_name: '',
  fixed_version: '',
  advisory_id: '',
  title: '',
  arch: '',
  distro: '',
  kind: 'security',
  severity: 'HIGH',
  reboot_required: false,
  cves: '',
});
const form = ref(empty());
async function reload() {
  const data = await patchApi.catalog(props.project, {
    keyword: term.value.trim(),
    severity: level.value,
    page: page.value,
    page_size: 25,
  });
  rows.value = data.list || [];
  total.value = data.total;
}
function load() {
  return run(reload);
}
function search() {
  page.value = 1;
  load();
}
function sync() {
  return run(async () => {
    const { synced } = await patchApi.syncCatalog(props.project);
    ElMessage.success(`已处理 ${synced} 条补丁记录`);
    page.value = 1;
    await reload();
  });
}
function save() {
  return run(async () => {
    const { cves, ...input } = form.value;
    await patchApi.createCatalogEntry(props.project, { ...input, cve_ids: cves.split(/[,，\s]+/).filter(Boolean) });
    editor.value = false;
    term.value = '';
    level.value = '';
    page.value = 1;
    await reload();
  });
}
onMounted(load);
</script>
