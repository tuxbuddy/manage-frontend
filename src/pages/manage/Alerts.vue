<template>
  <!-- 告警中心：告警实例（确认/关闭/证据） + 告警规则（模板创建/CRUD） + 通知渠道（超管）。 -->
  <div class="page-container alert-page">
    <h3 class="alert-intro">告警中心</h3>
    <el-alert v-if="blocked" title="无法访问此交接链接，请核对项目与记录权限。" type="warning" :closable="false"/>
    <el-tabs v-else v-model="activeTab" @tab-change="onTabChange">
      <!-- ============ 告警实例 ============ -->
      <el-tab-pane name="alerts"  label="告警实例">
        <div class="alert-toolbar">
          <el-select v-model="alertState" clearable placeholder="状态" style="width: 150px" @change="reloadAlerts">
            <el-option value="firing" label="告警触发"/>
            <el-option value="diagnosing" label="诊断中"/>
            <el-option value="resolved" label="恢复记录 / 历史结案"/>
            <el-option value="closed" label="人工关闭"/>
            <el-option value="failed" label="历史处理失败"/>
          </el-select>
          <el-button type="primary" @click="reloadAlerts">
            <template #icon><MIcon name="refresh"/></template>
            刷新
          </el-button>
        </div>
        <div v-if="activeTab === 'alerts'" v-loading="alertLoading">
          <el-alert v-if="alertLoadFailed" type="error" :closable="false" title="告警列表加载失败，请刷新重试。"/>
          <el-empty v-else-if="!alertLoading && alertRows.length === 0" description="暂无告警（可在「告警规则」中创建阈值规则）"/>
          <MTable v-else row-key="id" hover stripe :data="alertRows" :columns="alertColumns">
            <template #summary="{ row }">
              <div class="signal-line">{{ row.rule_name || row.summary || row.kind }}</div>
              <div class="signal-sub" :title="row.summary">节点 #{{ row.agent_id }} · {{ targetText(row.target_label, row.target_value) }}</div>
            </template>
            <template #severity="{ row }">
              <el-tag :type="severityTheme(row.severity)" light>{{ severityLabel(row.severity) }}</el-tag>
            </template>
            <template #value="{ row }">
              <span>{{ formatValue(row.value) }} / {{ formatValue(row.threshold) }}</span>
            </template>
            <template #state="{ row }">
              <el-tag :type="stateTheme(row)" light>{{ stateLabel(row) }}</el-tag>
              <div v-if="isOpenState(row.state) && row.source !== 'external'" class="signal-sub"
                :class="{ 'signal-attention': needsAttention(row.evaluation_status) }">
                {{ evaluationText(row.evaluation_status) }}
              </div>
            </template>
            <template #fired_at="{ row }">{{ formatTime(row.fired_at, 'm') }}</template>
            <template #action="{ row }">
              <el-space :size="8" separator="|">
                <el-link underline="never" type="primary" @click="openAlertDetail(row)">查看详情</el-link>
                <el-link underline="never" v-if="!row.acked_at && isOpenState(row.state)" type="primary" @click="ackAlert(row)">确认</el-link>
                <el-link underline="never" v-if="isOpenState(row.state)" type="danger" @click="resolveAlert(row)">关闭</el-link>
              </el-space>
            </template>
          </MTable>
        </div>
        <el-pagination
          v-if="alertTotal > alertPageSize"
          v-model:current-page="alertPage"
          v-model:page-size="alertPageSize"
          :total="alertTotal"
          style="margin-top: 12px; justify-content: flex-end"
          @change="loadAlerts"/>
      </el-tab-pane>
      <el-tab-pane name="incidents" label="故障队列">
        <incident-queue v-if="activeTab === 'incidents' && projectId" :key="projectId" :project="projectId"
          :revision="deskRevision" @open="openIncident" @view="viewAlert"/>
      </el-tab-pane>
      <el-tab-pane name="duty" label="值班策略">
        <duty-settings v-if="activeTab === 'duty' && projectId" :key="projectId" :project="projectId" @view="viewAlert"/>
      </el-tab-pane>
      <el-tab-pane name="weekly" label="值班周报">
        <duty-week v-if="activeTab === 'weekly' && projectId" :key="projectId" :project="projectId"
          @open="openIncident" @view="viewAlert"/>
      </el-tab-pane>


      <!-- ============ 告警规则 ============ -->
      <el-tab-pane name="rules" label="告警规则">
        <div class="alert-toolbar rule-toolbar">
          <el-select v-model="presetKey" clearable placeholder="从模板创建（CPU/内存/磁盘/负载）" style="width: 300px">
            <el-option v-for="item in presets" :key="item.key" :value="item.key" :label="`${item.name}（${item.kind} > ${item.threshold}）`"/>
          </el-select>
          <el-button plain :disabled="!presetKey" @click="applyPreset">从模板创建</el-button>
          <el-button type="primary" @click="openCreateRule()">
            <template #icon><MIcon name="add"/></template>
            新建规则
          </el-button>
          <el-button plain @click="loadRules">刷新</el-button>
        </div>
        <div v-if="ruleSaved" role="status" aria-label="规则保存结果" class="rule-saved">
          <el-alert :title="ruleSaved" type="success" show-icon @close="ruleSaved = ''"/>
        </div>
        <div v-if="coverage" class="coverage" data-testid="rule-coverage">
          <strong>近 {{ 2 * coverage.interval_sec }} 秒已尝试评估 {{ coverage.recent }} / {{ coverage.enabled }} 条启用规则</strong>
          <span :class="{ 'signal-attention': coverage.pending || coverage.overdue || coverage.failed }">
            未评估 {{ coverage.pending }} · 超期 {{ coverage.overdue }} · 失败 {{ coverage.failed }}
          </span>
          <span>缺测 {{ coverage.no_data }} · 无节点 {{ coverage.no_agents }}</span>
        </div>
        <div v-if="activeTab === 'rules'" v-loading="ruleLoading">
          <el-alert v-if="ruleLoadFailed" title="未能核对最新规则，请刷新列表后再创建。" type="warning" :closable="false"/>
          <el-empty v-else-if="!ruleLoading && rules.length === 0" description="暂无告警规则"/>
          <MTable v-else row-key="id" hover stripe :data="rules" :columns="ruleColumns">
            <template #source="{ row }">{{ sourceLabel(row.source) }}</template>
            <template #condition="{ row }">
              <div>{{ ruleCondition(row) }}</div>
              <div v-if="row.source === 'metric'" class="signal-sub">{{ ruleScope(row) }}</div>
            </template>
            <template #evaluation="{ row }">
              <span :class="{ 'signal-attention': row.enabled && needsAttention(row.last_evaluation) }">
                {{ row.enabled ? evaluationText(row.last_evaluation) : '已停用' }}
              </span>
              <div v-if="row.last_evaluated_at" class="signal-sub">{{ formatTime(row.last_evaluated_at) }}</div>
            </template>
            <template #enabled="{ row }">
              <el-switch :model-value="row.enabled" :loading="togglingRules.has(row.id)" @change="(val: boolean) => toggleRule(row, val)"/>
            </template>
            <template #action="{ row }">
              <el-space :size="8" separator="|">
                <el-link underline="never" type="primary" @click="openEditRule(row)">修改</el-link>
                <el-link underline="never" type="danger" @click="deleteRule(row)">删除</el-link>
              </el-space>
            </template>
          </MTable>
        </div>
        <el-pagination
          v-if="!ruleLoadFailed && ruleTotal > rulePageSize"
          v-model:current-page="rulePage"
          v-model:page-size="rulePageSize"
          :total="ruleTotal"
          style="margin-top: 12px; justify-content: flex-end"
          @change="loadRules"/>
      </el-tab-pane>

      <!-- ============ 通知渠道 ============ -->
      <el-tab-pane name="channels"  label="通知渠道">
        <el-alert v-if="!isSuperAdmin" type="info" title="渠道由超级管理员管理，每个渠道只接收已绑定项目的消息。"/>
        <template v-else>
          <div class="alert-toolbar">
            <el-button type="primary" @click="openCreateChannel">
              <template #icon><MIcon name="add"/></template>
              新建渠道
            </el-button>
            <el-button plain @click="loadChannels">刷新</el-button>
          </div>
          <el-alert v-if="channels.some(row => !row.project_id)" type="warning" :closable="false"
            title="存在未绑定项目的渠道。升级后这些渠道暂停业务推送，请逐一确认归属。"/>
          <div v-if="activeTab === 'channels'" v-loading="channelLoading">
            <el-empty v-if="!channelLoading && channels.length === 0" description="暂无通知渠道（未配置时仅控制台告警列表可见）"/>
            <MTable v-else row-key="id" hover stripe :data="channels" :columns="channelColumns">
              <template #type="{ row }">{{ channelTypeLabel(row.type) }}</template>
              <template #scope="{ row }">
                <template v-if="row.project_id">
                  <strong>{{ projectLabel(row.project_id) }}</strong> · {{ row.status_only ? '状态同步' : row.group_name || '项目值班组' }}
                  <div>{{ row.environment || '所有环境' }} · {{ row.min_severity ? severityLabel(row.min_severity) + '及以上' : '所有级别' }}</div>
                </template>
                <el-tag v-else type="warning">未绑定 · 停发</el-tag>
              </template>
              <template #enabled="{ row }">
                <el-switch :model-value="row.enabled" :loading="togglingChannels.has(row.id)" @change="(val: boolean) => toggleChannel(row, val)"/>
              </template>
              <template #updated_at="{ row }">{{ formatTime(row.updated_at, 'm') }}</template>
              <template #action="{ row }">
                <el-space :size="8" separator="|">
                  <el-link underline="never" type="primary" @click="testChannel(row)">发送测试</el-link>
                  <el-link underline="never" type="primary" @click="openEditChannel(row)">修改</el-link>
                  <el-link underline="never" type="danger" @click="deleteChannel(row)">删除</el-link>
                </el-space>
              </template>
            </MTable>
          </div>
        </template>
      </el-tab-pane>
    </el-tabs>

    <!-- 告警详情 -->
    <el-drawer v-model="detailVisible" title="告警详情" size="min(880px, 100vw)" @close="dismiss">
      <div v-loading="detailLoading">
        <incident-panel v-if="detailVisible && !detailLoading && (standalone || detail?.project_id === projectId)"
          :key="[projectId, standalone, detail?.id, detail?.incident_id].join('-')" :project="projectId"
          :incident-id="standalone || detail?.incident_id || 0" :alert="detail || undefined" :open="openWorkspace"
          @changed="refreshDuty" @view="viewAlert" @follow="openIncident" @access-denied="loseDetailAccess"/>
        <template v-if="detail && detail.project_id === projectId">
          <alert-investigation v-if="detailVisible && !detailLoading" :key="'plot-' + detail.id"
            :alert="detail" :revision="deskRevision"/>
          <el-alert v-if="detailRefreshFailed" type="warning" :closable="false"
            title="告警详情刷新失败，当前显示上一次读取的状态。"/>
          <div class="detail-grid">
            <div class="detail-item"><span>规则</span><b>{{ detail.rule_name || '-' }}</b></div>
            <div class="detail-item"><span>状态</span><el-tag :type="stateTheme(detail)" light>{{ stateLabel(detail) }}</el-tag></div>
            <div class="detail-item"><span>级别</span><el-tag :type="severityTheme(detail.severity)" light>{{ severityLabel(detail.severity) }}</el-tag></div>
            <div class="detail-item"><span>指标/事件</span><b>{{ detail.kind }}</b></div>
            <div class="detail-item"><span>最近命中值 / 阈值</span><b>{{ formatValue(detail.value) }} / {{ formatValue(detail.threshold) }}</b></div>
            <div class="detail-item"><span>节点 ID</span><b>{{ detail.agent_id }}</b></div>
            <div class="detail-item"><span>触发时间</span><b>{{ formatTime(detail.fired_at) }}</b></div>
            <div class="detail-item"><span>告警范围</span><b>{{ targetText(detail.target_label, detail.target_value) }}</b></div>
            <template v-if="detail.source !== 'external'">
              <div class="detail-item"><span>信号评估</span><b :class="{ 'signal-attention': needsAttention(detail.evaluation_status) }">{{ evaluationText(detail.evaluation_status) }}</b></div>
              <div class="detail-item"><span>最近有效样本</span><b data-testid="last-signal-sample">{{ detail.last_sample_unix ? formatTime(detail.last_sample_unix) : '暂无记录' }}</b></div>
            </template>
            <div v-if="detail.diagnosis_task_id" class="detail-item"><span>诊断任务</span><b>#{{ detail.diagnosis_task_id }} · {{ diagnosisText(detail.diagnosis_status) }}</b></div>
            <div v-if="detail.resolved_at" class="detail-item">
              <span>{{ detail.resolution_reason ? '恢复时间' : '历史结案时间' }}</span><b>{{ formatTime(detail.resolved_at) }}</b>
            </div>
            <template v-if="detail.closed_at">
              <div class="detail-item"><span>人工关闭时间</span><b>{{ formatTime(detail.closed_at) }}</b></div>
              <div class="detail-item"><span>关闭人</span><b>{{ detail.closed_by_name || '-' }}</b></div>
              <div class="detail-item"><span>关闭原因</span><b>{{ detail.close_reason || '未填写' }}</b></div>
            </template>
            <div class="detail-item"><span>确认人</span><b>{{ detail.acked_by_name || '-' }}</b></div>
            <div class="detail-item"><span>通知时间</span><b>{{ detail.notified_at ? formatTime(detail.notified_at) : '-' }}</b></div>
          </div>
          <el-alert v-if="detail.state === 'closed'" type="info" :closable="false" title="人工关闭仅结束处置，未确认信号恢复。"/>
          <el-alert v-else-if="isOpenState(detail.state) && detail.diagnosis_status === 'succeeded'" type="info" :closable="false"
            title="诊断执行成功，告警仍未恢复。请核对信号和验证结果。"/>
          <p v-if="detail.summary" class="alert-summary">{{ detail.summary }}</p>
          <el-alert v-if="detail.notify_error" type="warning" :title="`通知失败：${detail.notify_error}`"/>
          <asset-context-panel v-if="detailVisible && detail.agent_id && detail.project_id === projectId"
            :key="detail.id" :agent="detail.agent_id" :project="detail.project_id"
            :resource="detail.resource_id" :alert-id="detail.id" />
          <details v-if="detail.evidence" class="evidence-fold">
            <summary>查看触发时的证据快照</summary>
            <pre class="alert-pre">{{ prettyJSON(detail.evidence) }}</pre>
          </details>
          <!-- 关联诊断下钻（#29 只读一期）：仅凭 diagnosis_task_id 精确展开，
               key 随告警切换重建，退出抽屉即卸载丢弃迟到响应。 -->
          <telemetry-status v-if="detailVisible && !detailLoading" :project="projectId"/>
          <alert-diagnosis v-if="detailVisible" :key="detail.id" :alert="detail"/>
          <el-button v-if="detail.diagnosis_task_id && detail.diagnosis_status === 'succeeded'" plain type="primary"
            @click="router.push({ path: '/manage/patches', query: { project_id: projectId, alert_id: detail.id } })">
            查看关联主机的修复建议
          </el-button>
          <!-- 处理效果验证（#29 点 2/3）：显式创建验证任务并查看前后对比，
               key 随告警切换重建，退出抽屉即卸载并停止轮询。 -->
          <alert-verification v-if="detailVisible && !detailLoading" :key="'verify-' + detail.id" :alert="detail"
            @access-denied="loseDetailAccess"/>
          <div v-if="isOpenState(detail.state)" class="alert-detail-actions">
            <el-space :size="10">
              <el-button v-if="!detail.acked_at" plain @click="ackAlert(detail)">确认告警</el-button>
              <el-button type="danger" @click="resolveAlert(detail)">关闭告警</el-button>
            </el-space>
          </div>
        </template>
      </div>
    </el-drawer>

    <!-- 新建 / 编辑规则 -->
    <el-dialog v-model="closeVisible" title="人工关闭告警" width="min(460px, 96vw)" :close-on-click-modal="false">
      <p>关闭「{{ closing?.rule_name || closing?.kind }}」#{{ closing?.id }} 会结束本次处置并取消在途诊断。仅凭关闭操作无法确认故障恢复。</p>
      <el-input v-model="closeReason" type="textarea" aria-label="关闭原因" placeholder="关闭原因（选填）" :maxlength="256" show-word-limit/>
      <template #footer>
        <el-button :disabled="closeSaving" @click="closeVisible = false">取消</el-button>
        <el-button type="danger" :loading="closeSaving" @click="submitClose">确认关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="ruleDialogVisible" :title="ruleForm.id ? '编辑告警规则' : '新建告警规则'" width="min(640px, 94vw)"
      top="3vh" destroy-on-close :close-on-click-modal="false" :show-close="!ruleSaving" :close-on-press-escape="!ruleSaving">
      <el-form id="alert-rule-form" class="rule-fields" :model="ruleForm" label-position="top" :disabled="ruleSaving"
        @submit.prevent="submitRule">
        <el-form-item label="规则名称" name="name" required-mark>
          <el-input v-model="ruleForm.name" :maxlength="128" placeholder="例如：CPU 使用率过高"/>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="触发源" name="source">
            <el-select v-model="ruleForm.source">
              <el-option value="metric" label="指标（metric）"/>
              <el-option value="event" label="内核事件（event）"/>
              <el-option value="histogram" label="直方图分位数（histogram）"/>
            </el-select>
          </el-form-item>
          <el-form-item label="指标名 / 事件 kind" name="kind" required-mark>
            <el-input v-model="ruleForm.kind" placeholder="如 cpu_usage / mem_usage / disk_usage / load1"/>
          </el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="阈值" name="threshold" required-mark>
            <el-input-number v-model="ruleForm.threshold" :min="0"  style="width: 160px"/>
          </el-form-item>
          <el-form-item label="持续窗口（秒）" name="duration_sec">
            <el-input-number v-model="ruleForm.duration_sec" :min="60" :max="3600" :step="60"  style="width: 160px"/>
          </el-form-item>
          <el-form-item label="冷却（秒）" name="cooldown_sec">
            <el-input-number v-model="ruleForm.cooldown_sec" :min="0" :step="300"  style="width: 160px"/>
          </el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item v-if="ruleForm.source === 'metric'" label="告警范围">
            <el-select v-if="!containerMetric(ruleForm.kind.trim())" v-model="ruleForm.group_by" placeholder="节点范围">
              <el-option label="节点范围" value=""/>
              <el-option v-for="item in targetLabels" :key="item.value" :label="item.label" :value="item.value"/>
            </el-select>
            <span v-else>按容器 ID 分别评估、通知和复测</span>
          </el-form-item>
          <el-form-item v-if="ruleForm.source === 'metric'" label="比较符" name="comparator">
            <el-select v-model="ruleForm.comparator">
              <el-option value="above" label="above（窗口最大值 ≥ 阈值）"/>
              <el-option value="below" label="below（窗口最小值 ≤ 阈值）"/>
              <el-option value="growth" label="growth（窗口净增长 ≥ 阈值）"/>
            </el-select>
          </el-form-item>
          <el-form-item v-if="ruleForm.source === 'histogram'" label="分位数" name="quantile">
            <el-select v-model="ruleForm.quantile">
              <el-option value="p99" label="p99"/>
              <el-option value="p95" label="p95"/>
              <el-option value="p50" label="p50"/>
            </el-select>
          </el-form-item>
          <el-form-item v-if="ruleForm.source !== 'histogram'" label="级别" name="severity">
            <el-select v-model="ruleForm.severity">
              <el-option value="info" label="info"/>
              <el-option value="warning" label="warning"/>
              <el-option value="critical" label="critical"/>
            </el-select>
          </el-form-item>
          <el-form-item label="自动诊断联动" name="auto_diagnose">
            <el-switch v-model="ruleForm.auto_diagnose"/>
          </el-form-item>
        </div>
        <!-- 联动诊断 / 证据回溯（issue #20：表单补齐三项高级字段）。
             服务端 UpdateRule 是全量字段语义，这里显式清空 = 提交空值清掉。 -->
        <div class="form-grid">
          <el-form-item label="联动诊断模板" name="template">
            <el-select
              v-model="ruleForm.template"
              clearable
              filterable
              :options="templateOptions"
              placeholder="不联动（清空提交显式清除）"/>
          </el-form-item>
          <el-form-item
            v-if="ruleForm.template || ruleForm.auto_diagnose"
            label="诊断采样时长（秒）"
            name="diagnosis_duration_sec">
            <el-input-number
              v-model="ruleForm.diagnosis_duration_sec"
              :min="0"
              :step="30"
              
              style="width: 160px"/>
            <span class="field-hint">0 = 服务端回落缺省 60 秒</span>
          </el-form-item>
        </div>
        <div v-if="templateMappingHint" class="field-hint-block">
          缺省映射：{{ templateMappingHint }}
        </div>
        <el-form-item
          v-if="ruleForm.source === 'metric'"
          label="证据回溯事件 kind"
          name="evidence_kind">
          <el-select
            v-model="ruleForm.evidence_kind"
            clearable
            filterable
            :options="evidenceKindOptions"
            placeholder="不携带证据回溯（仅 metric 规则支持）"/>
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="ruleForm.enabled"/>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-alert v-if="ruleProblem === 'refused'" type="warning" :closable="false" show-icon
          title="数据库繁忙，规则未创建。已保留填写内容，请等 1 秒再保存。"/>
        <el-alert v-else-if="ruleProblem === 'unknown'" type="warning" :closable="false" show-icon
          title="未能确认创建结果。请先核对规则列表，避免重复创建。"/>
        <div class="dialog-actions">
          <el-space :size="10">
            <el-button plain :disabled="ruleSaving" @click="ruleDialogVisible = false">取消</el-button>
            <el-button v-if="ruleProblem === 'unknown'" type="primary" @click="checkLatestRules">核对规则列表</el-button>
            <el-button v-else type="primary" form="alert-rule-form" native-type="submit" :loading="ruleSaving"
              :disabled="ruleRetryWait">保存</el-button>
          </el-space>
        </div>
      </template>
    </el-dialog>

    <!-- 新建 / 编辑通知渠道 -->
    <el-dialog v-model="channelDialogVisible" :title="channelForm.id ? '编辑通知渠道' : '新建通知渠道'"  width="620px" :close-on-click-modal="false">
      <el-form :model="channelForm" label-position="top" @submit.prevent="submitChannel">
        <div class="form-grid">
          <el-form-item label="渠道名称" name="name" required-mark>
            <el-input v-model="channelForm.name" :maxlength="128" placeholder="例如：运维告警群"/>
          </el-form-item>
          <el-form-item label="渠道类型" name="type">
            <el-select v-model="channelForm.type">
              <el-option value="webhook" label="Webhook（通用 JSON）"/>
              <el-option value="email" label="邮件（SMTP）"/>
              <el-option value="dingtalk" label="钉钉群机器人"/>
              <el-option value="wecom" label="企业微信群机器人"/>
              <el-option value="feishu" label="飞书群机器人"/>
            </el-select>
          </el-form-item>
        </div>

        <div class="form-grid">
          <el-form-item label="绑定项目" required>
            <el-select v-model="channelForm.project_id" aria-label="绑定项目" :disabled="channelForm.bound" filterable placeholder="选择唯一项目">
              <el-option v-for="p in projects" :key="p.id" :value="p.id" :label="p.name + ' · #' + p.id"/>
            </el-select>
          </el-form-item>
          <el-form-item v-if="channelForm.type === 'webhook'" label="发送内容">
            <el-switch v-model="channelForm.status_only" active-text="仅同步状态和回链"/>
          </el-form-item>
          <el-form-item v-if="!channelForm.status_only || channelForm.type !== 'webhook'" label="责任组">
            <el-input v-model="channelForm.group_name" maxlength="128" placeholder="留空跟随项目值班组"/>
          </el-form-item>
          <el-form-item label="环境">
            <el-input v-model="channelForm.environment" maxlength="128" placeholder="留空为所有环境"/>
          </el-form-item>
          <el-form-item label="最低级别">
            <el-select v-model="channelForm.min_severity" clearable placeholder="所有级别">
              <el-option v-for="level in ['info', 'warning', 'critical']" :key="level" :value="level" :label="severityLabel(level)"/>
            </el-select>
          </el-form-item>
        </div>
        <template v-if="channelForm.type === 'webhook'">
          <el-form-item label="Webhook URL" required-mark>
            <el-input v-model="channelForm.url" placeholder="http(s)://..."/>
          </el-form-item>
        </template>

        <template v-else-if="channelForm.type === 'email'">
          <div class="form-grid">
            <el-form-item label="SMTP 主机" required-mark>
              <el-input v-model="channelForm.smtp_host" placeholder="smtp.example.com"/>
            </el-form-item>
            <el-form-item label="端口">
              <el-input-number
                v-model="channelForm.smtp_port"
                :min="1"
                :max="65535"
                
                style="width: 130px"
                @change="smtpPortTouched = true"/>
            </el-form-item>
          </div>
          <div class="form-grid">
            <el-form-item label="用户名">
              <el-input v-model="channelForm.username"/>
            </el-form-item>
            <el-form-item label="密码 / 授权码">
              <el-input v-model="channelForm.password" type="password" placeholder="留空或保持 ****** 表示不修改"/>
            </el-form-item>
          </div>
          <el-form-item label="发件地址" required-mark>
            <el-input v-model="channelForm.from" placeholder="alert@example.com"/>
          </el-form-item>
          <el-form-item label="收件人（逗号分隔）" required-mark>
            <el-input v-model="channelForm.toText" placeholder="ops@example.com, dev@example.com"/>
          </el-form-item>
          <!-- 安全模式三态（manage-service#97）：明文 / STARTTLS（缺省）/ 隐式 TLS；
               SMTP 端口缺省值随模式联动（587/465），用户手改过则不覆盖。 -->
          <el-form-item label="安全模式">
            <el-select v-model="channelForm.security_mode" @change="onSecurityModeChange">
              <el-option value="none" label="none（明文，不加密）"/>
              <el-option value="starttls" label="STARTTLS（通常 587）"/>
              <el-option value="tls" label="隐式 TLS（465）"/>
            </el-select>
          </el-form-item>
        </template>

        <template v-else>
          <el-form-item label="群机器人 Webhook URL" required-mark>
            <el-input v-model="channelForm.webhook_url" placeholder="https://..."/>
          </el-form-item>
          <el-form-item v-if="channelForm.type === 'dingtalk'" label="加签 Secret（可选）">
            <el-input v-model="channelForm.secret" placeholder="SEC...；留空或保持 ****** 表示不修改"/>
          </el-form-item>
        </template>

        <el-form-item label="启用">
          <el-switch v-model="channelForm.enabled"/>
        </el-form-item>
        <div class="dialog-actions">
          <el-space :size="10">
            <el-button plain @click="channelDialogVisible = false">取消</el-button>
            <el-button type="primary" native-type="submit" :loading="channelSaving">保存</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import { dutyApi } from '@/manage/api/incident';
