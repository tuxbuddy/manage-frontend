<template>
	<div v-loading="dataLoading" class="list-common-table">
		<template v-if="sourceType !== 'software'">
			<h3>
				命令助手为用户提供各种常用且实用操作命令，包括命令生成、参数设置、命令拷贝等功能，用户可一键复制命令实现自动诊断，对{{
					GLOBAL_TERMS.INSTANCE
				}}进行日常运维维护管理操作
			</h3>
			<t-tabs v-model="curTab" size="large" theme="normal" class="tab-scroll mt20" @change="onTabChange">
				<t-tab-panel value="1" label="公共命令"></t-tab-panel>
				<t-tab-panel value="3" label="自定义命令"></t-tab-panel>
				<t-tab-panel value="2" label="执行记录"></t-tab-panel>
			</t-tabs>
		</template>
		<template v-if="curTab === '1' || curTab === '3'">
			<div v-if="curTab === '3'">
				<t-button id="command-helper-create" v-if="
					true
				" class="mt20" theme="primary" style="margin-bottom: 16px" @click="handlerCreateCommand">
					<template #icon><add-icon /></template>
					新增命令
				</t-button>
				<search-box :showSearch="false">
					<t-form labelAlign="left" layout="inline" :label-width="0" colon>
						<t-form-item name="title">
							<t-input-adornment prepend="命令标题：" :append="tldSelect">
								<t-input v-model="searchData.title" clearable filterable placeholder="命令标题" @enter="onSearch"
									@clear="onSearch" />
							</t-input-adornment>
						</t-form-item>
					</t-form>
				</search-box>
			</div>
			<search-box :showSearch="false" v-else>
				<t-form labelAlign="left" layout="inline" :label-width="0" colon>
					<t-form-item name="type" class="cmd-type-filter">
						<t-input-adornment prepend="执行类型：">
							<div class="cmd-type-radio">
								<t-radio-group v-model="searchData.type" @change="onSearch">
									<t-radio-button value="all" :disabled="sourceType === 'software'">全部类型</t-radio-button>
									<t-radio-button v-for="(type, index) in typesOptions" :key="index" :value="type.value"
										:disabled="sourceType === 'software'">{{ type.label }}</t-radio-button>
								</t-radio-group>
							</div>
						</t-input-adornment>
					</t-form-item>
					<t-form-item name="domain">
						<t-input-adornment prepend="作用范围：">
							<t-select v-model="searchData.domain" clearable filterable placeholder="作用范围" :options="domainOptions"
								:popup-props="{ overlayInnerStyle: (trigger) => ({ width: `${trigger.offsetWidth}px` }) }"
								@change="onSearch" />
						</t-input-adornment>
					</t-form-item>
					<t-form-item name="title">
						<t-input-adornment :append="tldSelect">
							<t-input v-model="searchData.title" placeholder="请输入" style="width: 280px" clearable @clear="onSearch"
								@enter="onSearch" />
						</t-input-adornment>
					</t-form-item>
					<t-form-item v-if="sourceType === 'software'">
						<t-button id="command-helper-more"
							@click="() => this.$router.push('/monitor/commandHelper?project_id=35')">更多操作</t-button>
					</t-form-item>
				</t-form>
			</search-box>
			<div class="cmd-list mt20">
				<div v-if="data.length" class="cmd-row">
					<div class="cmd-col" v-for="item in data" :key="item.id" :span="3">
						<div @click="fetchDetail(item.id)">
							<t-card size="small" :hoverShadow="true" :title="item.title"
								:subtitle="`命令类型: ${item.type} | 作用范围: ${item.domain}`" class="card-container">
								<template #actions>
									<div v-if="item.is_hot" class="card-icon"></div>
								</template>
								<template #content>
									<div class="card-content">
										<p class="cmd-desc">{{ item.detail }}</p>
									</div>
								</template>
								<template #footer v-if="curTab === '3'">
									<div class="cmd-footer">
										<span v-if="
											isIpDetail ||
											true
										" @click.stop="fetchDetail(item.id)">执行命令</span>
										<div v-if="
											isIpDetail ||
											true
										" class="line"></div>
										<span @click.stop="copyText(item.content)">复制命令</span>
										<div v-if="
											true
										" class="line"></div>
										<span v-if="
											true
										" @click.stop="handlerEditCommand(item, 'edit')">修改命令</span>
										<div v-if="
											true
										" class="line"></div>
										<span v-if="
											true
										" @click.stop="handlerDeleteCommand(item.id, item.user)">删除命令</span>
									</div>
								</template>
								<template #footer v-else>
									<div class="cmd-footer">
										<span v-if="
											(isIpDetail ||
											true) && item.is_run
										" @click.stop="fetchDetail(item.id)">执行命令</span>
										<div v-if="
											(isIpDetail ||
											true) && item.is_run
										" class="line"></div>
										<span @click.stop="copyText(item.content)">复制命令</span>
									</div>
								</template>
							</t-card>
						</div>
					</div>
				</div>
				<div v-else class="empty">暂无数据</div>
			</div>
			<t-pagination v-model="pagination.current" :total="pagination.total" v-model:page-size="pagination.pageSize"
				@change="onChange" />
			<!-- 查看详情 -->
			<t-drawer :visible="visible" size="40%" :header="detailData?.is_run ? '执行命令' : '查看命令'"
				@close="handlerClose" @confirm="handlerConfirm" @preview="handlerPreview">
				<drawer-content v-if="visible" ref="drawerContent" :data="detailData" :initIp="initIp" />
				<template #footer>
					<t-button id="command-helper-preview" v-if="detailData?.is_run" variant="outline"
						:loading="previewLoading" :disabled="submitLoading" @click="handlerPreview">预览</t-button>
					<t-button id="command-helper-close3" v-if="
						detailData?.is_run &&
						(isIpDetail ||
							true)
					" :loading="previewLoading" :disabled="submitLoading" @click="handlerConfirm">执行</t-button>
					<t-button id="command-helper-close2" variant="outline" @click="handlerClose">关闭</t-button>
				</template>
			</t-drawer>
			<!-- 新增/编辑 -->
			<t-drawer destroyOnClose :visible="createVisible" size="40%" :header="formType === 'create' ? '新增命令' : '编辑命令'"
				@close="() => (this.createVisible = false)">
				<create-form v-if="createVisible" ref="createContent" :formData="detailData" :formType="formType"
					:initIp="initIp" />
				<template #footer>
					<t-button id="command-helper-submit" @click="handlerCreateSubmit">提交</t-button>
					<t-button id="command-helper-close" variant="outline"
						@click="() => (this.createVisible = false)">关闭</t-button>
				</template>
			</t-drawer>
		</template>
		<logs-list v-else :initIp="initIp" @rerun="handleRerun" />
		<confirm-form v-if="isShowFormModal" :isShow="isShowFormModal" :data="confirmData" @close="onClose"
			@confirm="onConfirm" />
	</div>
