<template>
  <div v-loading="dataLoading">
    <card-info cardTitle="操作信息">
      <t-form v-if="detailData" colon label-width="100px" class="form-with-tooltips" :data="detailData">
        <t-row :gutter="{ xs: 2, sm: 4, md: 6, lg: 8, xl: 8, xxl: 10 }">
          <t-col :span="4">
            <t-form-item label="IP">{{ detailData.ip || '' }}</t-form-item>
          </t-col>
          <t-col :span="4">
            <t-form-item label="操作人">{{ detailData.operator || '' }}</t-form-item>
          </t-col>
          <t-col :span="4">
            <t-form-item label="任务创建时间">{{ formatDate(detailData.create_time) }}</t-form-item>
          </t-col>
        </t-row>
        <t-row :gutter="{ xs: 2, sm: 4, md: 6, lg: 8, xl: 8, xxl: 10 }">
          <t-col :span="4">
            <t-form-item label="任务ID">{{ detailData.task_id || '' }}</t-form-item>
          </t-col>
          <t-col :span="4">
            <t-form-item label="状态">
              <t-tag v-if="detailData.status === 'success'" theme="success" variant="light">已完成</t-tag>
              <t-tag v-else-if="detailData.status === 'running'" theme="primary" variant="light">
                <template #icon>
                  <loading-icon />
                </template>
                执行中
              </t-tag>
              <t-tag v-else theme="danger" variant="light">{{
                detailData.status === 'timeout' ? '执行超时' : '执行失败'
              }}</t-tag>
            </t-form-item>
          </t-col>

          <t-col :span="4">
            <t-form-item label="任务结束时间">{{ formatDate(detailData.end_time) }}</t-form-item>
          </t-col>
        </t-row>
      </t-form>
    </card-info>
    <card-info cardTitle="执行结果" style="margin-top: 32px">
      <t-form v-if="detailData" colon label-width="100px" class="form-with-tooltips" :data="detailData">
        <t-row :gutter="{ xs: 2, sm: 4, md: 6, lg: 8, xl: 8, xxl: 10 }">
          <t-col :span="9">
            <t-form-item label="生成文件">
              <div style="display: flex; flex-direction: column; width: 100%">
                <a id="log-file-name" v-for="file in detailData?.files" :key="file.name" @click="openUrl(file.download_url)">{{
                  file.name
                }}</a>
              </div>
            </t-form-item>
          </t-col>
        </t-row>
        <t-row v-if="displayOutput" :gutter="{ xs: 2, sm: 4, md: 6, lg: 8, xl: 8, xxl: 10 }">
          <t-col :span="9">
            <t-form-item label="输出内容">
              <pre class="log-output-pre">{{ displayOutput }}</pre>
            </t-form-item>
          </t-col>
        </t-row>
        <t-row v-if="displayErrorMsg" :gutter="{ xs: 2, sm: 4, md: 6, lg: 8, xl: 8, xxl: 10 }">
          <t-col :span="9">
            <t-form-item label="错误信息">
              <pre class="log-output-pre">{{ displayErrorMsg }}</pre>
            </t-form-item>
          </t-col>
        </t-row>
      </t-form>
    </card-info>
  </div>
</template>

<script>
import dayjs from 'dayjs';
import CardInfo from '@/components/card-info/index.vue';
import { monitorApi } from '@/service/index';
import { LoadingIcon } from 'tdesign-icons-vue-next';

export default {
  name: 'InstanceOPLog',
  components: { CardInfo, LoadingIcon },
  data() {
    return {
      dataLoading: false,
      intervalTimer: null,
      detailData: null,
    };
  },
  async mounted() {
    await this.initData(true);
    this.$nextTick(() => {
      this.initTimer();
    });
  },
  beforeUnmount() {
    clearInterval(this.intervalTimer);
  },
  computed: {
    // 输出内容优先 output；历史误存 FAILED 时后端可能只填 msg
    displayOutput() {
      const output = this.normalizeNewlines(this.detailData?.output);
      const msg = this.normalizeNewlines(this.detailData?.msg);
      if (output) return output;
      if (msg && this.looksLikeCommandOutput(msg)) return msg;
      return '';
    },
    displayErrorMsg() {
      const output = this.normalizeNewlines(this.detailData?.output);
      const msg = this.normalizeNewlines(this.detailData?.msg);
      if (!msg || msg === output) return '';
      if (this.looksLikeCommandOutput(msg) && !output) return '';
      return msg;
    },
  },
  methods: {
    initTimer() {
      if (this.detailData && this.detailData.status === 'running') {
        this.intervalTimer = setInterval(() => {
          this.initData();
        }, 5000);
      }
    },
    async initData(isFirst = false) {
      if (isFirst) {
        this.dataLoading = true;
      }
      try {
        const { task_id } = this.$route.query;
        const res = await monitorApi.fetchDescribeAction({ task_id: String(task_id) });
        this.detailData = res;
        if (this.detailData.status !== 'running') {
          clearInterval(this.intervalTimer);
        }
        this.dataLoading = false;
      } catch (error) {
        clearInterval(this.intervalTimer);
        this.detailData = null;
        this.$message.error(error.msg);
        this.dataLoading = false;
      }
    },
    openUrl(url) {
      window.open(url, '_blank');
    },
    formatDate(value) {
      return value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '';
    },
    normalizeNewlines(str) {
      if (!str) return '';
      return String(str).replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    },
    looksLikeCommandOutput(text) {
        return /sysdiagnose:(success|failed)/i.test(text) || text.includes('icmp_seq=') || text.includes('packets transmitted');
    },
  },
};
</script>

<style scoped>
.log-output-pre {
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
  font-family: inherit;
  font-size: inherit;
  line-height: 1.6;
}
</style>