import IncidentQueue from './components/IncidentQueue.vue';
import IncidentPanel from './components/IncidentPanel.vue';
import AlertInvestigation from './components/AlertInvestigation.vue';
import DutySettings from './components/DutySettings.vue';
import DutyWeek from './components/DutyWeek.vue';
import TelemetryStatus from './components/TelemetryStatus.vue';
import { caseQuery, positiveId, readAccessDenied } from './utils/incident';
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import AssetContextPanel from '@/pages/manage/components/AssetContext.vue';
import AlertDiagnosis from '@/pages/manage/components/AlertDiagnosis.vue';
import AlertVerification from '@/pages/manage/components/AlertVerification.vue';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import { notifyError } from '@/manage/notify';
import { formatTime } from '@/manage/format';
import { useProjectScope } from '@/manage/projectScope';
import {
  alertApi,
  diagnosisApi,
  manageSession,
  type AlertRule,
  type RuleCoverage,
  type AlertInstance,
  type AlertChannel,
  type AlertRulePreset,
  type AlertRuleInput,
  type AlertChannelInput,
  type AlertChannelType,
  type AlertSource,
  type DiagnosisTemplate,
} from '@/manage/api';
import {
  containerMetric, diagnosisText, evaluationText, severityLabel, severityTheme, stateLabel, stateTheme, targetLabels, targetText,
} from '@/pages/manage/utils/alert-signal';
import ruleToInput, { ruleCreationProblem } from '@/pages/manage/utils/alert-rule-input';
import { BPF_EVENT_KINDS } from '@/pages/manage/utils/kernel-events';