</template>
<script lang="jsx">
import { SearchIcon, AddIcon } from 'tdesign-icons-vue-next';
import { monitorApi } from '@/service/index';
import DrawerContent from './drawerContent.vue';
import LogsList from './logsList.vue';
import confirmForm from './confirmForm.vue';
import SearchBox from '@/components/table-list/components/search-box.vue';
import CreateForm from './createForm.vue';
import { getUserStore } from '@/store/modules/user';
import { GLOBAL_TERMS } from '@/config/global';
import {
  commandErrorMessage, missingCommandParameters, prepareCommandRerun, serializeCommandParameters,
} from './rerun';

export default {
  name: 'CommandHelper',
  components: { DrawerContent, LogsList, confirmForm, SearchBox, AddIcon, CreateForm },
  props: {
    sourceType: {
      type: String,
      default: '',
    },
  },
  /** data：初始化组件需要的响应式数据。 */
  data () {
    return {
      GLOBAL_TERMS,
      tldSelect: () => (
        <t-button id="command-helper-search" theme="default" variant="base" onClick={() => this.onSearch()}>
          <SearchIcon />
        </t-button>
      ),
      dataLoading: false,
      previewLoading: false,
      submitLoading: false,
      rerunLoading: false,
      curTab: '1',
      typesOptions: [],
      domainOptions: [],
      data: [],
      searchData: {
        type: 'all',
        domain: null,
        title: null,
      },
      pagination: {
        pageSize: 20,
        total: 0,
        current: 1,
      },
      visible: false,
      createVisible: false, //  新增/编辑抽屉
      detailData: null,
      isShowFormModal: false,
      confirmData: null,
      initIp: null, // 初始ip
      formType: 'create', // 表单类型：create 或 edit
      username: '',
    };
  },
  computed: {
    isIpDetail () {
      return this.$route.path.indexOf('/ipDetail') > -1;
    },
  },
  async mounted () {
    if (this.sourceType === 'software') {
      this.searchData.type = '软件包';
    }
    this.getTypes();
    await this.onSearch();
    const userInfo = getUserStore().userInfo || {};
    this.username = userInfo?.login_name || userInfo?.user?.login_name || '';
    const { id, ip } = this.$route.query;
    this.initIp = ip ?? null;
    // 如果 URL 中已有 id，直接加载详情，但不触发路由更新（fetchDetail 内部会检查）
    if (id) {
      // 使用 nextTick 确保在数据加载完成后再调用，避免路由冲突
      this.$nextTick(() => {
        this.fetchDetail(id);
      });
    }
  },
  methods: {
    async getTypes () {
      try {
        const { types, domains } = await monitorApi.fetchListCmdTypes();
        this.typesOptions = types.map((v) => ({ label: v, value: v }));
        this.domainOptions = domains.map((v) => ({ label: v, value: v }));
      } catch (error) {
        this.typesOptions = [];
        this.domainOptions = [];
        this.$message.error(error.msg);
      }
    },
    onSearch () {
      this.pagination.current = 1;
      if (this.curTab === '3') {
        this.fetchCustomData();
      } else {
        this.fetchData();
      }
    },
    onChange (curr) {
      const { current, pageSize } = curr;
      this.pagination.current = current;
      this.pagination.pageSize = pageSize;
      if (this.curTab === '3') {
        this.fetchCustomData();
      } else {
        this.fetchData();
      }
    },
    onTabChange () {
      if (this.curTab === '3') {
        this.fetchCustomData();
      } else {
        this.fetchData();
      }
    },
    async fetchData () {
      this.dataLoading = true;
      try {
        this.searchData.title = this.searchData.title?.trim();
        const { type, domain, title } = this.searchData;
        const { current, pageSize } = this.pagination;
        const params = {
          page_request: {
            page_size: pageSize,
            page_number: current,
          },
          ...(type && type !== 'all' ? { type } : {}),
          ...(title ? { title } : {}),
          ...(domain ? { domain } : {}),
        };
        if (this.sourceType === 'software') {
          params.type = '软件包';
        }
        const { cmds = [], page_response } = await monitorApi.fetchListGlobalCmds(params);
        this.data = cmds;
        this.pagination.total = Number(page_response.count);
        this.dataLoading = false;
      } catch (error) {
        this.data = [];
        this.$message.error(error.msg);
        this.dataLoading = false;
      }
    },
    async fetchCustomData () {
      this.dataLoading = true;
      try {
        this.searchData.title = this.searchData.title?.trim();
        const { title } = this.searchData;
        const { current, pageSize } = this.pagination;
        const { project_id } = this.$route.query;
        const params = {
          page_request: {
            page_size: pageSize,
            page_number: current,
          },
          project_id: Number(project_id),
          ...(this.initIp ? { user: this.username } : {}),
          ...(title ? { title } : {}),
        };
        const { cmds = [], page_response } = await monitorApi.fetchListCustomCmds(params);
        this.data = cmds;
        this.pagination.total = Number(page_response.count);
        this.dataLoading = false;
      } catch (error) {
        this.data = [];
        this.$message.error(error.msg);
        this.dataLoading = false;
      }
    },
    async fetchDetail (id) {
      try {
        const res = await monitorApi.fetchDescribeCmd({ id });
        this.detailData = res;
        setTimeout(() => {
          this.visible = true;
        }, 500);
        const { path, query } = this.$route;
        // 只有当 id 参数不存在或值不同时才更新路由，避免无限重定向
        const currentId = query.id;
        const idStr = String(id);
        if (currentId !== idStr) {
          this.$router.replace({ path, query: { ...query, id: idStr } });
        }
      } catch (error) {
        this.detailData = null;
        this.$message.error(error.msg);
        this.visible = false;
      }
    },
    handlerCreateCommand () {
      // 初始化表单数据
      this.detailData = {
        title: '',
        type: '自定义',
        domain: '自定义',
        detail: '',
        language: 'shell',
        demo_code: '',
        create_time: new Date(),
        timeout: '2',
        is_run: false,
      };
      this.formType = 'create'; // 设置表单类型为新增
      this.createVisible = true;
    },
    async handlerEditCommand (item, type = 'edit') {
      const { id, user } = item;
      if (user !== this.username) {
        this.$message.error('只能修改自己创建的命令');
        return;
      }
      try {
        // 调用详情接口获取数据
        const res = await monitorApi.fetchDescribeCmd({ id });
        this.detailData = res;
        this.formType = type;
        this.createVisible = true;
      } catch (error) {
        this.$message.error(error.msg || '获取命令详情失败');
      }
    },
    async handlerDeleteCommand (id, user) {
      try {
        if (this.username !== user) {
          this.$message.error('只能删除自己创建的命令');
          return;
        }
        // 确认删除
        const confirmDia = this.$dialog.confirm({
          header: '删除命令',
          body: `你确定要删除该命令？`,
          confirmBtn: '确定',
          cancelBtn: '取消',
          onConfirm: () => {
            // 请求成功后，销毁弹框
            monitorApi
              .deleteCustomCmd({ id, user: this.username })
              .then(() => {
                this.$message.success('删除成功！');
                this.fetchCustomData();
                confirmDia.destroy();
              })
              .catch((error) => {
                this.$message.error(error.msg);
                confirmDia.destroy();
              });
          },
          onClose: () => {
            confirmDia.destroy();
          },
        });
      } catch (error) {
        if (error !== 'cancel') {
          this.$message.error(error.msg || '删除失败');
        }
      }
    },
    async handlerCreateSubmit () {
      try {
        // 验证表单
        const validateRes = await this.$refs.createContent.validateForm();
        if (Object.keys(validateRes).length > 0) return;
        // 获取表单数据
        const formData = this.$refs.createContent.getFormData();
        const { title, detail, type, domain, language, timeout } = formData;
        const { project_id } = this.$route.query;
        const params = {
          ...(this.formType === 'edit' ? { id: this.detailData?.id } : {}),
          project_id: Number(project_id),
          user: this.username,
          title,
          detail,
          type,
          domain,
          language,
          timeout,
          params: [
            {
              name: 'sh',
              value: formData?.demo_code,
            },
          ],
        };
        const method = this.formType === 'create' ? 'createCustomCmd' : 'updateCustomCmd';
        const res = await monitorApi[method]({ ...params });
        if (res) {
          this.createVisible = false;
          this.$message.success(`${this.formType === 'create' ? '新增' : '编辑'}成功`);
          this.fetchCustomData();
        }
      } catch (error) {
        this.$message.error(error?.msg || `${this.formType === 'create' ? '新增' : '编辑'}失败`);
      }
    },
    openUrl (url) {
      if (url) {
        window.open(url, '_blank');
      }
    },
    handlerClose () {
      if (this.submitLoading) {
        this.$message.warning('命令正在下发，请等待结果');
        return;
      }
      const { path, query } = this.$route;
      const { id, ...newQuery } = query; // 获取除id外的参数作为新query，快速入口有ip和tab参数，需要去除
      // 只有当 id 存在时才需要更新路由，避免不必要的导航
      if (id) {
        this.$router.replace({ path, query: { ...newQuery } });
      }
      this.visible = false;
    },
    copyText (text) {
      if (!text) return this.$message.error('复制内容不能为空！');
      this.$copyText(text)
        .then(() => {
          this.$message.success('复制成功');
        })
        .catch(() => {
          this.$message.error('复制失败');
        });
    },
    commandForm (requireTargets = false) {
      const form = this.$refs.drawerContent;
      if (!form || form.restoringTargets || form.tableLoading) throw new Error('正在准备命令和目标主机，请稍后');
      const id = this.detailData?.id;
      if (!this.detailData?.is_run || !/^[1-9]\d*$/.test(String(id))) throw new Error('当前命令不支持执行，请重新打开详情');
      const required = missingCommandParameters(form.paramsList);
      if (required.length) throw new Error(`【${required.join('、')}】不能为空`);
      const selected = this.initIp ? [{ ip: this.initIp }] : form.selectedRowKeys;
      if (requireTargets && !selected.length) throw new Error(`请选择${GLOBAL_TERMS.INSTANCE}`);
      return {
        request: {
          cmd_id: String(id), project_id: Number(this.$route.query.project_id),
          params: serializeCommandParameters(form.paramsList),
        },
        selected, paramsList: form.paramsList.map((param) => ({ ...param })),
      };
    },
    async prepareCommand (preview) {
      if (this.previewLoading || this.submitLoading) return;
      this.previewLoading = true;
      try {
        const { request, selected, paramsList } = this.commandForm(!preview);
        const { cmd } = await monitorApi.buildActionCmd(request);
        if (!this.visible || String(this.detailData?.id) !== request.cmd_id) {
          throw new Error('命令详情已关闭或变化，请重新打开');
        }
        if (!cmd) throw new Error('未能生成执行命令，请检查参数后重试');
        this.confirmData = {
          type: preview ? 'preview' : 'execute', cmd, paramsList, selectedRowKeys: selected,
          request: { ...request, ip: selected.map((instance) => instance.ip) },
        };
        this.isShowFormModal = true;
      } catch (error) {
        this.$message.error(commandErrorMessage(error, '生成命令失败，请稍后重试'));
      } finally {
        this.previewLoading = false;
      }
    },
    handlerPreview () {
      return this.prepareCommand(true);
    },
    handlerConfirm () {
      return this.prepareCommand(false);
    },
    onClose () {
      if (this.submitLoading) {
        this.$message.warning('命令正在下发，请等待结果');
        return;
      }
      this.isShowFormModal = false;
      this.confirmData = null;
    },
    async onConfirm () {
      if (this.submitLoading) return;
      if (this.confirmData?.type !== 'execute' || !this.confirmData.request) {
        this.$message.error('请先预览并确认执行命令');
        return;
      }
      this.submitLoading = true;
      try {
        const params = this.confirmData.request;
        const ips = params.ip;
        const { task_id } = await monitorApi.DoActions(params);
        this.submitLoading = false;
        let taskIDs = [];
        if (Array.isArray(task_id)) taskIDs = task_id;
        else if (task_id) taskIDs = [task_id];
        if (!taskIDs.length) throw new Error('下发响应未返回任务标识，请先查询执行记录，勿重复下发');
        this.onClose();
        this.handlerClose();
        if (taskIDs.length === 1) {
          // 单个ip跳转任务详情
          if (this.$route.path === '/monitor/commandHelper') {
            this.$router.push(
              `/monitor/commandHelper/log?task_id=${taskIDs[0]}&ip=${ips.toString()}&project_id=${params.project_id}`,
            );
          } else {
            this.$router.push(`/ipDetailLog?task_id=${taskIDs[0]}&ip=${ips.toString()}`);
          }
        } else {
          // 多个ip跳转任务记录
          this.curTab = '2';
        }
      } catch (error) {
        this.$message.error(commandErrorMessage(error, '命令下发失败，请检查执行记录后重试'));
      } finally {
        this.submitLoading = false;
      }
    },
    async handleRerun (row) {
      if (this.rerunLoading || this.submitLoading || this.previewLoading) return;
      this.rerunLoading = true;
      try {
        this.dataLoading = true;
        const actionRes = await monitorApi.fetchDescribeAction({ task_id: String(row.task_id) });
        if (!actionRes) {
          throw new Error('获取任务详情失败');
        }
        const cmdId = actionRes.cmd_id || row.cmd_id;
        if (!cmdId) {
          this.$message.error('无法重跑：任务未关联有效的命令ID');
          this.dataLoading = false;
          return;
        }

        const cmdRes = await monitorApi.fetchDescribeCmd({ id: cmdId });
        if (!cmdRes) {
          throw new Error('获取命令详情失败');
        }

        this.detailData = prepareCommandRerun(cmdRes, actionRes, row.ip);
        this.curTab = cmdRes.user === 'global' ? '1' : '3';
        await this.$nextTick();
        this.visible = true;
      } catch (error) {
        this.$message.error(commandErrorMessage(error, '重跑任务失败'));
      } finally {
        this.dataLoading = false;
        this.rerunLoading = false;
      }
    },
  },
};
</script>

