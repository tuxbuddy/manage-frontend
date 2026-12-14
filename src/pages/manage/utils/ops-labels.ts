/**
 * 运维任务的展示用标签。
 *
 * 后端 task.action 与 summary 都是英文机器值（summary 形如 "restart to 2 agents"），
 * 直接渲染会让中文控制台出现半截英文；这里统一做展示层本地化，
 * 历史任务也一并受益（不改库存数据）。
 */

/** 8 种运维动作的中文名（含旧控制面未暴露的 file_pull / plugin_action）。 */
export const ACTION_LABEL: Record<string, string> = {
  upgrade: '升级',
  config_push: '配置下发',
  config_fetch: '配置回取',
  restart: '重启',
  run_artifact: '物料执行',
  package_install: '包安装',
  file_pull: '文件拉取',
  plugin_action: '插件操作',
};

/** 动作展示：优先中文名，未知动作回落到原始 code。 */
export function actionLabel(action?: string | null): string {
  const code = (action || '').trim();
  if (!code) return '-';
  const label = ACTION_LABEL[code];
  return label ? `${label}（${code}）` : code;
}

/**
 * 摘要展示：把后端的 "restart to 2 agents" 换成「N 台主机」。
 *
 * 后端 summary 是入库快照，历史任务不会因改动而变，所以在展示层解析；
 * 解析不出来时原样展示，避免丢信息。
 */
export function summaryLabel(summary?: string | null): string {
  const text = (summary || '').trim();
  if (!text) return '-';
  const matched = text.match(/^(\S+)\s+to\s+(\d+)\s+agents?$/i);
  if (!matched) return text;
  const label = ACTION_LABEL[matched[1]] || matched[1];
  return `${label} → ${matched[2]} 台主机`;
}

/** 目标/任务状态中文名（含 target 的 sent / timeout / canceled）。 */
export const STATUS_LABEL: Record<string, string> = {
  pending: '等待执行',
  running: '执行中',
  sent: '已下发',
  success: '已完成',
  partial_success: '部分成功',
  failed: '失败',
  timeout: '超时',
  canceled: '已取消',
  // unknown 是「待对账终态」：控制面失去回执，节点可能已执行（manage-service#3）。
  // 不翻成「未知」会跟「状态未知」混为一谈，这里明确要人去对账。
  unknown: '结果未知',
  // denied 是节点本地策略/特权面白名单拒绝执行（manage-agent#29）。
  denied: '被节点拒绝',
};

export function statusLabel(status?: string | null): string {
  const code = (status || '').trim();
  if (!code) return '-';
  return STATUS_LABEL[code] || code;
}

/** 已知失败原因的中英文对照：节点侧文案是英文，这里翻成可操作的中文。 */
const REASON_LABEL: Record<string, string> = {
  'config_fetch requires paths': '任务缺少 paths：配置回取要指定要取的文件列表',
  'config_push requires files': '任务缺少 files：配置下发要指定文件与内容',
  'plugin_action requires action': '插件操作缺少 action',
  'plugin_action requires plugin': '插件操作缺少插件名（plugin）',
  'plugin manager is not available (no plugin config directory)': '节点上没有插件目录，插件管理不可用',
  'invalid file_pull payload (local_path required)': '文件拉取缺少 local_path',
  'timed out waiting for an agent to pick up the command':
    '等待超时：节点未在有效期内领取命令（节点可能离线，或未开启 control_plane.execute_commands）',
  'execution timed out (agent did not report a result)': '执行超时：节点已领取但未在超时内回传结果',
};

const DISABLED_PATTERN = /^(\S+) is disabled by control_plane\.([A-Za-z0-9_]+)$/;
const UNSUPPORTED_PATTERN = /^unsupported action: (.+)$/;

// 节点侧拒绝执行的结构化原因（manage-agent#29）：DENIED_BY_<面>: <详情>。
// 特权执行面（command_host_root 生效时）永远不放行 shell 拼接形态，所以
// 「命令里带 $() / ; / |」这类拒绝会反复出现，必须给出可行动的结论。
const DENIED_PATTERN = /^DENIED_BY_(HOST_WHITELIST|LOCAL_POLICY):\s*(.*)$/i;

/**
 * 拒绝执行原因的中文说明；不是 DENIED_BY_* 形态时返回空串（调用方回落原样展示）。
 * 节点拒绝 = 命令根本没跑，跟「执行失败」「结果未知」是三种不同的事。
 */