defineOptions({ name: 'ManageAlerts' });

const { projects, projectId, bindScope, ensureProjects } = useProjectScope();
const route = useRoute();
const router = useRouter();
const channelDialogVisible = ref(false);
const blocked = ref(false);
const deskRevision = ref(0);
const openWorkspace = ref(false);
const standalone = ref(0);
let ready = false;
let navigation = 0;
function projectLabel(id: number) {
  return projects.value.find(p => p.id === id)?.name || `项目 #${id}`;
}
const isSuperAdmin = manageSession.user()?.is_super_admin === true;
const activeTab = ref('alerts');

// ==================== 告警实例 ====================
const alertLoading = ref(false);
const alertLoadFailed = ref(false);
let alertRevision = 0;
let ruleRevision = 0;
const alertRows = ref<AlertInstance[]>([]);
const alertTotal = ref(0);
const alertPage = ref(1);
const alertPageSize = ref(20);
const alertState = ref(useRoute().query.state === 'firing' ? 'firing' : '');
const alertColumns = [
  { colKey: 'severity', title: '级别', width: 90 },
  { colKey: 'summary', title: '告警 / 范围', minWidth: 200 },
  { colKey: 'kind', title: '指标 / 事件', width: 200 },
  { colKey: 'value', title: '命中值 / 阈值', width: 128 },
  { colKey: 'state', title: '状态 / 信号', width: 160 },
  { colKey: 'fired_at', title: '触发时间', width: 156 },
  { colKey: 'action', title: '操作', width: 180 },
];

