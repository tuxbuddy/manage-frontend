<template>
  <div class="page-container">
    <ToolBox>
      <template #left>
        <span class="relay-title">中继管理</span>
        <el-button plain :loading="loading" @click="load">
          <template #icon><MIcon name="refresh"/></template>
          刷新
        </el-button>
        <el-button type="primary" @click="openCreate">
          <template #icon><MIcon name="add"/></template>
          新建中继节点
        </el-button>
      </template>
    </ToolBox>

    <el-alert type="info">
      通用多跳中继：A 无法直达 D 时按层级前缀逐跳转发（A → B → C → D）。每跳 mTLS + yamux
      多路复用隧道，按节点前缀路由；节点配置默认关闭，保存后点「下发」写入 agent 的 relay
      插件清单并重启生效（需主机 agent 已分发 relay 插件清单并开启插件管理能力
      allow_plugin_management）。
    </el-alert>

    <div class="relay-stats">
      <div class="relay-stat">
        <div class="relay-stat__label">节点总数</div>
        <div class="relay-stat__num">{{ rows.length }}</div>
      </div>
      <div class="relay-stat">
        <div class="relay-stat__label">已启用</div>
        <div class="relay-stat__num ok">{{ enabledCount }}</div>
      </div>
      <div class="relay-stat">
        <div class="relay-stat__label">运行中</div>
        <div class="relay-stat__num ok">{{ runningCount }}</div>
      </div>
      <div class="relay-stat">
        <div class="relay-stat__label">待下发</div>
        <div class="relay-stat__num" :class="{ bad: pendingCount > 0 }">{{ pendingCount }}</div>
      </div>
    </div>

    <SearchBox :show-query="false">
      <el-form-item label="状态">
        <el-select v-model="statusFilter" clearable :options="statusOptions" style="width: 160px"/>
      </el-form-item>
      <el-form-item label="关键字">
        <el-input v-model="keyword" clearable placeholder="名称 / node_id / 主机" style="width: 240px"/>
      </el-form-item>
    </SearchBox>

    <div v-loading="loading">
      <el-empty
        v-if="!loading && filtered.length === 0"
        description="暂无中继节点，点击「新建中继节点」开始配置"/>
      <MTable v-else row-key="id" size="small" :data="filtered" :columns="columns" stripe hover>
        <template #name="{ row }">
          <div class="relay-name">{{ row.name }}</div>
          <code class="relay-muted">{{ row.node_id }}</code>
        </template>
        <template #agent="{ row }">
          <div>{{ row.agent_hostname || '-' }}</div>
          <div class="relay-muted">{{ row.agent_ip || `主机 #${row.agent_id}` }}</div>
        </template>
        <template #links="{ row }">
          <template v-if="row.links.length">
            <el-tag
              v-for="(link, idx) in row.links"
              :key="idx"
              size="small"
              effect="plain"
              :type="link.dial === 'peer' ? 'warning' : 'primary'"
              class="relay-tag">
              {{ link.dial === 'peer' ? '←' : '→' }} {{ link.peer_id }}
            </el-tag>
          </template>
          <span v-else class="relay-muted">-</span>
        </template>
        <template #expose="{ row }">
          <template v-if="row.expose.length">
            <el-tag
              v-for="(item, idx) in row.expose"
              :key="idx"
              size="small"
              type="success"
              effect="light"
              class="relay-tag">
              {{ item.name }}
            </el-tag>
          </template>
          <span v-else class="relay-muted">-</span>
        </template>
        <template #status="{ row }">
          <el-tag :type="pluginStatusTheme(row)" effect="light">{{ pluginStatusLabel(row) }}</el-tag>
        </template>
        <template #enabled="{ row }">
          <el-tag :type="row.enabled ? 'success' : 'default'" effect="plain">
            {{ row.enabled ? '启用' : '停用' }}
          </el-tag>
        </template>
        <template #last_apply="{ row }">
          <div>{{ formatTime(row.last_applied_at, 'm') }}</div>
          <div v-if="needsApply(row)" class="relay-pending">配置已变更，待下发</div>
          <template v-if="taskStates[row.id]">
            <div class="relay-task-line">
              <el-tag size="small" effect="light" :type="taskStatusTheme(taskStates[row.id].status)">
                {{ taskStatusLabel(taskStates[row.id].status) }}
              </el-tag>
              <span class="relay-muted">任务 #{{ taskStates[row.id].taskId }}</span>
            </div>
            <div v-if="taskStates[row.id].reason && isFailedTaskStatus(taskStates[row.id].status)" class="relay-task-error">
              {{ taskStates[row.id].reason }}
            </div>
            <el-link underline="never" theme="primary" @click="goTaskDetail(row)">运维任务详情</el-link>
          </template>
          <div v-else-if="row.last_apply_task_id" class="relay-muted">
            任务 #{{ row.last_apply_task_id }}
          </div>
        </template>
        <template #action="{ row }">
          <el-space :size="8" separator="|">
            <el-link underline="never" theme="primary" @click="openEdit(row)">编辑</el-link>
            <el-link underline="never" theme="primary" :disabled="applyingId === row.id" @click="applyNode(row)">
              {{ applyingId === row.id ? '下发中…' : '下发' }}
            </el-link>
            <el-link underline="never" theme="primary" @click="previewYaml(row)">YAML</el-link>
            <el-link underline="never" theme="danger" @click="onDelete(row)">删除</el-link>
          </el-space>
        </template>
      </MTable>
    </div>

    <div v-if="rows.length" class="relay-topology">
      <div class="relay-topology__head">
        <span class="relay-topology__title">拓扑预览</span>
        <span class="relay-muted">按 node_id 层级缩进展示（父 → 子即请求转发方向）</span>
        <span v-if="anyTelemetryEnabled" class="relay-muted relay-topology__poll">
          运行态指标每 {{ RUNTIME_POLL_MS / 1000 }}s 刷新
          <template v-if="runtimeLastAt"> · 最近 {{ runtimeLastAt }}</template>
        </span>
        <el-link underline="never" v-if="anyTelemetryEnabled" theme="primary" :loading="runtimeLoading" @click="refreshRuntime">刷新状态</el-link>
      </div>
      <div v-if="runtimeError" class="relay-runtime-error">实时指标加载失败，当前显示最近一次状态</div>
      <div
        v-for="item in topology"
        :key="item.id"
        class="relay-topology__row"
        :style="{ paddingLeft: `${item.depth * 20 + 4}px` }"
      >
        <MIcon name="git-branch" class="relay-topology__icon"/>
        <span class="relay-topology__node">{{ item.name }}</span>
        <code class="relay-topology__path">{{ item.node_id }}</code>
        <el-tag size="small" :type="item.enabled ? 'success' : 'default'" effect="light">
          {{ item.enabled ? '启用' : '停用' }}
        </el-tag>
        <span class="relay-muted">{{ item.agent_hostname || item.agent_ip || `主机 #${item.agent_id}` }}</span>
        <template v-if="anyTelemetryEnabled">
          <el-tag size="small" effect="light" :type="linkStateTheme(item)">{{ linkStateLabel(item) }}</el-tag>
          <template v-if="item.runtime?.reported">
            <span class="relay-muted">子会话 {{ item.runtime.children ?? '-' }} · 活跃流 {{ item.runtime.activeStreams ?? '-' }} · 累计流 {{ item.runtime.streamsTotal ?? '-' }}</span>
            <span v-if="item.runtime.reconnects || item.runtime.dialFailures" class="relay-muted">
              重连 {{ item.runtime.reconnects ?? 0 }} / 拨号失败 {{ item.runtime.dialFailures ?? 0 }}
            </span>
          </template>
          <span v-else-if="!item.telemetry?.enabled" class="relay-muted">未开启指标</span>
          <span v-else class="relay-muted">未上报</span>
        </template>
        <span v-if="item.linkText" class="relay-topology__link">{{ item.linkText }}</span>
        <el-link underline="never" theme="primary" class="relay-topology__detail" @click="openNodeDetail(item)">详情</el-link>
      </div>
    </div>

    <div v-if="aclEnabled || auditEnabled" class="relay-acl">
      <div class="relay-acl__head">
        <span class="relay-topology__title">访问控制与 OPEN 审计</span>
        <span class="relay-muted">ACL 默认拒绝、deny 规则优先；修改规则后请对节点重新「下发」生效。</span>
      </div>
      <div v-if="aclEnabled" class="relay-acl__section">
        <div class="relay-acl__subhead">
          <span>ACL 规则（{{ aclRules.length }}）</span>
          <el-button size="small" type="primary" @click="openAclCreate">新建规则</el-button>
        </div>
        <MTable row-key="id" size="small" :data="aclRules" :columns="aclColumns" stripe hover>
          <template #services="{ row }">
            <span v-if="row.services && row.services.length">{{ row.services.join(', ') }}</span>
            <span v-else class="relay-muted">全部服务</span>
          </template>
          <template #enabled="{ row }">
            <el-tag size="small" :type="row.enabled ? 'success' : 'default'" effect="light">
              {{ row.enabled ? '启用' : '停用' }}
            </el-tag>
          </template>
          <template #actions="{ row }">
            <el-space :size="8" separator="|">
              <el-link underline="never" theme="primary" @click="openAclEdit(row)">编辑</el-link>
              <el-link underline="never" theme="danger" @click="removeAclRule(row)">删除</el-link>
            </el-space>
          </template>
        </MTable>
        <el-empty v-if="!aclRules.length" description="暂无 ACL 规则：开启 ACL 后未匹配规则的 OPEN 默认拒绝"/>
      </div>
      <div v-if="auditEnabled" class="relay-acl__section">
        <div class="relay-acl__subhead">
          <span>OPEN 审计（共 {{ auditTotal }} 条）</span>
          <el-space :size="8">
            <el-input v-model="auditFilter.node_id" clearable placeholder="节点 node_id" style="width: 170px" size="small"/>
            <el-select v-model="auditFilter.result" clearable :options="auditResultOptions" placeholder="结果" size="small" style="width: 140px"/>
            <el-button size="small" :loading="auditLoading" @click="loadOpenAudit">查询</el-button>
          </el-space>
        </div>
        <MTable row-key="id" size="small" :data="auditRows" :columns="auditColumns" stripe hover>
          <template #result="{ row }">
            <el-tag size="small" effect="light" :type="row.result === 'ok' ? 'success' : 'danger'">{{ row.result }}</el-tag>
          </template>
          <template #observed_at="{ row }">{{ formatTime(row.observed_at, 's') }}</template>
        </MTable>
        <el-empty v-if="!auditRows.length" description="暂无 OPEN 审计记录"/>
      </div>
    </div>

    <div v-if="ingressEnabled" class="relay-acl">
      <div class="relay-acl__head">
        <span class="relay-topology__title">内置中继入口（manage-service 进程内）</span>
        <span class="relay-muted">保存即热重载入口节点，无需重启 service；代理 API：/api/v1/projects/:project_id/relay/ingress/proxy/*path?target=...&service=...</span>
      </div>
      <el-form label-width="130px">
        <div class="relay-form-grid">
          <el-form-item label="启用">
            <el-switch v-model="ingressForm.enabled"/>
          </el-form-item>
          <el-form-item label="入口 node_id">
            <el-input v-model="ingressForm.node_id" placeholder="如 /svc（需为目标节点祖先前缀）"/>
          </el-form-item>
          <el-form-item label="监听地址">
            <el-input v-model="ingressForm.listen" placeholder="host:port（允许子节点 dial 入时填写）"/>
          </el-form-item>
          <el-form-item label="Links">
            <el-input
              v-model="ingressForm.links_text"
              :autosize="{ minRows: 2, maxRows: 5 }"
              placeholder="每行：peer_id addr dial，如 /chain/a 10.60.226.43:19443 self"/>
          </el-form-item>
          <el-form-item label="TLS ca_file">
            <el-input v-model="ingressForm.ca_file" placeholder="可留空；mTLS 三项需同时配置"/>
          </el-form-item>
          <el-form-item label="TLS cert_file">
            <el-input v-model="ingressForm.cert_file" placeholder="证书路径"/>
          </el-form-item>
          <el-form-item label="TLS key_file">
            <el-input v-model="ingressForm.key_file" placeholder="私钥路径"/>
          </el-form-item>
          <el-form-item label="TLS server_name">
            <el-input v-model="ingressForm.server_name" placeholder="缺省取对端地址主机名"/>
          </el-form-item>
          <el-form-item label="校验证书身份">
            <el-switch v-model="ingressForm.verify_identity"/>
          </el-form-item>
          <el-form-item label="TLS crl_file">
            <el-input v-model="ingressForm.crl_file" placeholder="可留空；配置后校验对端证书吊销状态"/>
          </el-form-item>
        </div>
        <el-space :size="10">
          <el-button type="primary" :loading="ingressSaving" @click="submitIngress">保存并热生效</el-button>
          <el-button plain :loading="ingressLoading" @click="loadIngress">刷新</el-button>
        </el-space>
      </el-form>
    </div>

    <el-dialog
      v-model="aclDialogVisible"
      :title="aclEditingId ? '编辑 ACL 规则' : '新建 ACL 规则'"
      width="540px"
      :close-on-click-modal="false">
      <el-form label-width="120px">
        <el-form-item label="来源前缀">
          <el-input v-model="aclForm.source_prefix" placeholder="如 /dc1/relay-a；/ 表示任意来源"/>
        </el-form-item>
        <el-form-item label="目标前缀">
          <el-input v-model="aclForm.target_prefix" placeholder="如 /dc1/relay-b；/ 表示任意目标"/>
        </el-form-item>
        <el-form-item label="服务（逗号分隔）">
          <el-input v-model="aclForm.services_text" placeholder="留空表示全部服务，如 http, ssh"/>
        </el-form-item>
        <el-form-item label="动作">
          <el-select v-model="aclForm.action" :options="aclActionOptions" style="width: 180px"/>
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="aclForm.enabled"/>
        </el-form-item>
      </el-form>
      <div class="console-dialog-actions">
        <el-space :size="10">
          <el-button plain @click="aclDialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="aclSaving" @click="submitAclRule">保存</el-button>
        </el-space>
      </div>
    </el-dialog>

    <!-- 节点运行详情抽屉（#15）：实时链路状态 + 最近 OPEN 结果分布 -->
    <el-drawer
      v-model="nodeDetailVisible"
      :title="`节点运行详情 · ${nodeDetail?.name || ''}`"
      size="660px"
      >
      <template v-if="nodeDetail">
        <div class="relay-detail-meta">
          <code>{{ nodeDetail.node_id }}</code>
          <span class="relay-muted">{{ nodeDetail.agent_hostname || nodeDetail.agent_ip || `主机 #${nodeDetail.agent_id}` }}</span>
          <el-tag size="small" :type="linkStateTheme(nodeDetail)" effect="light">{{ linkStateLabel(nodeDetail) }}</el-tag>
        </div>
        <el-alert
          v-if="!nodeDetail.telemetry?.enabled"
          type="info"
          message="该节点未开启运行态指标（telemetry.enabled=false）。开启并下发后这里会显示链路状态与 OPEN 结果分布。"/>
        <el-alert
          v-else-if="!nodeDetail.runtime?.reported"
          type="warning"
          message="未上报：节点尚未上报 relay.* 指标（可能 agent 未升级、插件未开启 telemetry 或指标延迟）。"/>
        <template v-else>
          <div class="relay-detail-grid">
            <div class="relay-detail-cell">
              <span class="relay-muted">上游连接</span>
              <strong>{{ nodeDetail.hasUpstream ? (Number(nodeDetail.runtime.parentConnected || 0) === 1 ? '在线' : '断开') : '无上游（根节点）' }}</strong>
            </div>
            <div class="relay-detail-cell"><span class="relay-muted">子会话</span><strong>{{ nodeDetail.runtime.children ?? '-' }}</strong></div>
            <div class="relay-detail-cell"><span class="relay-muted">活跃 stream</span><strong>{{ nodeDetail.runtime.activeStreams ?? '-' }}</strong></div>
            <div class="relay-detail-cell"><span class="relay-muted">累计 stream</span><strong>{{ nodeDetail.runtime.streamsTotal ?? '-' }}</strong></div>
            <div class="relay-detail-cell"><span class="relay-muted">重连次数</span><strong>{{ nodeDetail.runtime.reconnects ?? '-' }}</strong></div>
            <div class="relay-detail-cell"><span class="relay-muted">拨号失败</span><strong>{{ nodeDetail.runtime.dialFailures ?? '-' }}</strong></div>
          </div>
          <div class="relay-section-title">最近 OPEN 结果分布</div>
          <div class="relay-open-results">
            <span
              v-for="code in RELAY_OPEN_RESULTS"
              :key="code"
              class="relay-result-chip"
              :class="{
                'is-ok': code === 'ok' && (nodeDetail.runtime.openResults[code] || 0) > 0,
                'is-error': code !== 'ok' && (nodeDetail.runtime.openResults[code] || 0) > 0,
              }"
            >
              {{ code }} {{ nodeDetail.runtime.openResults[code] || 0 }}
            </span>
          </div>
          <div class="relay-muted relay-detail-time">
            最近样本：{{ nodeDetail.runtime.lastTs ? formatTime(Math.floor(nodeDetail.runtime.lastTs / 1000)) : '-' }}
          </div>
        </template>
        <div class="console-dialog-actions">
          <el-button class="relay-detail-close" plain @click="nodeDetailVisible = false">关闭</el-button>
        </div>
      </template>
    </el-drawer>

    <!-- 新建 / 编辑中继节点 -->
    <el-dialog
      v-model="editorVisible"
      :title="editorId ? `编辑中继节点 · ${form.name || ''}` : '新建中继节点'"
      
      width="860px"
      :close-on-click-modal="false"
      destroy-on-close>
      <el-form :model="form" label-position="top">
        <div class="relay-section-title">基础信息</div>
        <div class="relay-form-grid">
          <el-form-item label="名称" help="必填">
            <el-input v-model="form.name" placeholder="例如 华东入口中继"/>
          </el-form-item>
          <el-form-item label="绑定主机" help="中继节点运行在该主机的 agent relay 插件内">
            <el-select v-model="form.agent_id" filterable placeholder="选择主机">
              <el-option
                v-for="agent in projectAgents"
                :key="agent.id"
                :value="agent.id"
                :label="`${agent.hostname || agent.ip}（${agent.ip}）`"/>
            </el-select>
          </el-form-item>
          <el-form-item label="节点前缀 node_id" help="层级前缀决定父子关系与路由，如 /dc1/relay-b">
            <el-input v-model="form.node_id" placeholder="/dc1/relay-b"/>
          </el-form-item>
          <el-form-item label="监听地址 listen" help="接受对端隧道的 host:port；可留空（仅出站场景）">
            <el-input v-model="form.listen" placeholder="0.0.0.0:9443"/>
          </el-form-item>
          <el-form-item label="启用节点" help="默认关闭；开启并下发后才会监听/拨号">
            <el-switch v-model="form.enabled"/>
          </el-form-item>
        </div>

        <div class="relay-section-title">高可用（双上游主备）</div>
        <div class="relay-form-grid">
          <el-form-item
            label="HA 双上游主备"
            help="默认关闭；关闭时同一 peer_id 仅允许一条链路。开启后允许同一父 peer_id 多条链路按 priority 主备预热，主链路断开后备链路立即接管（两端需同时开启 HA）">
            <el-switch v-model="form.ha.enabled"/>
          </el-form-item>
          <el-form-item label="主链路恢复自动回切（failback）" help="默认关闭：主链路恢复后仅作为备链路预热，不自动回切以避免抖动">
            <el-switch v-model="form.ha.failback" :disabled="!form.ha.enabled"/>
          </el-form-item>
        </div>

        <div class="relay-section-head">
          <span class="relay-section-title">上游链路</span>
          <el-link underline="never" theme="primary" @click="addLink">+ 添加链路</el-link>
        </div>
        <div v-if="!form.links.length" class="relay-empty-row">
          暂无链路；中继/端点节点通常配置一条到上级的链路（如 /dc1/relay-a）。
        </div>
        <div v-for="(link, idx) in form.links" :key="`link-${idx}`" class="relay-row">
          <el-input v-model="link.peer_id" placeholder="对端前缀 /dc1/relay-a"/>
          <el-input v-model="link.addr" placeholder="对端地址 host:port"/>
          <el-select v-model="link.dial" style="width: 180px">
            <el-option value="self" label="本节点出站 dial"/>
            <el-option value="peer" label="对端 dial 本节点"/>
          </el-select>
          <el-input-number
            v-model="link.priority"
            :min="0"
            :max="65535"
            :disabled="!form.ha.enabled"
            style="width: 110px"/>
          <span class="relay-muted">priority</span>
          <el-link underline="never" theme="danger" @click="form.links.splice(idx, 1)">删除</el-link>
        </div>

        <div class="relay-section-head">
          <span class="relay-section-title">暴露服务（端点节点）</span>
          <el-link underline="never" theme="primary" @click="addExpose">+ 添加服务</el-link>
        </div>
        <div v-if="!form.expose.length" class="relay-empty-row">
          端点节点在这里声明服务名 → 本地地址白名单（禁止裸地址转发）。
        </div>
        <div v-for="(item, idx) in form.expose" :key="`expose-${idx}`" class="relay-row">
          <el-input v-model="item.name" placeholder="服务名，如 http" style="width: 150px"/>
          <el-input v-model="item.addr" placeholder="本地地址 127.0.0.1:18081"/>
          <el-input v-model="item.allow_from_text" placeholder="允许来源前缀，逗号分隔，如 /dc1"/>
          <el-checkbox v-model="item.e2e" :disabled="!form.e2e.enabled">E2E</el-checkbox>
          <el-link underline="never" theme="danger" @click="form.expose.splice(idx, 1)">删除</el-link>
        </div>

        <div class="relay-section-head">
          <span class="relay-section-title">入口转发（入口节点）</span>
          <el-link underline="never" theme="primary" @click="addIngress">+ 添加转发</el-link>
        </div>
        <div v-if="!form.ingress.length" class="relay-empty-row">
          入口节点在这里配置本地端口 → 目标节点服务的转发（A 侧访问入口端口即走多跳隧道）。
        </div>
        <div v-for="(item, idx) in form.ingress" :key="`ingress-${idx}`" class="relay-row">
          <el-input v-model="item.listen" placeholder="本地监听 127.0.0.1:18090"/>
          <el-input v-model="item.target" placeholder="目标节点前缀 /dc1/relay-c/host-d"/>
          <el-input v-model="item.service" placeholder="服务名 http" style="width: 150px"/>
          <el-checkbox v-model="item.e2e" :disabled="!form.e2e.enabled">E2E</el-checkbox>
          <el-link underline="never" theme="danger" @click="form.ingress.splice(idx, 1)">删除</el-link>
        </div>

        <div class="relay-section-title">限额</div>
        <div class="relay-form-grid relay-form-grid--three">
          <el-form-item label="并发 stream 上限">
            <el-input-number v-model="form.limits.max_streams" :min="1" :max="65535" />
          </el-form-item>
          <el-form-item label="最大跳数 hop_limit">
            <el-input-number v-model="form.limits.hop_limit" :min="1" :max="64" />
          </el-form-item>
          <el-form-item label="OPEN 超时（毫秒）">
            <el-input-number v-model="form.limits.open_timeout_ms" :min="100" :max="600000" />
          </el-form-item>
        </div>
        <div class="relay-form-grid">
          <el-form-item
            label="节点带宽上限（Mbps）"
            help="0 = 不限；开启后 ingress/中继/端点 copy 路径共享节点级令牌桶（manage-agent#105）">
            <el-input-number v-model="form.limits.bandwidth_mbps" :min="0" :step="0.5" />
          </el-form-item>
          <el-form-item
            label="流空闲超时（毫秒）"
            help="0 = 关闭；代理 stream 无读写超过该时长后关闭并释放本地连接，不影响 yamux keepalive">
            <el-input-number v-model="form.limits.idle_timeout_ms" :min="0" :step="500" />
          </el-form-item>
        </div>

        <div class="relay-section-title">运行态指标（自观测）</div>
        <div class="relay-form-grid">
          <el-form-item label="指标上报" help="默认关闭；开启后经插件 SDK 周期上报 relay.* 指标序列">
            <el-switch v-model="form.telemetry.enabled"/>
          </el-form-item>
          <el-form-item label="上报周期 push_interval" help="Go duration 格式，如 60s / 10s；默认 60s">
            <el-input v-model="form.telemetry.push_interval" :disabled="!form.telemetry.enabled" placeholder="60s"/>
          </el-form-item>
        </div>

        <div class="relay-section-title">端到端内层加密（A↔D）</div>
        <div class="relay-form-grid">
          <el-form-item
            label="E2E 总开关"
            help="默认关闭；开启后入口 ingress 与端点 expose 条目须同时勾选 E2E，中继节点仅见路由头与 TLS 密文">
            <el-switch v-model="form.e2e.enabled"/>
          </el-form-item>
        </div>
        <template v-if="form.e2e.enabled">
          <div class="relay-form-grid">
            <el-form-item label="内层 CA 文件">
              <el-input v-model="form.e2e.ca_file" placeholder="/etc/relay-tls/ca.crt"/>
            </el-form-item>
            <el-form-item label="内层证书文件">
              <el-input v-model="form.e2e.cert_file" placeholder="/etc/relay-tls/a.crt"/>
            </el-form-item>
            <el-form-item label="内层私钥文件">
              <el-input v-model="form.e2e.key_file" placeholder="/etc/relay-tls/a.key"/>
            </el-form-item>
            <el-form-item label="内层 ServerName">
              <el-input v-model="form.e2e.server_name" placeholder="对端证书 SAN，如 relay-d"/>
            </el-form-item>
          </div>
          <el-alert type="info" class="relay-tls-tip" message="内层为 TLS 1.3 双向认证（A 校 D、D 校 A）；四项均手摆路径，需在 agent 主机上存在。两端条目 E2E 不一致会明确拒绝，握手失败返回 e2e_failed，不降级明文。"/>
        </template>

        <div class="relay-section-title">逐跳 TLS（mTLS）</div>
        <div v-if="certIssuanceEnabled" class="relay-form-grid">
          <el-form-item
            label="证书来源"
            help="控制面签发会自动落盘到 agent 的 data_dir/relay/tls 并写入清单；手工模式沿用本机路径">
            <el-radio-group v-model="form.tls.cert_source" @change="onCertSourceChange">
              <el-radio value="manual">本机路径手工配置</el-radio>
              <el-radio value="control_plane">控制面签发（推荐）</el-radio>
            </el-radio-group>
          </el-form-item>
        </div>
        <template v-if="certIssuanceEnabled && form.tls.cert_source === 'control_plane'">
          <el-alert
            type="info"
            class="relay-tls-tip"
            message="控制面将签发绑定 node_id 的证书（CN=relay:<node_id>，SAN URI=relay://<node_id>），下发后由 agent 落盘到 data_dir/relay/tls（0600）并写入 relay.yaml。保存配置后可一键签发/续签/吊销。"/>
          <div v-if="editorId" class="relay-cert-box">
            <div class="relay-cert-line">
              <span class="relay-muted">签发状态</span>
              <el-tag v-if="certStatus?.active" size="small" type="success" effect="light">
                {{ certStatus?.renewal_due ? '即将到期（建议续签）' : '有效' }}
              </el-tag>
              <el-tag v-else-if="certStatus?.revoked" size="small" type="danger" effect="light">已吊销</el-tag>
              <el-tag v-else size="small" type="info" effect="light">未签发</el-tag>
              <template v-if="certStatus?.serial">
                <span class="relay-muted">序列号</span>
                <code>{{ certStatus.serial }}</code>
              </template>
            </div>
            <div v-if="certStatus?.serial" class="relay-cert-line">
              <span class="relay-muted">有效期至</span>
              <span>{{ formatTime(certStatus?.not_after, 'm') }}</span>
              <span v-if="certStatus.revoked_at" class="relay-muted">
                吊销时间 {{ formatTime(certStatus.revoked_at, 'm') }}
              </span>
            </div>
            <div v-if="certStatus?.fingerprint" class="relay-cert-line">
              <span class="relay-muted">指纹 (SHA-256)</span>
              <code class="relay-cert-fp">{{ certStatus.fingerprint }}</code>
            </div>
            <el-space :size="8">
              <el-button size="small" type="primary" :loading="certLoading" @click="issueNodeCertificate(editorId)">
                一键签发并下发
              </el-button>
              <el-button
                size="small"
                plain
                :loading="certLoading"
                :disabled="!certStatus?.active"
                @click="renewNodeCertificate(editorId)">
                续签
              </el-button>
              <el-button
                size="small"
                plain
                type="danger"
                :loading="certLoading"
                :disabled="!certStatus?.serial || certStatus?.revoked"
                @click="revokeNodeCertificate(editorId)">
                吊销
              </el-button>
            </el-space>
          </div>
          <div v-else class="relay-muted relay-cert-hint">保存配置后可在此一键签发并下发到绑定主机。</div>
        </template>
        <div v-else class="relay-form-grid">
          <el-form-item label="CA 文件">
            <el-input v-model="form.tls.ca_file" placeholder="/etc/manage-agent/relay/ca.crt"/>
          </el-form-item>
          <el-form-item label="证书文件">
            <el-input v-model="form.tls.cert_file" placeholder="/etc/manage-agent/relay/relay.crt"/>
          </el-form-item>
          <el-form-item label="私钥文件">
            <el-input v-model="form.tls.key_file" placeholder="/etc/manage-agent/relay/relay.key"/>
          </el-form-item>
          <el-form-item label="ServerName（可选）">
            <el-input v-model="form.tls.server_name" placeholder="缺省取对端地址主机名"/>
          </el-form-item>
        </div>
        <div class="relay-form-grid">
          <el-form-item
            label="证书身份绑定校验（verify_identity）"
            help="默认关闭（仅 CA 校验）；开启后握手强制校验对端证书身份 == Hello node_id（控制面签发证书使用 SAN URI relay://<node_id>）">
            <el-switch v-model="form.tls.verify_identity"/>
          </el-form-item>
        </div>
        <el-alert v-if="!certIssuanceEnabled || form.tls.cert_source !== 'control_plane'" type="warning" class="relay-tls-tip">
          ca_file / cert_file / key_file 必须三项同时配置才启用 mTLS；全部留空表示明文传输，仅限可信内网或实验环境。
          verify_identity 开启时必须配置 mTLS。
        </el-alert>

        <div class="console-dialog-actions">
          <el-space :size="10">
            <el-button plain @click="editorVisible = false">取消</el-button>
            <el-button plain :loading="saving" @click="submitForm(false)">保存</el-button>
            <el-button type="primary" :loading="saving" @click="submitForm(true)">保存并下发</el-button>
          </el-space>
        </div>
      </el-form>
    </el-dialog>

    <!-- 下发清单预览 -->
    <el-dialog
      v-model="yamlVisible"
      :title="`下发清单预览 · ${yamlTitle}`"
      
      width="860px"
      :close-on-click-modal="false">
      <div v-loading="yamlLoading">
        <div class="relay-yaml-section-title">当前配置 YAML</div>
        <pre class="relay-yaml">{{ yamlText }}</pre>
        <div class="relay-yaml-section-title relay-yaml-diff-head">
          与最近成功下发配置的差异
          <el-tag v-if="yamlDiff.status === 'same'" size="small" type="success" effect="light">一致</el-tag>
          <el-tag v-else-if="yamlDiff.status === 'different'" size="small" type="warning" effect="light">
            待下发（+{{ yamlDiff.added }} / -{{ yamlDiff.removed }}）
          </el-tag>
          <el-tag v-else size="small" type="info" effect="light">暂无成功下发记录</el-tag>
        </div>
        <div v-if="yamlDiff.status === 'different'" class="relay-diff-box">
          <div
            v-for="(line, idx) in yamlDiff.lines"
            :key="idx"
            class="relay-diff-line"
            :class="`is-${line.type}`"
          >
            <span class="relay-diff-mark">{{ line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ' }}</span>
            <span>{{ line.text }}</span>
          </div>
        </div>
        <div v-else-if="yamlDiff.status === 'same'" class="relay-muted">当前配置与最近成功下发内容一致。</div>
        <div v-else class="relay-muted">该节点尚无成功下发记录，无法比对。</div>
      </div>
      <div class="console-dialog-actions">
        <el-space :size="10">
          <el-button plain @click="yamlVisible = false">关闭</el-button>
          <el-button type="primary" @click="copyYaml">复制 YAML</el-button>
        </el-space>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { DialogPlugin } from '@/manage/confirm';
import { ElMessage as MessagePlugin } from 'element-plus';
import {
  manageApi,
  metricApi,
  opsApi,
  relayApi,
  type Agent,
  type OpsTask,
  type RelayACLRule,
  type RelayCertificateStatus,
  type RelayNode,
  type RelayNodeInput,
  type RelayOpenAuditEvent,
} from '@/manage/api';
import { formatTime } from '@/manage/format';
import { notifyError } from '@/manage/notify';
import { usePolling, type PollingController } from '@/manage/usePolling';
import { useProjectScope } from '@/manage/projectScope';
import { fetchAllPages } from '@/manage/fetchAll';
import {
  RELAY_OPEN_RESULTS,
  RELAY_RUNTIME_METRICS,
  isTerminalTaskStatus,
  latestSuccessfulRelayTask,
  relayTaskConfig,
  summarizeRelayRuntime,
  summarizeYamlDiff,
  taskFailureReason,
  type DiffLine,
  type RelayMetricInput,
  type RelayRuntimeState,
} from '@/pages/manage/utils/relay-observability';
import ToolBox from '@/manage/components/ToolBox.vue';
import SearchBox from '@/manage/components/SearchBox.vue';

interface LinkFormRow {
  peer_id: string;
  addr: string;
  dial: string;
  priority: number;
}
interface ExposeFormRow {
  name: string;
  addr: string;
  allow_from_text: string;
  e2e: boolean;
}
interface IngressFormRow {
  listen: string;
  target: string;
  service: string;
  e2e: boolean;
}
interface RelayForm {
  agent_id: number | undefined;
  name: string;
  node_id: string;
  enabled: boolean;
  listen: string;
  links: LinkFormRow[];
  expose: ExposeFormRow[];
  ingress: IngressFormRow[];
  limits: {
    max_streams: number;
    hop_limit: number;
    open_timeout_ms: number;
    bandwidth_mbps: number;
    idle_timeout_ms: number;
  };
  tls: {
    cert_source: string;
    ca_file: string;
    cert_file: string;
    key_file: string;
    server_name: string;
    verify_identity: boolean;
    crl_file: string;
  };
  telemetry: { enabled: boolean; push_interval: string };
  ha: { enabled: boolean; failback: boolean };
  e2e: {
    enabled: boolean;
    ca_file: string;
    cert_file: string;
    key_file: string;
    server_name: string;
  };
}

const { projectId, bindScope } = useProjectScope();
const router = useRouter();
const rows = ref<RelayNode[]>([]);
const agents = ref<Agent[]>([]);
const loading = ref(false);
const saving = ref(false);
const applyingId = ref(0);
const keyword = ref('');
const statusFilter = ref('');
const editorVisible = ref(false);
const editorId = ref(0);
const yamlVisible = ref(false);
const yamlLoading = ref(false);
const yamlTitle = ref('');
const yamlText = ref('');
const yamlDiff = ref<{ status: 'same' | 'different' | 'none'; lines: DiffLine[]; added: number; removed: number }>({
  status: 'none', lines: [], added: 0, removed: 0,
});
// 控制面证书签发（manage-service#81）：开关关闭时页面只保留手工路径模式。
const certIssuanceEnabled = ref(false);
const certStatus = ref<RelayCertificateStatus | null>(null);
const certLoading = ref(false);

// 内置中继入口（manage-service#83）：开关关闭时不展示面板。
const ingressEnabled = ref(false);
const ingressLoading = ref(false);
const ingressSaving = ref(false);
const ingressForm = reactive({
  enabled: false,
  node_id: '',
  listen: '',
  links_text: '',
  ca_file: '',
  cert_file: '',
  key_file: '',
  server_name: '',
  verify_identity: false,
  crl_file: '',
});

// 中继 ACL 与 OPEN 审计（manage-service#82）：开关关闭时不展示对应面板。
const aclEnabled = ref(false);
const auditEnabled = ref(false);
const aclRules = ref<RelayACLRule[]>([]);
const aclDialogVisible = ref(false);
const aclEditingId = ref(0);
const aclSaving = ref(false);
const aclForm = reactive({
  source_prefix: '',
  target_prefix: '',
  services_text: '',
  action: 'allow',
  enabled: true,
});
const aclActionOptions = [
  { value: 'allow', label: '允许 allow' },
  { value: 'deny', label: '拒绝 deny' },
];
const aclColumns = [
  { colKey: 'source_prefix', title: '来源前缀' },
  { colKey: 'target_prefix', title: '目标前缀' },
  { colKey: 'services', title: '服务' },
  { colKey: 'action', title: '动作', width: 90 },
  { colKey: 'enabled', title: '启用', width: 90 },
  { colKey: 'actions', title: '操作', width: 140 },
];
const auditRows = ref<RelayOpenAuditEvent[]>([]);
const auditTotal = ref(0);
const auditLoading = ref(false);
const auditFilter = reactive({ node_id: '', result: '' });
const auditResultOptions = RELAY_OPEN_RESULTS.map((value) => ({ value, label: value }));
const auditColumns = [
  { colKey: 'observed_at', title: '时间', width: 170 },
  { colKey: 'node_id', title: '节点' },
  { colKey: 'origin', title: '来源' },
  { colKey: 'target', title: '目标' },
  { colKey: 'service', title: '服务', width: 90 },
  { colKey: 'result', title: '结果', width: 100 },
  { colKey: 'bytes', title: '字节', width: 90 },
  { colKey: 'duration_ms', title: '耗时(ms)', width: 100 },
  { colKey: 'trace_id', title: 'trace_id', width: 170 },
];

// 运行态指标轮询（仅当至少一个节点开启 telemetry.enabled 时发起请求；无节点/关闭时零请求）。
const RUNTIME_POLL_MS = 15000;
const runtimeByAgent = ref<Record<number, RelayRuntimeState>>({});
const runtimeLoading = ref(false);
const runtimeError = ref(false);
const runtimeLastAt = ref('');
let runtimeLoadingFlag = false;

// 节点运行详情抽屉
const nodeDetailVisible = ref(false);
const nodeDetailId = ref(0);

interface TaskTrackState {
  taskId: number;
  status: string;
  reason: string;
  updatedAt: number;
}
const taskStates = ref<Record<number, TaskTrackState>>({});
// 任务状态轮询控制器（trackTask）：退出页 / 重新下发时统一停止（issue #23）
const taskPollers = new Map<number, PollingController>();

function stopTaskPoller(nodeId: number) {
  const poller = taskPollers.get(nodeId);
  if (poller) {
    poller.stop();
    poller.dispose();
    taskPollers.delete(nodeId);
  }
}

function emptyForm(): RelayForm {
  return {
    // 未选择用 undefined（EP el-select 把 0 当合法值直接显示 "0"，TDesign 时代显示占位符）
    agent_id: undefined,
    name: '',
    node_id: '',
    enabled: false,
    listen: '',
    links: [],
    expose: [],
    ingress: [],
    limits: { max_streams: 1024, hop_limit: 16, open_timeout_ms: 5000, bandwidth_mbps: 0, idle_timeout_ms: 0 },
    tls: {
      cert_source: 'manual',
      ca_file: '',
      cert_file: '',
      key_file: '',
      server_name: '',
      verify_identity: false,
      crl_file: '',
    },
    telemetry: { enabled: false, push_interval: '60s' },
    ha: { enabled: false, failback: false },
    e2e: { enabled: false, ca_file: '', cert_file: '', key_file: '', server_name: '' },
  };
}
const form = reactive<RelayForm>(emptyForm());

const statusOptions = [
  { value: 'enabled', label: '已启用' },
  { value: 'disabled', label: '未启用' },
  { value: 'running', label: '运行中' },
  { value: 'pending', label: '待下发' },
];

const columns = [
  { colKey: 'name', title: '节点', width: 230 },
  { colKey: 'agent', title: '绑定主机', width: 160 },
  { colKey: 'links', title: '上游链路', width: 220 },
  { colKey: 'expose', title: '暴露服务', width: 150 },
  { colKey: 'status', title: '运行状态', width: 120 },
  { colKey: 'enabled', title: '启用', width: 80 },
  { colKey: 'last_apply', title: '最近下发', width: 220 },
  { colKey: 'action', title: '操作', width: 230 },
];

const projectAgents = computed(() =>
  agents.value.filter((agent) => !projectId.value || agent.project_id === projectId.value),
);

function needsApply(row: RelayNode): boolean {
  if (!row.last_applied_at) return true;
  return Date.parse(row.updated_at) > Date.parse(row.last_applied_at);
}

const filtered = computed(() =>
  rows.value.filter((row) => {
    if (statusFilter.value === 'enabled' && !row.enabled) return false;
    if (statusFilter.value === 'disabled' && row.enabled) return false;
    if (statusFilter.value === 'running' && !row.plugin?.running) return false;
    if (statusFilter.value === 'pending' && !needsApply(row)) return false;
    const kw = keyword.value.trim().toLowerCase();
    if (kw) {
      const text = `${row.name} ${row.node_id} ${row.agent_hostname || ''} ${row.agent_ip || ''}`.toLowerCase();
      if (!text.includes(kw)) return false;
    }
    return true;
  }),
);

const enabledCount = computed(() => rows.value.filter((row) => row.enabled).length);
const runningCount = computed(() => rows.value.filter((row) => row.plugin?.running).length);
const pendingCount = computed(() => rows.value.filter((row) => needsApply(row)).length);

const anyTelemetryEnabled = computed(() => rows.value.some((row) => row.telemetry?.enabled === true));

const topology = computed(() =>
  [...rows.value]
    .sort((a, b) => a.node_id.localeCompare(b.node_id))
    .map((row) => ({
      ...row,
      depth: row.node_id === '/' ? 0 : Math.max(0, row.node_id.split('/').filter(Boolean).length - 1),
      linkText: (row.links || [])
        .map((link) => `${link.dial === 'peer' ? '←' : '→'} ${link.peer_id}`)
        .join('  '),
      hasUpstream: (row.links || []).length > 0,
      runtime: runtimeByAgent.value[row.agent_id],
    })),
);

type TopologyItem = (typeof topology.value)[number];

const nodeDetail = computed(() => {
  const row = rows.value.find((item) => item.id === nodeDetailId.value);
  if (!row) return null;
  return {
    ...row,
    hasUpstream: (row.links || []).length > 0,
    runtime: runtimeByAgent.value[row.agent_id],
  };
});

function linkStateLabel(item: { telemetry?: { enabled?: boolean }; runtime?: RelayRuntimeState; hasUpstream?: boolean }): string {
  if (!item.telemetry?.enabled) return '未开启指标';
  if (!item.runtime?.reported) return '未上报';
  if (!item.hasUpstream) {
    return Number(item.runtime.children || 0) > 0 ? '根节点在线' : '无上下游会话';
  }
  return Number(item.runtime.parentConnected || 0) === 1 ? '上游在线' : '上游断开';
}

function linkStateTheme(item: { telemetry?: { enabled?: boolean }; runtime?: RelayRuntimeState; hasUpstream?: boolean }): 'success' | 'danger' | 'default' {
  if (!item.telemetry?.enabled || !item.runtime?.reported) return 'default';
  if (!item.hasUpstream) return Number(item.runtime.children || 0) > 0 ? 'success' : 'default';
  return Number(item.runtime.parentConnected || 0) === 1 ? 'success' : 'danger';
}

async function loadRelayRuntime(manual = true) {
  if (!projectId.value || !anyTelemetryEnabled.value) return;
  if (runtimeLoadingFlag) return;
  runtimeLoadingFlag = true;
  // 静默轮询不置 loading（issue #25）：只有手动「刷新状态」/首次同步才闪。
  if (manual) runtimeLoading.value = true;
  const to = Math.floor(Date.now() / 1000);
  const from = to - 300;
  try {
    const settled = await Promise.allSettled(
      RELAY_RUNTIME_METRICS.map((metric) =>
        metricApi.query(projectId.value as number, { metric, from, to, limit: 5000 }).then((res) => ({
          metric,
          samples: res.list || [],
        })),
      ),
    );
    const inputs: RelayMetricInput[] = [];
    let rejected = 0;
    settled.forEach((result) => {
      if (result.status === 'fulfilled') inputs.push(result.value);
      else rejected += 1;
    });
    if (!inputs.length) {
      runtimeError.value = true;
      return;
    }
    runtimeError.value = rejected > 0;
    runtimeByAgent.value = summarizeRelayRuntime(inputs);
    runtimeLastAt.value = formatTime(Math.floor(Date.now() / 1000), 'm');
  } catch {
    runtimeError.value = true;
  } finally {
    runtimeLoadingFlag = false;
    runtimeLoading.value = false;
  }
}

// 15s 运行态轮询（issue #25）改 usePolling：in-flight 守卫由 loadRelayRuntime
// 的 runtimeLoadingFlag 兜底，document.hidden 暂停 / 恢复可见补拉 / 卸载清理
// 由 usePolling 统一负责（此前每轮置 loading 闪「刷新状态」按钮）。
const runtimePoller = usePolling(() => loadRelayRuntime(false), { interval: RUNTIME_POLL_MS, immediate: false });

function syncRuntimePolling() {
  if (!projectId.value || !anyTelemetryEnabled.value) {
    runtimePoller.stop();
    runtimeByAgent.value = {};
    runtimeError.value = false;
    runtimeLastAt.value = '';
    return;
  }
  loadRelayRuntime(true);
  runtimePoller.start();
}

function refreshRuntime() {
  loadRelayRuntime(true);
}

function openNodeDetail(item: TopologyItem) {
  nodeDetailId.value = item.id;
  nodeDetailVisible.value = true;
}

function setTaskState(nodeId: number, state: TaskTrackState) {
  taskStates.value = { ...taskStates.value, [nodeId]: state };
}

function trackTask(nodeId: number, taskId: number) {
  stopTaskPoller(nodeId);
  // 2s 轮询任务状态；失败退避重试而非一次失败就放弃跟踪（issue #23），
  // 连续 5 次失败后停止并提示跳转运维任务详情。
  const poller = usePolling(
    async () => {
      const data = await opsApi.get(taskId);
      const task = data.task as OpsTask;
      const status = String(task.status || 'pending').toLowerCase();
      setTaskState(nodeId, { taskId, status, reason: taskFailureReason(task), updatedAt: Date.now() });
      if (!isTerminalTaskStatus(status)) return;
      stopTaskPoller(nodeId);
      if (status === 'success') {
        MessagePlugin.success(`下发完成（任务 #${taskId}）`);
        await load();
      } else {
        MessagePlugin.warning(`下发任务 #${taskId} 未成功：${taskFailureReason(task) || status}`);
      }
    },
    {
      interval: 2000,
      backoffBase: 2000,
      maxFailures: 5,
      onExhausted: () =>
        setTaskState(nodeId, {
          taskId,
          status: 'unknown',
          reason: '任务状态连续查询失败，已停止跟踪，请跳转运维任务详情查看',
          updatedAt: Date.now(),
        }),
    },
  );
  taskPollers.set(nodeId, poller);
  poller.start();
}

function taskStatusLabel(status: string): string {
  switch (status) {
    case 'pending': return '等待执行';
    case 'running': return '执行中';
    case 'success': return '下发成功';
    case 'failed': return '下发失败';
    case 'partial_success': return '部分成功';
    case 'timeout': return '执行超时';
    case 'canceled': return '已取消';
    case 'unknown': return '状态未知';
    default: return status || '未知';
  }
}

function taskStatusTheme(status: string): 'success' | 'warning' | 'danger' | 'primary' | 'default' {
  if (status === 'success') return 'success';
  if (status === 'pending' || status === 'running') return 'primary';
  if (status === 'failed' || status === 'partial_success' || status === 'timeout' || status === 'canceled' || status === 'unknown') return 'danger';
  return 'default';
}

function isFailedTaskStatus(status: string): boolean {
  return ['failed', 'partial_success', 'timeout', 'canceled', 'unknown'].includes(status);
}

function goTaskDetail(row: RelayNode) {
  const taskId = taskStates.value[row.id]?.taskId || row.last_apply_task_id;
  if (!taskId) return;
  router.push({
    path: '/manage/operations',
    query: { project_id: String(projectId.value), task_id: String(taskId) },
  });
}

function pluginStatusLabel(row: RelayNode): string {
  const plugin = row.plugin;
  if (!plugin?.reported) return '未上报';
  if (plugin.running) return '运行中';
  switch (plugin.status) {
    case 'disabled':
      return '已停用';
    case 'failed':
      return '失败';
    case 'crashloop':
      return '崩溃熔断';
    case 'backoff':
      return '重启中';
    default:
      return row.enabled ? '未运行' : '已停用';
  }
}

function pluginStatusTheme(row: RelayNode): string {
  const plugin = row.plugin;
  if (!plugin?.reported) return 'default';
  if (plugin.running) return 'success';
  if (plugin.status === 'failed' || plugin.status === 'crashloop') return 'danger';
  if (plugin.status === 'backoff') return 'warning';
  return 'default';
}

async function loadIngress() {
  if (!projectId.value) return;
  ingressLoading.value = true;
  try {
    const data = await relayApi.getIngress(projectId.value);
    const cfg = data.ingress;
    ingressForm.enabled = cfg.enabled === true;
    ingressForm.node_id = cfg.node_id || '';
    ingressForm.listen = cfg.listen || '';
    ingressForm.links_text = (cfg.links || [])
      .map((link) => [link.peer_id, link.addr, link.dial || 'self'].join(' '))
      .join('\n');
    ingressForm.ca_file = cfg.tls?.ca_file || '';
    ingressForm.cert_file = cfg.tls?.cert_file || '';
    ingressForm.key_file = cfg.tls?.key_file || '';
    ingressForm.server_name = cfg.tls?.server_name || '';
    ingressForm.verify_identity = cfg.tls?.verify_identity === true;
    ingressForm.crl_file = cfg.tls?.crl_file || '';
  } catch (error: any) {
    notifyError(error, '加载内置入口配置失败');
  } finally {
    ingressLoading.value = false;
  }
}

async function submitIngress() {
  if (ingressSaving.value || !projectId.value) return;
  const links = [];
  for (const rawLine of ingressForm.links_text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) {
      MessagePlugin.warning('Links 每行格式：peer_id addr [dial]，如 /chain/a 10.60.226.43:19443 self');
      return;
    }
    links.push({ peer_id: parts[0], addr: parts[1], dial: parts[2] || 'self' });
  }
  ingressSaving.value = true;
  try {
    await relayApi.updateIngress(projectId.value, {
      enabled: ingressForm.enabled,
      node_id: ingressForm.node_id.trim(),
      listen: ingressForm.listen.trim(),
      links,
      tls: {
        ca_file: ingressForm.ca_file.trim(),
        cert_file: ingressForm.cert_file.trim(),
        key_file: ingressForm.key_file.trim(),
        server_name: ingressForm.server_name.trim(),
        verify_identity: ingressForm.verify_identity,
        crl_file: ingressForm.crl_file.trim(),
      },
    });
    MessagePlugin.success('内置入口配置已保存并热生效');
    await loadIngress();
  } catch (error: any) {
    notifyError(error, '保存内置入口配置失败');
  } finally {
    ingressSaving.value = false;
  }
}

async function loadACL() {
  if (!projectId.value) return;
  try {
    const data = await relayApi.listACL(projectId.value);
    aclRules.value = data.list || [];
  } catch (error: any) {
    notifyError(error, '加载 ACL 规则失败');
  }
}

async function loadOpenAudit() {
  if (!projectId.value) return;
  auditLoading.value = true;
  try {
    const data = await relayApi.openAudit(projectId.value, {
      node_id: auditFilter.node_id.trim(),
      result: auditFilter.result,
      page: 1,
      page_size: 50,
    });
    auditRows.value = data.list || [];
    auditTotal.value = data.total || 0;
  } catch (error: any) {
    notifyError(error, '加载 OPEN 审计失败');
  } finally {
    auditLoading.value = false;
  }
}

function openAclCreate() {
  aclEditingId.value = 0;
  Object.assign(aclForm, { source_prefix: '', target_prefix: '', services_text: '', action: 'allow', enabled: true });
  aclDialogVisible.value = true;
}

function openAclEdit(row: RelayACLRule) {
  aclEditingId.value = row.id;
  Object.assign(aclForm, {
    source_prefix: row.source_prefix,
    target_prefix: row.target_prefix,
    services_text: (row.services || []).join(', '),
    action: row.action,
    enabled: row.enabled,
  });
  aclDialogVisible.value = true;
}

async function submitAclRule() {
  if (aclSaving.value) return;
  if (!aclForm.source_prefix.trim() || !aclForm.target_prefix.trim()) {
    MessagePlugin.warning('请填写来源前缀与目标前缀');
    return;
  }
  aclSaving.value = true;
  try {
    const input = {
      source_prefix: aclForm.source_prefix.trim(),
      target_prefix: aclForm.target_prefix.trim(),
      services: aclForm.services_text.split(',').map((item) => item.trim()).filter(Boolean),
      action: aclForm.action,
      enabled: aclForm.enabled,
    };
    if (aclEditingId.value) {
      await relayApi.updateACL(aclEditingId.value, input);
    } else {
      await relayApi.createACL(projectId.value, input);
    }
    MessagePlugin.success('ACL 规则已保存，请对节点重新「下发」生效');
    aclDialogVisible.value = false;
    await loadACL();
  } catch (error: any) {
    notifyError(error, '保存 ACL 规则失败');
  } finally {
    aclSaving.value = false;
  }
}

async function removeAclRule(row: RelayACLRule) {
  try {
    await relayApi.removeACL(row.id);
    MessagePlugin.success('ACL 规则已删除');
    await loadACL();
  } catch (error: any) {
    notifyError(error, '删除 ACL 规则失败');
  }
}

async function loadAgents() {
  try {
    // 服务端分页上限 100（issue #24）：按 100/页循环取全量，不再 page_size:500 静默截断。
    const result = await fetchAllPages((page, pageSize) =>
      manageApi.listAgents({ page, page_size: pageSize }),
    );
    agents.value = result.items;
    if (result.capped) MessagePlugin.warning(`节点超过 ${result.items.length} 台，主机下拉仅显示前 ${result.items.length} 台`);
  } catch (error: any) {
    notifyError(error, '加载主机列表失败');
  }
}

async function load() {
  if (!projectId.value) return;
  loading.value = true;
  try {
    const data = await relayApi.list(projectId.value);
    rows.value = data.list || [];
    certIssuanceEnabled.value = data.cert_issuance_enabled === true;
    aclEnabled.value = data.acl_enabled === true;
    auditEnabled.value = data.audit_enabled === true;
    ingressEnabled.value = data.ingress_enabled === true;
    syncRuntimePolling();
    if (aclEnabled.value) await loadACL();
    if (auditEnabled.value) await loadOpenAudit();
    if (ingressEnabled.value) await loadIngress();
  } catch (error: any) {
    notifyError(error, '加载中继节点失败');
  } finally {
    loading.value = false;
  }
}

function resetForm(row?: RelayNode) {
  if (!row) {
    Object.assign(form, emptyForm());
    // 默认只有一个主机时预选，减少一步操作。
    if (projectAgents.value.length === 1) form.agent_id = projectAgents.value[0].id;
    return;
  }
  Object.assign(form, {
    agent_id: row.agent_id,
    name: row.name,
    node_id: row.node_id,
    enabled: row.enabled,
    listen: row.listen || '',
    links: (row.links || []).map((link) => ({
      peer_id: link.peer_id || '',
      addr: link.addr || '',
      dial: link.dial || 'self',
      priority: Number(link.priority) || 0,
    })),
    expose: (row.expose || []).map((item) => ({
      name: item.name || '',
      addr: item.addr || '',
      allow_from_text: (item.allow_from || []).join(', '),
      e2e: item.e2e === true,
    })),
    ingress: (row.ingress || []).map((item) => ({
      listen: item.listen || '',
      target: item.target || '',
      service: item.service || '',
      e2e: item.e2e === true,
    })),
    limits: {
      max_streams: row.limits?.max_streams || 1024,
      hop_limit: row.limits?.hop_limit || 16,
      open_timeout_ms: row.limits?.open_timeout_ms || 5000,
      bandwidth_mbps: row.limits?.bandwidth_mbps || 0,
      idle_timeout_ms: row.limits?.idle_timeout_ms || 0,
    },
    tls: {
      cert_source: certIssuanceEnabled.value && row.tls?.cert_source === 'control_plane' ? 'control_plane' : 'manual',
      ca_file: row.tls?.ca_file || '',
      cert_file: row.tls?.cert_file || '',
      key_file: row.tls?.key_file || '',
      server_name: row.tls?.server_name || '',
      verify_identity: row.tls?.verify_identity === true,
      crl_file: row.tls?.crl_file || '',
    },
    telemetry: {
      enabled: row.telemetry?.enabled || false,
      push_interval: row.telemetry?.push_interval || '60s',
    },
    ha: {
      enabled: row.ha?.enabled === true,
      failback: row.ha?.failback === true,
    },
    e2e: {
      enabled: row.e2e?.enabled === true,
      ca_file: row.e2e?.tls?.ca_file || '',
      cert_file: row.e2e?.tls?.cert_file || '',
      key_file: row.e2e?.tls?.key_file || '',
      server_name: row.e2e?.tls?.server_name || '',
    },
  });
}

function openCreate() {
  editorId.value = 0;
  certStatus.value = null;
  resetForm();
  editorVisible.value = true;
}

async function loadCertificateStatus(nodeId: number) {
  try {
    const data = await relayApi.certificate(nodeId);
    certStatus.value = data.certificate;
  } catch {
    certStatus.value = null;
  }
}

function onCertSourceChange(value: unknown) {
  if (String(value) === 'control_plane' && editorId.value && certIssuanceEnabled.value) {
    loadCertificateStatus(editorId.value);
    return;
  }
  if (String(value) !== 'control_plane') certStatus.value = null;
}

function issueNodeCertificate(nodeId: number) {
  if (!nodeId) return;
  certLoading.value = true;
  Promise.resolve()
    .then(() => relayApi.issueCertificate(nodeId))
    .then(async (data) => {
      certStatus.value = data.certificate;
      MessagePlugin.success(`已签发并下发（运维任务 #${data.task.id}），正在跟踪执行状态`);
      trackTask(nodeId, data.task.id);
      await load();
    })
    .catch((error: any) => notifyError(error, '签发失败'))
    .finally(() => { certLoading.value = false; });
}

function renewNodeCertificate(nodeId: number) {
  if (!nodeId) return;
  certLoading.value = true;
  Promise.resolve()
    .then(() => relayApi.renewCertificate(nodeId))
    .then(async (data) => {
      certStatus.value = data.certificate;
      MessagePlugin.success(`已续签并下发（运维任务 #${data.task.id}），正在跟踪执行状态`);
      trackTask(nodeId, data.task.id);
      await load();
    })
    .catch((error: any) => notifyError(error, '续签失败'))
    .finally(() => { certLoading.value = false; });
}

function revokeNodeCertificate(nodeId: number) {
  if (!nodeId) return;
  const dialog = DialogPlugin.confirm({
    header: '吊销中继证书',
    body: '吊销后该节点当前证书会立即进入 CRL，后续新握手将被拒绝；如需恢复请重新签发。',
    confirmBtn: { content: '吊销', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      certLoading.value = true;
      try {
        const data = await relayApi.revokeCertificate(nodeId);
        certStatus.value = data.certificate;
        MessagePlugin.success('证书已吊销');
        dialog.destroy();
        await load();
      } catch (error: any) {
        notifyError(error, '吊销失败');
      } finally {
        certLoading.value = false;
      }
    },
    onClose: () => dialog.destroy(),
  });
}

// 主机列表异步加载完成时若新建弹窗仍开着且只有一台候选主机，补上默认绑定。
watch(projectAgents, (list) => {
  if (editorVisible.value && !editorId.value && !form.agent_id && list.length === 1) {
    form.agent_id = list[0].id;
  }
});

function openEdit(row: RelayNode) {
  editorId.value = row.id;
  certStatus.value = null;
  resetForm(row);
  editorVisible.value = true;
  if (certIssuanceEnabled.value && row.tls?.cert_source === 'control_plane') {
    loadCertificateStatus(row.id);
  }
}

function addLink() {
  form.links.push({ peer_id: '', addr: '', dial: 'self', priority: 0 });
}
function addExpose() {
  form.expose.push({ name: '', addr: '', allow_from_text: '', e2e: false });
}
function addIngress() {
  form.ingress.push({ listen: '', target: '', service: '', e2e: false });
}

function buildPayload(): RelayNodeInput {
  const haEnabled = form.ha.enabled;
  const links = form.links
    .filter((item) => item.peer_id.trim() || item.addr.trim())
    .map((item) => ({
      peer_id: item.peer_id.trim(),
      addr: item.addr.trim(),
      dial: item.dial || 'self',
      ...(haEnabled && Number(item.priority) > 0 ? { priority: Number(item.priority) } : {}),
    }));
  const expose = form.expose
    .filter((item) => item.name.trim() || item.addr.trim())
    .map((item) => ({
      name: item.name.trim(),
      addr: item.addr.trim(),
      allow_from: item.allow_from_text
        .split(/[,\s]+/)
        .map((part) => part.trim())
        .filter(Boolean),
      ...(form.e2e.enabled && item.e2e ? { e2e: true } : {}),
    }));
  const ingress = form.ingress
    .filter((item) => item.listen.trim() || item.target.trim() || item.service.trim())
    .map((item) => ({
      listen: item.listen.trim(),
      target: item.target.trim(),
      service: item.service.trim(),
      ...(form.e2e.enabled && item.e2e ? { e2e: true } : {}),
    }));
  const e2eEnabled = form.e2e.enabled;
  const e2e = {
    enabled: e2eEnabled,
    tls: {
      ca_file: e2eEnabled ? form.e2e.ca_file.trim() : '',
      cert_file: e2eEnabled ? form.e2e.cert_file.trim() : '',
      key_file: e2eEnabled ? form.e2e.key_file.trim() : '',
      server_name: e2eEnabled ? form.e2e.server_name.trim() : '',
    },
  };
  return {
    agent_id: form.agent_id,
    name: form.name.trim(),
    node_id: form.node_id.trim(),
    enabled: form.enabled,
    listen: form.listen.trim(),
    links,
    expose,
    ingress,
    limits: {
      max_streams: Number(form.limits.max_streams) || 0,
      hop_limit: Number(form.limits.hop_limit) || 0,
      open_timeout_ms: Number(form.limits.open_timeout_ms) || 0,
      bandwidth_mbps: Number(form.limits.bandwidth_mbps) || 0,
      idle_timeout_ms: Number(form.limits.idle_timeout_ms) || 0,
    },
    tls: {
      cert_source: form.tls.cert_source || 'manual',
      ca_file: form.tls.ca_file.trim(),
      cert_file: form.tls.cert_file.trim(),
      key_file: form.tls.key_file.trim(),
      server_name: form.tls.server_name.trim(),
      verify_identity: Boolean(form.tls.verify_identity),
      crl_file: form.tls.crl_file ? form.tls.crl_file.trim() : '',
    },
    telemetry: {
      enabled: form.telemetry.enabled,
      push_interval: form.telemetry.push_interval.trim() || '60s',
    },
    e2e,
    ha: {
      enabled: haEnabled,
      failback: haEnabled ? Boolean(form.ha.failback) : false,
    },
  };
}

async function submitForm(applyAfter: boolean) {
  if (!form.agent_id) {
    MessagePlugin.warning('请选择绑定主机');
    return;
  }
  if (!form.name.trim()) {
    MessagePlugin.warning('请填写名称');
    return;
  }
  if (!form.node_id.trim()) {
    MessagePlugin.warning('请填写节点前缀 node_id');
    return;
  }
  if (form.e2e.enabled) {
    if (!form.e2e.ca_file.trim() || !form.e2e.cert_file.trim() || !form.e2e.key_file.trim()) {
      MessagePlugin.warning('E2E 开启时需填写内层 CA、证书与私钥文件');
      return;
    }
    if (!form.e2e.server_name.trim()) {
      MessagePlugin.warning('E2E 开启时需填写内层 ServerName');
      return;
    }
  }
  const payload = buildPayload();
  if (payload.enabled && payload.links.length === 0 && payload.expose.length === 0 && payload.ingress.length === 0) {
    MessagePlugin.warning('启用状态至少需要配置一项：上游链路 / 暴露服务 / 入口转发');
    return;
  }
  saving.value = true;
  try {
    const saved = editorId.value
      ? await relayApi.update(editorId.value, payload)
      : await relayApi.create(projectId.value, payload);
    editorVisible.value = false;
    if (applyAfter) {
      const applied = await relayApi.apply(saved.node.id);
      MessagePlugin.success(`已保存并下发（任务 #${applied.task.id}），正在跟踪执行状态`);
      trackTask(saved.node.id, applied.task.id);
    } else {
      MessagePlugin.success('已保存；点击「下发」后写入绑定主机的 relay 插件清单');
    }
    await load();
  } catch (error: any) {
    notifyError(error, applyAfter ? '保存并下发失败' : '保存失败');
  } finally {
    saving.value = false;
  }
}

async function applyNode(row: RelayNode) {
  applyingId.value = row.id;
  try {
    const data = await relayApi.apply(row.id);
    MessagePlugin.success(`已下发（运维任务 #${data.task.id}），正在跟踪执行状态`);
    trackTask(row.id, data.task.id);
    await load();
  } catch (error: any) {
    notifyError(error, '下发失败');
  } finally {
    applyingId.value = 0;
  }
}

function onDelete(row: RelayNode) {
  const dialog = DialogPlugin.confirm({
    header: '删除中继节点',
    body: `确定删除「${row.name}」（${row.node_id}）？仅删除控制台配置，不会停止节点上已安装的 relay 插件。`,
    confirmBtn: { content: '删除', theme: 'danger' },
    cancelBtn: '取消',
    onConfirm: async () => {
      try {
        await relayApi.remove(row.id);
        MessagePlugin.success('中继节点配置已删除');
        dialog.destroy();
        await load();
      } catch (error: any) {
        notifyError(error, '删除失败');
      }
    },
    onClose: () => dialog.destroy(),
  });
}

async function loadLastSuccessfulYaml(row: RelayNode): Promise<string> {
  if (!row.last_apply_task_id || !projectId.value) return '';
  try {
    const detail = await opsApi.get(row.last_apply_task_id);
    if (String(detail.task?.status || '').toLowerCase() === 'success') {
      const config = relayTaskConfig(detail.task);
      if (config) return config;
    }
  } catch {
    // fall through to task list lookup
  }
  try {
    const list = await opsApi.list(projectId.value, {
      page: 1,
      page_size: 50,
      action: 'plugin_action',
      agent_id: row.agent_id,
    });
    return relayTaskConfig(latestSuccessfulRelayTask(list.list || []));
  } catch {
    return '';
  }
}

async function previewYaml(row: RelayNode) {
  yamlTitle.value = row.name;
  yamlText.value = '';
  yamlDiff.value = { status: 'none', lines: [], added: 0, removed: 0 };
  yamlVisible.value = true;
  yamlLoading.value = true;
  try {
    const data = await relayApi.yaml(row.id);
    yamlText.value = data.yaml || '';
    const applied = await loadLastSuccessfulYaml(row);
    yamlDiff.value = summarizeYamlDiff(yamlText.value, applied);
  } catch (error: any) {
    notifyError(error, '加载下发清单失败');
    yamlVisible.value = false;
  } finally {
    yamlLoading.value = false;
  }
}

async function copyYaml() {
  try {
    await navigator.clipboard.writeText(yamlText.value);
    MessagePlugin.success('已复制 YAML');
  } catch {
    MessagePlugin.warning('复制失败，请手动选择文本复制');
  }
}

watch(projectId, (id) => {
  if (id) load();
});

onBeforeUnmount(() => {
  runtimePoller.stop();
  taskPollers.forEach((poller) => {
    poller.stop();
    poller.dispose();
  });
  taskPollers.clear();
});

onMounted(async () => {
  try {
    await bindScope();
    await loadAgents();
    await load();
  } catch (error: any) {
    notifyError(error, '初始化失败');
  }
});
</script>

<style lang="less" scoped>
@import '@/manage/style/page';

.relay-title {
  font-size: 18px;
  font-weight: 600;
}

.relay-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin: 12px 0;
}

.relay-stat {
  padding: 14px 20px;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
}

.relay-stat__label {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.relay-stat__num {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 600;
  color: var(--td-text-color-primary);

  &.ok {
    color: var(--td-success-color);
  }

  &.bad {
    color: var(--td-error-color);
  }
}

.relay-name {
  font-weight: 500;
}

.relay-muted {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}

.relay-pending {
  color: var(--td-warning-color);
  font-size: 12px;
}

.relay-tag {
  margin: 1px 4px 1px 0;
}

.relay-topology {
  margin-top: 16px;
  padding: 14px 18px;
  background: #fafbfc;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
}

.relay-topology__head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}

.relay-topology__title {
  font-weight: 600;
  font-size: 14px;
}

.relay-topology__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
  padding-bottom: 4px;
  font-size: 13px;
}

.relay-topology__icon {
  color: var(--td-brand-color);
}

.relay-topology__node {
  font-weight: 500;
}

.relay-topology__path {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.relay-topology__link {
  margin-left: auto;
  color: var(--td-brand-color);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.relay-section-title {
  margin: 14px 0 8px;
  font-size: 14px;
  font-weight: 600;
}

.relay-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.relay-form-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0 16px;
}

.relay-form-grid--three {
  grid-template-columns: repeat(3, 1fr);
}

.relay-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.relay-empty-row {
  margin-bottom: 8px;
  padding: 8px 12px;
  color: var(--td-text-color-placeholder);
  font-size: 12px;
  background: #f7f8fa;
  border-radius: 4px;
}

.relay-tls-tip {
  margin-top: 4px;
}

.relay-cert-box {
  margin-top: 10px;
  padding: 10px 12px;
  background: #fafbfc;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
}

.relay-cert-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 13px;
}

.relay-cert-line code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.relay-cert-fp {
  word-break: break-all;
}

.relay-cert-hint {
  margin-top: 8px;
}

.relay-yaml {
  max-height: 360px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.5;
  background: #f7f8fa;
  border-radius: 4px;
  white-space: pre;
}

.relay-task-line {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-top: 4px;
}

.relay-task-error {
  max-width: 220px;
  margin: 4px 0;
  color: var(--td-error-color);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.relay-topology__poll {
  margin-left: auto;
}

.relay-topology__detail {
  margin-left: 10px;
  flex-shrink: 0;
}

.relay-runtime-error {
  margin-bottom: 6px;
  color: var(--td-warning-color);
  font-size: 12px;
}

.relay-yaml-section-title {
  margin: 4px 0 8px;
  font-size: 13px;
  font-weight: 600;
}

.relay-yaml-diff-head {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 14px;
}

.relay-diff-box {
  max-height: 260px;
  padding: 8px 0;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.5;
  background: #f7f8fa;
  border-radius: 4px;
}

.relay-diff-line {
  display: flex;
  gap: 8px;
  padding: 0 10px;
  white-space: pre;

  &.is-add {
    color: #1a7f37;
    background: #e6ffec;
  }

  &.is-del {
    color: #cf222e;
    background: #ffebe9;
  }
}

.relay-diff-mark {
  width: 10px;
  flex-shrink: 0;
  user-select: none;
}

.relay-detail-meta {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 12px;
}

.relay-detail-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 12px 0;
}

.relay-detail-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  background: #fafbfc;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;

  strong {
    font-size: 16px;
  }
}

.relay-open-results {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.relay-result-chip {
  padding: 2px 8px;
  color: var(--td-text-color-secondary);
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  background: var(--td-bg-color-component);
  border-radius: 4px;

  &.is-ok {
    color: var(--td-success-color);
    background: var(--td-success-color-light);
  }

  &.is-error {
    color: var(--td-error-color);
    background: var(--td-error-color-light);
  }
}

.relay-detail-time {
  margin-top: 6px;
}

.relay-acl {
  margin-top: 16px;
  padding: 12px 14px;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-component-border);
  border-radius: 8px;
}

.relay-acl__head,
.relay-acl__subhead {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.relay-acl__head {
  justify-content: flex-start;
}

.relay-acl__section {
  margin-top: 12px;
}

.relay-acl__subhead {
  font-weight: 600;
}
</style>