export function deniedByPolicyLabel(message?: string | null): string {
  const matched = (message || '').trim().match(DENIED_PATTERN);
  if (!matched) return '';
  const plane = matched[1].toUpperCase() === 'HOST_WHITELIST' ? '节点特权执行面白名单' : '节点本地策略';
  const detail = matched[2].trim() || '未给出原因';
  return `${plane}拒绝执行：${detail}（命令没有执行，改命令形态或策略后再下发）`;
}

/**
 * 失败原因展示：中文原样返回；已知英文原因翻成「原因 + 该怎么办」；
 * 其余英文原样保留，宁可露出原文也不隐藏信息。
 */
export function failureReason(message?: string | null): string {
  const text = (message || '').trim();
  if (!text) return '';
  if (REASON_LABEL[text]) return REASON_LABEL[text];
  const denied = deniedByPolicyLabel(text);
  if (denied) return denied;
  const disabled = text.match(DISABLED_PATTERN);
  if (disabled) {
    const name = ACTION_LABEL[disabled[1]] || disabled[1];
    return `${name}被节点开关禁用（control_plane.${disabled[2]}=false）`;
  }
  const unsupported = text.match(UNSUPPORTED_PATTERN);
  if (unsupported) return `节点不支持该动作：${unsupported[1]}`;
  return text;
}

/* ==================== 审计（操作记录） ==================== */

/** 审计动作类型：与页面筛选下拉的口径保持一致（写操作 / 浏览）。 */
const AUDIT_ACTION_LABEL: Record<string, string> = {
  write: '写操作',
  browse: '浏览',
  read: '读取',
};

/** 审计动作中文名；未知动作原样返回，不丢信息。 */
export function auditActionLabel(action?: string | null): string {
  const code = (action || '').trim();
  if (!code) return '-';
  return AUDIT_ACTION_LABEL[code] || code;
}

/* ==================== 主机清单（主机详情「主机信息」页签） ==================== */

/**
 * 网卡链路状态：agent 上报 up / down。
 * 中文控制台里直接渲染 up 会让人误以为是未翻译的 bug，这里统一成中文。
 */
export function nicStateLabel(state?: string | null): string {
  const code = (state || '').trim().toLowerCase();
  if (!code) return '-';
  if (code === 'up') return '已连接';
  if (code === 'down') return '已断开';
  if (code === 'unknown') return '未知';
  return code;
}

/** 内核模块状态（modinfo 的 status 字段）。 */
export function moduleStatusLabel(status?: string | null): string {
  const code = (status || '').trim().toLowerCase();
  if (!code) return '-';
  if (code === 'installed') return '已安装';
  if (code === 'builtin') return '内置模块';
  if (code === 'live') return '已加载';
  return code;
}

/** PCI 设备类别（lspci 的 class 名称，如 Bridge / Ethernet controller）。 */
const PCI_CLASS_LABEL: Record<string, string> = {
  bridge: '网桥',
  ethernet: '以太网卡',
  network: '网络设备',
  display: '显示设备',
  multimedia: '多媒体设备',
  audio: '音频设备',
  usb: 'USB 设备',
  storage: '存储控制器',
  raid: '磁盘阵列',
  memory: '内存控制器',
  processor: '处理器',
  communication: '通信控制器',
  system: '系统设备',
  unknown: '未知设备',
};

/**
 * PCI 设备类别展示：命中映射时给「中文（原文）」，保留原文便于排查硬件。
 * 没命中就原样返回，不隐藏信息。
 */
export function pciDeviceClassLabel(type?: string | null): string {
  const raw = (type || '').trim();
  if (!raw) return '-';
  const head = raw.split(/[\s,]/)[0].toLowerCase();
  const label = PCI_CLASS_LABEL[head];
  return label ? `${label}（${raw}）` : raw;
}

/**
 * 插件最近一次运行结果：节点侧写的是英文（exit status 1 / exited normally）。
 * 这里翻成中文，但保留退出码数字；认不出来的原文照旧展示。
 */
export function pluginResultLabel(message?: string | null): string {
  const text = (message || '').trim();
  if (!text) return '-';
  const exit = text.match(/^exit status\s+(\d+)$/i);
  if (exit) return `退出码 ${exit[1]}`;
  const signal = text.match(/^signal:\s*(.+)$/i);
  if (signal) return `被信号终止（${signal[1]}）`;
  const lower = text.toLowerCase();
  if (lower === 'exited normally' || lower === 'exit 0') return '正常退出';
  if (lower === 'killed') return '进程被终止';
  if (lower === 'timeout' || lower === 'timed out') return '执行超时';
  if (lower === 'started' || lower === 'running') return '执行中';
  return text;
}