async function loadAlerts() {
  const id = projectId.value;
  alertRevision += 1;
  const revision = alertRevision;
  if (!id) return;
  const current = () => revision === alertRevision && projectId.value === id;
  alertLoading.value = true;
  alertLoadFailed.value = false;
  try {
    const data = await alertApi.listAlerts(id, {
      page: alertPage.value,
      page_size: alertPageSize.value,
      state: alertState.value || undefined,
    });
    if (!current()) return;
    alertRows.value = data.list || [];
    alertTotal.value = data.total || 0;
  } catch (error) {
    if (!current()) return;
    alertLoadFailed.value = true;
    alertRows.value = [];
    alertTotal.value = 0;
    notifyError(error, '加载告警实例失败');
  } finally {
    if (current()) alertLoading.value = false;
  }
}

function reloadAlerts() {
  alertPage.value = 1;
  loadAlerts();
}

function isOpenState(state: string): boolean {
  return state === 'firing' || state === 'diagnosing';
}

// 详情
const detailVisible = ref(false);
const closing = ref<AlertInstance | null>(null);
const closeVisible = ref(false);
const coverage = ref<RuleCoverage>();
const detailLoading = ref(false);
const detail = ref<AlertInstance | null>(null);
const detailRefreshFailed = ref(false);

function loseDetailAccess() {
  if (!detailVisible.value) return;
  navigation += 1;
  alertRevision += 1;
  detailVisible.value = false;
  detailLoading.value = false;
  detail.value = null;
  standalone.value = 0;
  closeVisible.value = false;
  closing.value = null;
  alertRows.value = [];
  alertTotal.value = 0;
  alertLoading.value = false;
  coverage.value = undefined;
  blocked.value = true;
}