<style lang="less" scoped>
@import '@/style/variables.less';

.cmd-type-filter {
	.cmd-type-radio {
		display: flex;
		align-items: center;
		min-height: 32px;
		flex-wrap: wrap;
		gap: 4px;
	}
}

.list-common-table {
	background-color: var(--td-bg-color-container);
	padding: 30px 32px;
	border-radius: var(--td-radius-default);
}

.t-button+.t-button {
	margin-left: var(--td-comp-margin-s);
}

.cmd-list {
	.cmd-row {
		display: flex;
		flex-wrap: wrap;
	}

	.cmd-col {
		width: 25%;
	}

	@media screen and (max-width: 1900px) {
		.cmd-col {
			width: 33.3333%;
		}
	}

	@media screen and (max-width: 990px) {
		.cmd-col {
			width: 50%;
		}
	}

	.card-container {
		cursor: pointer;
		height: 200px;
		position: relative;
		overflow: auto;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		margin: 0 20px 20px 0;

		&:deep(.t-card__title) {
			color: var(--td-brand-color);
			overflow: hidden;
			text-overflow: ellipsis;
			word-break: break-all;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
		}
	}

	.card-content {
		p {
			font-size: 14px;
			line-height: 22px;
			overflow: hidden;
			text-overflow: ellipsis;
			font-weight: 400;
			overflow: hidden;
			text-overflow: ellipsis;
			word-break: break-all;
			display: -webkit-box;
			-webkit-line-clamp: 3;
			-webkit-box-orient: vertical;
		}

		.cmd-desc {
			color: rgba(0, 10, 41, 0.6);
			font-weight: bolder;
			overflow: hidden;
			text-overflow: ellipsis;
			word-break: break-all;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
		}
	}

	.cmd-footer {
		display: flex;
		align-items: center;
		color: var(--td-brand-color);
		margin-bottom: 6px;

		.line {
			width: 1px;
			height: 16px;
			margin: 0 12px;
			background-color: rgb(0 82 217, 0.6);
		}

		.disabled-url {
			cursor: not-allowed;
			color: var(--td-text-color-secondary);
		}
	}
}

.empty {
	width: 100%;
	height: 240px;
	display: flex;
	justify-content: center;
	align-items: center;
	border: 1px solid var(--td-border-level-2-color);
	border-radius: 8px;
	margin-bottom: 16px;
}

.card-icon {
	width: 32px;
	height: 32px;
	background: url('@/assets/hot-icon.svg') no-repeat;
	background-size: 100% auto;
	background-position: top;
}

:deep(.t-size-s .t-card__body) {
	padding: 0px 16px;
}
</style>