// While operators wait for a diagnosis or verification, refresh the signal
// independently. Keep the form and its own task polling mounted.
watch(() => (detailVisible.value && !detailLoading.value && detail.value && isOpenState(detail.value.state)
  ? detail.value.id : 0), (id, _, onCleanup) => {
  detailRefreshFailed.value = false;
  if (!id) return;
  const project = projectId.value;
  let active = true;
  let timer: ReturnType<typeof setTimeout>;
  const delay = () => Math.min(60000, Math.max(10000, (coverage.value?.interval_sec || 30) * 1000));
  const refresh = async () => {
    try {
      const { alert } = await alertApi.getAlert(id);
      if (!active || project !== projectId.value || detail.value?.id !== id) return;
      if (alert?.id === id && alert.project_id === project) {
        detail.value = alert;
        detailRefreshFailed.value = false;
        if (alertState.value && alertState.value !== alert.state) loadAlerts();
        else alertRows.value = alertRows.value.map(item => (item.id === id ? alert : item));
      } else detailRefreshFailed.value = true;
    } catch (err) {
      if (active && project === projectId.value && detail.value?.id === id) {
        if (readAccessDenied(err)) loseDetailAccess();
        else detailRefreshFailed.value = true;
      }
    } finally {
      if (active) timer = setTimeout(refresh, delay());
    }
  };
  timer = setTimeout(refresh, delay());
  onCleanup(() => {
    active = false;
    clearTimeout(timer);
  });
});

watch(projectId, () => {
  navigation += 1;
  standalone.value = 0;
  channelDialogVisible.value = false;
  alertRows.value = [];
  alertTotal.value = 0;
  closeVisible.value = false;
  closing.value = null;
  coverage.value = undefined;
  detailVisible.value = false;
  detail.value = null;
  alertRevision += 1;
  ruleRevision += 1;
});

function dismiss() {
  navigation += 1;
  if (!ready || blocked.value || route.name !== 'ManageAlerts') return;
  if (positiveId(route.query.project_id) !== projectId.value) return;
  if (route.query.alert_id || route.query.incident_id) {
    router.replace({ path: route.path, query: { ...route.query, alert_id: undefined, incident_id: undefined } });
  }
}

async function navigate(alertId: number, incidentId: number, workspace: boolean) {
  const id = projectId.value;
  if (!id || !ready || (!alertId && !incidentId)) return;
  navigation += 1;
  const token = navigation;
  const live = () => token === navigation && id === projectId.value && ready;
  openWorkspace.value = workspace;
  standalone.value = 0;
  detail.value = null;
  detailLoading.value = true;
  detailVisible.value = true;
  try {
    if (!alertId) {
      const view = await dutyApi.detail(id, incidentId);
      if (!live()) return;
      if (view.incident.project_id !== id || view.incident.id !== incidentId) throw new Error('项目不匹配');
      alertId = view.alerts[0]?.id || 0;
      if (!alertId) {
        standalone.value = incidentId;
        await router.replace({ path: route.path, query: { ...route.query, project_id: id, alert_id: undefined, incident_id: incidentId } });
        return;
      }
    }
    const { alert } = await alertApi.getAlert(alertId);
    if (!live()) return;
    if (!alert || alert.id !== alertId || alert.project_id !== id) throw new Error('无法在当前项目找到告警');
    detail.value = alert;
    if (incidentId && incidentId !== alert.incident_id) MessagePlugin.info('告警归属已变化，已打开当前故障记录');
    await router.replace({ path: route.path, query: { ...route.query, ...caseQuery(alert) } });
  } catch (error) {
    if (live()) {
      detailVisible.value = false;
      notifyError(error, '读取交接记录失败，请核对项目与权限');
    }
  } finally {
    if (live()) detailLoading.value = false;
  }
}
function openAlertDetail(row: AlertInstance) {
  if (row.project_id === projectId.value) return navigate(row.id, row.incident_id || 0, false);
}
function openIncident(id: number) { return navigate(0, id, true); }
function viewAlert(id: number) { return navigate(id, 0, true); }
function refreshDuty(alert?: number) {
  deskRevision.value += 1;
  if (alert) viewAlert(alert);
  loadAlerts();
}
function invalidShare() {
  if (route.query.alert_id === undefined && route.query.incident_id === undefined) return false;
  return !projectId.value || positiveId(route.query.project_id) !== projectId.value
    || (route.query.alert_id !== undefined && !positiveId(route.query.alert_id))
    || (route.query.incident_id !== undefined && !positiveId(route.query.incident_id));
}
function followLink() {
  if (!ready || route.name !== 'ManageAlerts') return;
  blocked.value = invalidShare();
  const id = positiveId(route.query.alert_id);
  const incident = positiveId(route.query.incident_id);
  if (blocked.value || (!id && !incident)) {
    navigation += 1;
    detailVisible.value = false;
    detail.value = null;
    return;
  }
  if (detailVisible.value && (id ? detail.value?.id === id && (detail.value.incident_id || 0) === incident
    : standalone.value === incident)) return;
  navigate(id, incident, false);
}
watch(() => [route.query.project_id, route.query.alert_id, route.query.incident_id], followLink);
onUnmounted(() => { ready = false; navigation += 1; });

async function ackAlert(row: AlertInstance) {
  try {
    await alertApi.ackAlert(row.id);
    MessagePlugin.success('已确认告警');
    loadAlerts();
    if (detailVisible.value && detail.value?.id === row.id) openAlertDetail(row);
  } catch (error: any) {
    notifyError(error, '确认告警失败');
  }
}

const closeReason = ref('');
const closeSaving = ref(false);

function resolveAlert(row: AlertInstance) {
  closing.value = row;
  closeReason.value = '';
  closeVisible.value = true;
}

async function submitClose() {
  const row = closing.value;
  if (!row || closeSaving.value || row.project_id !== projectId.value) return;
  closeSaving.value = true;
  try {
    const data = await alertApi.resolveAlert(row.id, closeReason.value.trim());
    if (row.project_id !== projectId.value) return;
    closeVisible.value = false;
    if (data.alert?.state === 'closed') MessagePlugin.success('已记录人工关闭');
    else MessagePlugin.info('告警状态已更新，请查看详情');
    loadAlerts();
    if (detailVisible.value && detail.value?.id === row.id) openAlertDetail(row);
  } catch (error) {
    notifyError(error, '关闭告警失败');
  } finally {
    closeSaving.value = false;
  }
}

// ==================== 告警规则 ====================
const ruleLoading = ref(false);
const ruleLoadFailed = ref(false);
const ruleSaved = ref('');
const rules = ref<AlertRule[]>([]);
const ruleTotal = ref(0);
const rulePage = ref(1);
const rulePageSize = ref(20);
const ruleColumns = [
  { colKey: 'name', title: '规则名称', ellipsis: true },
  { colKey: 'source', title: '触发源', width: 110 },
  { colKey: 'condition', title: '触发条件 / 范围', minWidth: 200 },
  { colKey: 'duration_sec', title: '窗口（秒）', width: 100 },
  { colKey: 'evaluation', title: '最近评估', width: 176 },
  { colKey: 'enabled', title: '启用', width: 80 },
  { colKey: 'action', title: '操作', width: 130 },
];

const presets = ref<AlertRulePreset[]>([]);
const presetKey = ref('');

async function loadPresets() {
  try {
    const data = await alertApi.presets();
    presets.value = data.list || [];
  } catch {
    presets.value = [];
  }
}

// ==================== 联动诊断模板 / 证据 kind（issue #20 表单补齐） ====================

// 诊断模板白名单（GET /api/v1/diagnosis-templates）：template 下拉的合法全集。
const diagnosisTemplates = ref<DiagnosisTemplate[]>([]);
// 缺省映射快照（GET /api/v1/alert-template-mappings）：kind_prefix → template，
// 作为下拉选项的描述与提示文案（服务端 linkage.go 的展示面）。
const templateMappings = ref<Array<{ kind_prefix: string; template: string }>>([]);

async function loadDiagnosisTemplates() {
  try {
    const data = await diagnosisApi.templates();
    diagnosisTemplates.value = data.list || [];
  } catch {
    diagnosisTemplates.value = [];
  }
}

async function loadTemplateMappings() {
  try {
    const data = await alertApi.templateMappings();
    templateMappings.value = (data.list || []).map((item) => ({
      kind_prefix: String(item.kind_prefix || ''),
      template: String(item.template || ''),
    }));
  } catch {
    templateMappings.value = [];
  }
}

/** 模板下拉：白名单全集 + 缺省映射前缀做说明；高危模板显式标注。 */
const templateOptions = computed(() =>
  diagnosisTemplates.value.map((tpl) => {
    const prefixes = templateMappings.value
      .filter((mapping) => mapping.template === tpl.Name)
      .map((mapping) => mapping.kind_prefix);
    const suffix = prefixes.length ? `；缺省联动 ${prefixes.join(' / ')}` : '';
    const risk = tpl.RiskLevel === 'high' ? '；高危（不可自动联动）' : '';
    return { value: tpl.Name, label: `${tpl.Name}（${tpl.Description}${risk}）${suffix}` };
  }),
);

/** 缺省映射提示文案（表单里展示，让「不选模板会回落到什么」可见）。 */
const templateMappingHint = computed(() =>
  templateMappings.value.map((mapping) => `${mapping.kind_prefix} → ${mapping.template}`).join('；'),
);

// 证据回溯 kind 下拉：完整 bpf-event 命名表（服务端 bpfevent.KindOf 校验全集）。
const evidenceKindOptions = BPF_EVENT_KINDS.map((item) => ({
  value: item.kind,
  label: `${item.kind}（${item.label}）`,
}));

async function loadRules() {
  const id = projectId.value;
  ruleRevision += 1;
  const revision = ruleRevision;
  if (!id) return;
  const current = () => revision === ruleRevision && projectId.value === id;
  ruleSaved.value = '';
  ruleLoading.value = true;
  try {
    const data = await alertApi.listRules(id, {
      page: rulePage.value,
      page_size: rulePageSize.value,
    });
    if (!current()) return;
    ruleLoadFailed.value = false;
    rules.value = data.list || [];
    coverage.value = data.coverage;
    ruleTotal.value = data.total || 0;
  } catch (error: any) {
    if (current()) {
      ruleLoadFailed.value = true;
      coverage.value = undefined;
      notifyError(error, '加载告警规则失败');
    }
  } finally {
    if (current()) ruleLoading.value = false;
  }
}

const ruleDialogVisible = ref(false);
const ruleSaving = ref(false);
const ruleProblem = ref<ReturnType<typeof ruleCreationProblem>>(null);
const ruleRetryWait = ref(false);
let ruleDraftRevision = 0;
let ruleRetryTimer: ReturnType<typeof setTimeout> | undefined;

function invalidateRuleEditor() {
  ruleDraftRevision += 1;
  clearTimeout(ruleRetryTimer);
  ruleRetryWait.value = false;
  ruleProblem.value = null;
  ruleSaving.value = false;
}

function checkLatestRules() {
  ruleDialogVisible.value = false;
  rulePage.value = 1;
  loadRules();
}

watch(ruleDialogVisible, (visible) => {
  if (!visible) invalidateRuleEditor();
}, { flush: 'sync' });

const ruleForm = reactive({
  id: 0,
  name: '',
  source: 'metric' as AlertSource,
  kind: '',
  group_by: '',
  severity: 'warning',
  quantile: 'p99',
  comparator: 'above',
  threshold: 90,
  duration_sec: 300,
  cooldown_sec: 1800,
  auto_diagnose: false,
  // 联动诊断模板（诊断白名单 key；空 = 不联动）。
  template: '',
  // 证据回溯 bpf-event kind（仅 metric 规则；空 = 不携带）。
  evidence_kind: '',
  // 联动诊断采样时长（秒；0 = 服务端回落缺省 60）。
  diagnosis_duration_sec: 60,
  enabled: true,
});

function resetRuleForm() {
  invalidateRuleEditor();
  ruleSaved.value = '';
  ruleForm.id = 0;
  ruleForm.name = '';
  ruleForm.source = 'metric';
  ruleForm.kind = '';
  ruleForm.group_by = '';
  ruleForm.severity = 'warning';
  ruleForm.quantile = 'p99';
  ruleForm.comparator = 'above';
  ruleForm.threshold = 90;
  ruleForm.duration_sec = 300;
  ruleForm.cooldown_sec = 1800;
  ruleForm.auto_diagnose = false;
  ruleForm.template = '';
  ruleForm.evidence_kind = '';
  ruleForm.diagnosis_duration_sec = 60;
  ruleForm.enabled = true;
}

watch(projectId, () => {
  ruleDialogVisible.value = false;
  resetRuleForm();
  rules.value = [];
  ruleTotal.value = 0;
  rulePage.value = 1;
  ruleLoading.value = false;
  ruleLoadFailed.value = false;
  if (ready && projectId.value && route.name === 'ManageAlerts' && !invalidShare()) loadRules();
});
onUnmounted(invalidateRuleEditor);

function openCreateRule(preset?: AlertRulePreset) {
  resetRuleForm();
  if (preset) {
    ruleForm.name = preset.name;
    ruleForm.source = preset.source;
    ruleForm.kind = preset.kind;
    ruleForm.comparator = preset.comparator || 'above';
    ruleForm.threshold = preset.threshold;
    ruleForm.duration_sec = preset.duration_sec || 300;
    if (preset.severity) ruleForm.severity = preset.severity;
  }
  ruleDialogVisible.value = true;
}

function openEditRule(row: AlertRule) {
  if (row.project_id !== projectId.value) return;
  resetRuleForm();
  ruleForm.id = row.id;
  ruleForm.name = row.name;
  ruleForm.source = row.source;
  ruleForm.kind = row.kind;
  ruleForm.group_by = row.group_by || '';
  ruleForm.severity = row.severity || 'warning';
  ruleForm.quantile = row.quantile || 'p99';
  ruleForm.comparator = row.comparator || 'above';
  ruleForm.threshold = row.threshold;
  ruleForm.duration_sec = row.duration_sec || 300;
  ruleForm.cooldown_sec = row.cooldown_sec || 0;
  ruleForm.auto_diagnose = !!row.auto_diagnose;
  // 联动/证据字段：表单现在有对应输入项，编辑即以表单为准（issue #20）。
  ruleForm.template = row.template || '';
  ruleForm.evidence_kind = row.evidence_kind || '';
  ruleForm.diagnosis_duration_sec = row.diagnosis_duration_sec || 60;
  ruleForm.enabled = row.enabled;
  ruleDialogVisible.value = true;
}

function applyPreset() {
  const preset = presets.value.find((item) => item.key === presetKey.value);
  if (!preset) return;
  openCreateRule(preset);
}

async function submitRule() {
  const project = projectId.value;
  if (!project || !ruleDialogVisible.value || ruleSaving.value || ruleRetryWait.value || ruleProblem.value === 'unknown') return;
  const revision = ruleDraftRevision;
  const current = () => ruleDraftRevision === revision && project === projectId.value && ruleDialogVisible.value;
  if (!ruleForm.name.trim() || !ruleForm.kind.trim()) {
    MessagePlugin.warning('请填写规则名称与指标名/事件 kind');
    return;
  }
  if (ruleForm.source !== 'event' && Number(ruleForm.threshold) <= 0) {
    MessagePlugin.warning('阈值必须为正数');
    return;
  }
  const template = ruleForm.template.trim().toLowerCase();
  if (template) {
    // 高危模板不允许自动联动（服务端同口径校验，前端提前拦一次）。
    const tpl = diagnosisTemplates.value.find((item) => item.Name === template);
    if (ruleForm.auto_diagnose && tpl?.RiskLevel === 'high') {
      MessagePlugin.warning('高危诊断模板不能自动联动，请关闭自动诊断或改选其它模板');
      return;
    }
  }
  const input: AlertRuleInput = {
    name: ruleForm.name.trim(),
    source: ruleForm.source,
    kind: ruleForm.kind.trim(),
    threshold: ruleForm.source === 'event' ? 1 : Number(ruleForm.threshold),
    duration_sec: Number(ruleForm.duration_sec) || 300,
    cooldown_sec: Number(ruleForm.cooldown_sec) || 0,
    auto_diagnose: ruleForm.auto_diagnose,
    enabled: ruleForm.enabled,
  };
  if (ruleForm.source === 'metric') {
    input.group_by = containerMetric(input.kind) ? 'container_id' : ruleForm.group_by;
    input.severity = ruleForm.severity;
    input.comparator = ruleForm.comparator;
    // 证据回溯仅 metric 规则支持（服务端 evidence_kind only applies to metric rules）
    const evidenceKind = ruleForm.evidence_kind.trim().toLowerCase();
    if (evidenceKind) input.evidence_kind = evidenceKind;
  } else if (ruleForm.source === 'event') {
    input.severity = ruleForm.severity;
  } else {
    input.quantile = ruleForm.quantile || 'p99';
  }
  // 联动模板与采样时长：表单即权威（编辑时显式清空 = 提交空值清掉，服务端全量字段语义）。
  if (template) input.template = template;
  input.diagnosis_duration_sec = Number(ruleForm.diagnosis_duration_sec) || 0;
  const { id } = ruleForm;
  ruleProblem.value = null;
  ruleSaving.value = true;
  try {
    if (id) await alertApi.updateRule(id, input);
    else await alertApi.createRule(project, input);
    if (!current()) return;
    if (!id) rulePage.value = 1;
    ruleDialogVisible.value = false;
    loadRules();
    ruleSaved.value = `${id ? '已更新' : '已创建'}规则「${input.name}」`;
  } catch (error) {
    if (!current()) return;
    ruleProblem.value = id ? null : ruleCreationProblem(error);
    if (ruleProblem.value === 'refused') {
      ruleRetryWait.value = true;
      ruleRetryTimer = setTimeout(() => { ruleRetryWait.value = false; }, 1000);
    }
    if (!ruleProblem.value) notifyError(error, '保存告警规则失败');
  } finally {
    if (current()) ruleSaving.value = false;
  }
}

const togglingRules = reactive(new Set<number>());
async function toggleRule(row: AlertRule, enabled: boolean) {
  if (togglingRules.has(row.id)) return;
  togglingRules.add(row.id);
  try {
    await alertApi.updateRule(row.id, { ...ruleToInput(row), enabled });
    const current = rules.value.find((item) => item.id === row.id);
    if (current) current.enabled = enabled;
    loadRules();
    MessagePlugin.success(enabled ? '规则已启用' : '规则已停用');
  } catch (error: any) {
    notifyError(error, '切换规则状态失败');
  } finally {
    togglingRules.delete(row.id);
  }
}

function deleteRule(row: AlertRule) {
  const dialog = DialogPlugin.confirm({
    header: '删除告警规则',
    body: `确定删除规则「${row.name}」？已有告警实例会保留为历史记录。`,
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await alertApi.deleteRule(row.id);
        MessagePlugin.success('规则已删除');
        dialog.destroy();
        loadRules();
      } catch (error: any) {
        notifyError(error, '删除告警规则失败');
        dialog.destroy();
      }
    },
    onClose: () => dialog.destroy(),
  });
}

// ==================== 通知渠道 ====================
const channelLoading = ref(false);
const channels = ref<AlertChannel[]>([]);
const channelColumns = [
  { colKey: 'scope', title: '项目与路由', minWidth: 210 },
  { colKey: 'name', title: '渠道名称', ellipsis: true },
  { colKey: 'type', title: '类型', width: 140 },
  { colKey: 'enabled', title: '启用', width: 80 },
  { colKey: 'updated_at', title: '更新时间', width: 150 },
  { colKey: 'action', title: '操作', width: 210 },
];
const channelTypeOptions: { value: AlertChannelType; label: string }[] = [
  { value: 'webhook', label: 'Webhook' },
  { value: 'email', label: '邮件（SMTP）' },
  { value: 'dingtalk', label: '钉钉群机器人' },
  { value: 'wecom', label: '企业微信群机器人' },
  { value: 'feishu', label: '飞书群机器人' },
];

let channelRevision = 0;
async function loadChannels() {
  if (!isSuperAdmin) return;
  channelRevision += 1;
  const revision = channelRevision;
  channelLoading.value = true;
  try {
    const data = await alertApi.listChannels();
    if (revision === channelRevision) channels.value = data.list || [];
  } catch (error: any) {
    if (revision === channelRevision) notifyError(error, '加载通知渠道失败');
  } finally {
    if (revision === channelRevision) channelLoading.value = false;
  }
}

const channelSaving = ref(false);
const channelForm = reactive({
  project_id: 0,
  bound: false,
  group_name: '',
  environment: '',
  min_severity: '',
  status_only: false,
  id: 0,
  name: '',
  type: 'webhook' as AlertChannelType,
  enabled: true,
  url: '',
  webhook_url: '',
  secret: '',
  smtp_host: '',
  smtp_port: 587,
  username: '',
  password: '',
  from: '',
  toText: '',
  // email 安全模式三态（manage-service#97）：none / starttls / tls。
  security_mode: 'starttls',
});
// 用户是否手动改过 SMTP 端口：未改过时随安全模式联动缺省值（587/465）。
let smtpPortTouched = false;

/** 安全模式切换 → 端口缺省值联动（none/starttls→587，tls→465；手改过不覆盖）。 */
function onSecurityModeChange() {
  if (smtpPortTouched) return;
  channelForm.smtp_port = channelForm.security_mode === 'tls' ? 465 : 587;
}

function resetChannelForm() {
  channelForm.project_id = projectId.value;
  channelForm.bound = false;
  channelForm.group_name = '';
  channelForm.environment = '';
  channelForm.min_severity = '';
  channelForm.status_only = false;
  channelForm.id = 0;
  channelForm.name = '';
  channelForm.type = 'webhook';
  channelForm.enabled = true;
  channelForm.url = '';
  channelForm.webhook_url = '';
  channelForm.secret = '';
  channelForm.smtp_host = '';
  channelForm.smtp_port = 587;
  channelForm.username = '';
  channelForm.password = '';
  channelForm.from = '';
  channelForm.toText = '';
  channelForm.security_mode = 'starttls';
  smtpPortTouched = false;
}

function openCreateChannel() {
  resetChannelForm();
  channelDialogVisible.value = true;
}

function openEditChannel(row: AlertChannel) {
  resetChannelForm();
  channelForm.project_id = row.project_id || 0;
  channelForm.bound = !!row.project_id;
  channelForm.group_name = row.group_name || '';
  channelForm.environment = row.environment || '';
  channelForm.min_severity = row.min_severity || '';
  channelForm.status_only = !!row.status_only;
  channelForm.id = row.id;
  channelForm.name = row.name;
  channelForm.type = row.type;
  channelForm.enabled = row.enabled;
  const cfg = row.config || {};
  channelForm.url = cfg.url || '';
  channelForm.webhook_url = cfg.webhook_url || '';
  channelForm.secret = cfg.secret || '';
  channelForm.smtp_host = cfg.smtp_host || '';
  channelForm.smtp_port = cfg.smtp_port || 587;
  channelForm.username = cfg.username || '';
  channelForm.password = cfg.password || '';
  channelForm.from = cfg.from || '';
  channelForm.toText = (cfg.to || []).join(', ');
  // 存量渠道没有 security_mode：按 use_tls 派生展示（与服务端 normalizeChannelConfig 同口径）。
  channelForm.security_mode = cfg.security_mode || (cfg.use_tls ? 'tls' : 'starttls');
  smtpPortTouched = false;
  channelDialogVisible.value = true;
}

function buildChannelConfig(): Record<string, unknown> {
  if (channelForm.type === 'webhook') return { url: channelForm.url.trim() };
  if (channelForm.type === 'email') {
    return {
      smtp_host: channelForm.smtp_host.trim(),
      smtp_port: Number(channelForm.smtp_port) || 587,
      username: channelForm.username.trim(),
      password: channelForm.password,
      from: channelForm.from.trim(),
      to: channelForm.toText.split(',').map((item) => item.trim()).filter((item) => item),
      // security_mode 显式下发（#97）；use_tls 保留给旧版服务端兜底（tls ⇔ true）。
      security_mode: channelForm.security_mode,
      use_tls: channelForm.security_mode === 'tls',
    };
  }
  if (channelForm.type === 'dingtalk') {
    return { webhook_url: channelForm.webhook_url.trim(), secret: channelForm.secret.trim() };
  }
  return { webhook_url: channelForm.webhook_url.trim() };
}

async function submitChannel() {
  if (!channelForm.name.trim()) {
    MessagePlugin.warning('请填写渠道名称');
    return;
  }
  if (!channelForm.project_id) {
    MessagePlugin.warning('请先确认渠道所属项目');
    return;
  }
  const sync = channelForm.type === 'webhook' && channelForm.status_only;
  const input: AlertChannelInput = {
    project_id: channelForm.project_id,
    group_name: sync ? '' : channelForm.group_name.trim(),
    environment: channelForm.environment.trim(),
    min_severity: channelForm.min_severity || '',
    status_only: sync,
    name: channelForm.name.trim(),
    type: channelForm.type,
    enabled: channelForm.enabled,
    config: buildChannelConfig(),
  };
  channelSaving.value = true;
  try {
    if (channelForm.id) {
      await alertApi.updateChannel(channelForm.id, input);
      MessagePlugin.success('通知渠道已更新');
    } else {
      await alertApi.createChannel(input);
      MessagePlugin.success('通知渠道已创建');
    }
    channelDialogVisible.value = false;
    loadChannels();
  } catch (error: any) {
    notifyError(error, '保存通知渠道失败');
  } finally {
    channelSaving.value = false;
  }
}

const togglingChannels = reactive(new Set<number>());
async function toggleChannel(row: AlertChannel, enabled: boolean) {
  if (togglingChannels.has(row.id)) return;
  togglingChannels.add(row.id);
  try {
    await alertApi.updateChannel(row.id, {
      project_id: row.project_id,
      group_name: row.group_name,
      environment: row.environment,
      min_severity: row.min_severity,
      status_only: row.status_only,
      name: row.name,
      type: row.type,
      enabled,
      config: row.config || {},
    });
    const current = channels.value.find((item) => item.id === row.id);
    if (current) current.enabled = enabled;
    MessagePlugin.success(enabled ? '渠道已启用' : '渠道已停用');
  } catch (error: any) {
    notifyError(error, '切换渠道状态失败');
  } finally {
    togglingChannels.delete(row.id);
  }
}

async function testChannel(row: AlertChannel) {
  try {
    await alertApi.testChannel(row.id);
    MessagePlugin.success('测试通知已发送，请检查接收端');
  } catch (error: any) {
    notifyError(error, '发送测试通知失败');
  }
}

function deleteChannel(row: AlertChannel) {
  const dialog = DialogPlugin.confirm({
    header: '删除通知渠道',
    body: `确定删除通知渠道「${row.name}」？删除后告警不再推送到该渠道。`,
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await alertApi.deleteChannel(row.id);
        MessagePlugin.success('通知渠道已删除');
        dialog.destroy();
        loadChannels();
      } catch (error: any) {
        notifyError(error, '删除通知渠道失败');
        dialog.destroy();
      }
    },
    onClose: () => dialog.destroy(),
  });
}

// ==================== 展示辅助 ====================
function needsAttention(status?: string) {
  return !status || ['error', 'no_data', 'no_agents', 'stale', 'not_evaluated', 'insufficient'].includes(status);
}

function sourceLabel(source: string): string {
  switch (source) {
  case 'metric':
    return '指标';
  case 'event':
    return '内核事件';
  case 'histogram':
    return '直方图';
  default:
    return source || '-';
  }
}

function ruleScope(row: AlertRule) {
  const group = containerMetric(row.kind) ? 'container_id' : row.group_by;
  const label = targetLabels.find(item => item.value === group)?.label;
  return label ? `按${label}分别评估` : '节点范围';
}

function ruleCondition(row: AlertRule): string {
  if (row.source === 'metric') {
    const op: Record<string, string> = { above: '>', below: '<', growth: '增长量 >' };
    return `${row.kind} ${op[row.comparator || 'above']} ${row.threshold}`;
  }
  if (row.source === 'histogram') {
    return `${row.kind} ${row.quantile || 'p99'} > ${row.threshold}`;
  }
  return `${row.kind}（事件计数 ≥ ${row.threshold}）`;
}

function channelTypeLabel(type: string): string {
  const hit = channelTypeOptions.find((item) => item.value === type);
  return hit ? hit.label : type;
}

function formatValue(value: number): string {
  if (!Number.isFinite(Number(value))) return '-';
  const num = Number(value);
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

function prettyJSON(raw?: string): string {
  if (!raw) return '（无证据快照）';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function onTabChange(tab: string | number) {
  if (tab === 'channels' && isSuperAdmin) loadChannels();
  if (tab === 'rules') loadRules();
  if (tab === 'alerts') loadAlerts();
}

onMounted(async () => {
  try {
    await ensureProjects();
    if (invalidShare()) {
      blocked.value = true;
      ready = true;
      return;
    }
    await bindScope();
    ready = true;
    followLink();
    await Promise.all([loadAlerts(), loadRules(), loadPresets()]);
    // 联动模板下拉数据（issue #20）：白名单 + 缺省映射；失败静默降级为无选项下拉。
    loadDiagnosisTemplates();
    loadTemplateMappings();
    if (isSuperAdmin) loadChannels();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.alert-page {
  padding: 24px 32px;
}

.alert-intro {
  margin: 0 0 12px;
  color: var(--td-text-color-secondary);
  font-size: 14px;
  font-weight: 400;
}

.alert-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;
}

.rule-toolbar {
  flex-wrap: wrap;

  :deep(.el-select) {
    max-width: 100%;
  }

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.rule-saved {
  margin-bottom: 12px;
  overflow-wrap: anywhere;
}

.rule-fields {
  max-height: max(100px, 100vh - 260px);
  max-height: max(100px, 100dvh - 260px);
  padding: 2px 6px 0 2px;
  overflow: auto;
  overscroll-behavior: contain;

  :deep(.el-form-item) {
    min-width: 0;
  }
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.field-hint {
  display: block;
  margin-top: 4px;
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.field-hint-block {
  margin-bottom: 12px;
  color: var(--td-text-color-placeholder);
  font-size: 12px;
  line-height: 1.6;
  word-break: break-all;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  margin-bottom: 12px;
}

.detail-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  align-items: flex-start;
  overflow-wrap: anywhere;

  > span:first-child {
    color: var(--td-text-color-secondary);
  }
}

.evidence-fold summary {
  cursor: pointer;
  color: var(--el-color-primary);
  margin: 16px 0 8px;
  font-size: 14px;
}

.alert-summary {
  margin: 8px 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.6;
}

.alert-tip {
  margin: 8px 0;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.alert-pre {
  padding: 12px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: 6px;
}

.alert-detail-actions {
  margin-top: 16px;
}
.coverage {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin-bottom: 12px;
  font-size: 13px;
}

.signal-line,
.signal-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.signal-sub {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.signal-attention {
  color: var(--el-color-warning-dark-2);
}

.detail-item b {
  min-width: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 660px) {
  .alert-page {
    padding: 0 0 16px;
  }

  .alert-intro {
    display: none;
  }

  // Keep the five destinations visible when resizing from desktop. Do not
  // displace the active tab behind a stale horizontal navigation offset.
  .alert-page > .el-tabs > :deep(.el-tabs__header) {
    .el-tabs__nav-wrap {
      padding: 0;
    }

    .el-tabs__nav-prev, .el-tabs__nav-next, .el-tabs__active-bar {
      display: none;
    }

    .el-tabs__nav-scroll {
      overflow-x: auto;
    }

    .el-tabs__nav {
      width: 100%;
      transform: none !important;
    }

    .el-tabs__item {
      flex: 1 0 auto;
      height: 44px;
      padding: 0 2px;
      font-size: 13px;
    }

    .el-tabs__item.is-active {
      box-shadow: inset 0 -3px var(--el-color-primary);
    }
  }
}

@media (max-width: 550px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
