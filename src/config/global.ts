export const prefix = 'tdesign-starter';
export const TOKEN_NAME = 'token';
export const PROJECT_ID = '';
export const PROJECT_LIST = null;
export const REQUEST_HEADER = 'requestHeader';

export const USER_INFO = 'userInfo';

// ******************** select选择器选项 **********************/
// 工单/公告等级选项
export const LEVEL_OPTIONS = [
	{
		label: '致命',
		value: 'CriticalLevel',
	},
	{
		label: '严重',
		value: 'ImportantLevel',
	},
	{
		label: '中危',
		value: 'ModerateLevel',
	},
	{
		label: '低危',
		value: 'LowLevel',
	},
];
export const DOWN_TIME_LEVEL_OPTIONS = [
	{
		label: '致命',
		value: 'Critical',
	},
	{
		label: '严重',
		value: 'Important',
	},
	{
		label: '中危',
		value: 'Moderate',
	},
	{
		label: '低危',
		value: 'Low',
	},
];
export const LEVEL_NUM_OPTIONS = [
	// 商业化使用数字表示风险等级
	{
		label: '致命',
		value: '4',
	},
	{
		label: '严重',
		value: '3',
	},
	{
		label: '中危',
		value: '2',
	},
	{
		label: '低危',
		value: '1',
	},
];
export const HOT_PATCH_STATUS_OPTIONS = [
	{
		label: '创建',
		value: '1',
	},
	{
		label: '构建中',
		value: '2',
	},
	{
		label: '待发布',
		value: '3',
		theme: 'warning',
	},
	{
		label: '发布中',
		value: '4',
		theme: 'primary',
	},
	{
		label: '已发布',
		value: '5',
		theme: 'success',
	},
	{
		label: '失效',
		value: '6',
		theme: 'danger',
	},
	{
		label: '测试中',
		value: '7',
		theme: 'warning',
	},
];
export const HOT_PATCH_BUILD_STATUS_OPTIONS = [
	{
		label: '初始化',
		value: '1',
	},
	{
		label: '构建失败',
		value: '2',
		theme: 'danger',
	},
	{
		label: '构建中',
		value: '3',
	},
	{
		label: '功能测试',
		value: '4',
		theme: 'warning',
	},
	{
		label: '构建成功',
		value: '5',
		theme: 'success',
	},
	{
		label: '功能测试失败',
		value: '6',
		theme: 'danger',
	},
];
export const HOT_PATCH_BUILD_TARGET_OPTIONS = [
	{
		label: 'x86_64',
		value: 'x86_64',
	},
	{
		label: 'aarch64',
		value: 'aarch64',
	},
];
// arch 选项
export const ARCH_OPTIONS = [
	{
		label: 'noarch',
		value: 'noarch',
	},
	{
		label: 'src',
		value: 'src',
	},
	{
		label: 'x86_64',
		value: 'x86_64',
	},
	{
		label: 'aarch64',
		value: 'aarch64',
	},
];
// 工单状态选项
export const STATUS_OPTIONS = [
	{
		label: '待处理',
		value: 1,
	},
	{
		label: '升级中',
		value: 2,
	},
	{
		label: '升级成功',
		value: 3,
	},
	{
		label: '关闭',
		value: 4,
	},
	{
		label: '升级失败',
		value: 5,
	},
	{
		label: '已忽略',
		value: 6,
	},
];
// 实例状态选项
export const INSTANCE_STATUS_OPTIONS = {
	1: {
		label: '初始化',
		color: '#000',
	},
	2: {
		label: '在线',
		color: '#45AC7E',
	},
	3: {
		label: '离线',
		color: '#D54941',
	},
};
// 实例agent安装状态选项
export const INSTANCE_AGENT_STATUS_OPTIONS = {
	1: {
		label: '未安装',
		theme: 'warning',
	},
	2: {
		label: '已安装',
		value: 2,
		theme: 'success',
	},
};
export const INSTANCE_SERVER_TYPE_OPTIONS = {
	1: '物理机',
	2: '虚拟机',
	3: '容器',
};

// 权限类型选项
export const PERMISSIONS_OPTIONS = [
	{
		label: '页面',
		value: 1,
	},
	{
		label: '按钮',
		value: 2,
	},
	{
		label: '接口',
		value: 3,
	},
];
// 热补丁构建状态
export const HOT_PATCH_BUILD_STATUS = {
	create: '创建',
	building: '构建中',
	success: '构建成功',
	build_failed: '构建失败',
};
// 热补丁公告状态
export const HOT_PATCH_ANNOUNCE_STATUS = {
	create: '创建',
	building: '构建中',
	build_failed: '构建失败',
	pending_publish: '待发布',
	publishing: '发布中',
	published: '已发布',
	invalid: '失效',
	testing: '测试中',
};

// ******************** table展示选项 **********************/
export const LEVEL_LIST_MAP = {
	4: { label: '致命', text: '!!!', color: 'd54941', level: 'critical' },
	3: { label: '严重', text: '!!', color: '#ed7b2f', level: 'important' },
	2: { label: '中危', text: '!', color: '#f5b101', level: 'moderate' },
	1: { label: '低危', text: '~', color: '#266fe8', level: 'low' },
};

export const MONITOR_LEVEL_LIST_MAP = {
	L0: { label: 'LO', text: '!!!', color: 'd54941' },
	L1: { label: 'L1', text: '!!', color: '#ed7b2f' },
	L2: { label: 'L2', text: '!', color: '#f5b101' },
	L3: { label: 'L3', text: '~', color: '#266fe8' },
};

export const DOWN_TIME_LEVEL_LIST_MAP = {
	Critical: { label: '致命', text: '!!!', color: 'd54941', level: 'critical' },
	Important: { label: '严重', text: '!!', color: '#ed7b2f', level: 'important' },
	Moderate: { label: '中危', text: '!', color: '#f5b101', level: 'moderate' },
	Low: { label: '低危', text: '~', color: '#266fe8', level: 'low' },
};

export const LEVEL_NUMBER_LIST_MAP = {
	// 商业化使用
	4: { label: '致命', text: '!!!', color: 'd54941', level: 'critical' },
	3: { label: '严重', text: '!!', color: '#ed7b2f', level: 'important' },
	2: { label: '中危', text: '!', color: '#f5b101', level: 'moderate' },
	1: { label: '低危', text: '~', color: '#266fe8', level: 'low' },
	5: { label: '无影响', text: '~', color: '#E8E8E8', level: 'none' }, // 无影响（兼容数据）
	0: { label: '未评级', text: '~', color: '#E8E8E8', level: 'none' }, // 无影响（兼容数据）
};

export const HOT_LEVEL_LIST_MAP = {
	CriticalLevel: { label: '致命', text: '!!!', color: 'd54941', level: 'critical' },
	ImportantLevel: { label: '严重', text: '!!', color: '#ed7b2f', level: 'important' },
	ModerateLevel: { label: '中危', text: '!', color: '#f5b101', level: 'moderate' },
	LowLevel: { label: '低危', text: '~', color: '#266fe8', level: 'low' },
};

export const HOT_LEVEL_CVE_LIST_MAP = {
	critical: { label: '致命', text: '!!!', color: 'd54941', level: 'critical' },
	high: { label: '严重', text: '!!', color: '#ed7b2f', level: 'important' },
	medium: { label: '中危', text: '!', color: '#f5b101', level: 'moderate' },
	low: { label: '低危', text: '~', color: '#266fe8', level: 'low' },
	none: { label: '无影响', text: '', color: '', level: 'none' },
};

export const EVENT_LEVEL_LIST_MAP = {
	FATAL: { label: '极其严重', text: '!!!', color: '#d54941', level: 'critical' },
	SERIOUS: { label: '一般严重', text: '!!', color: '#ed7b2f', level: 'important' },
	LOWRISK: { label: '低危', text: '!', color: '#f5b101', level: 'moderate' },
	INFO: { label: '可忽略', text: '～', color: '', level: 'none' },
};

export const ORDER_STATUS_LIST_MAP = {
	1: { label: '待处理' },
	2: { label: '升级中', theme: 'danger' },
	3: { label: '升级成功', theme: 'success' },
	4: { label: '关闭', theme: 'warning' },
	5: { label: '升级失败', theme: 'warning' },
	6: { label: '已忽略', theme: 'warning' },
};

// 宕机分析状态
export const DOWNTIME_STATUS_LIST_MAP = {
	success: { label: '成功', theme: 'success' },
	fail: { label: '失败', theme: 'warning' },
	unknown: { label: '未知问题', theme: 'danger' },
	incomplete: { label: '不完整', theme: 'warning' },
};

// 宕机分析状态选项
export const DOWNTIME_STATUS_LIST_OPTIONS = [
	{
		label: '成功',
		value: 'success',
	},
	{
		label: '失败',
		value: 'fail',
	},
	{
		label: '未知问题',
		value: 'unknown',
	},
];

// 宕机分析项目总览饼图颜色
export const DOWNTIME_PIE_COLORS = [
	'#007BFF',
	'#28A745',
	'#17A2B8',
	'#FFC107',
	'#DC3545',
	'#6C757D',
	'#343A40',
	'#808000',
	'#FFE4E1',
	'#8B008B',
	'#F28500',
];

// 集群配置同步状态
export const CLUSTER_STATUS_LIST_MAP = {
	1: { label: '初始化', theme: 'default' },
	2: { label: '同步中', theme: 'warning' },
	3: { label: '同步完成', theme: 'success' },
	4: { label: '同步失败', theme: 'error' },
};
// 热补丁cve状态
export const HOT_PATCH_CVE_STATUS = {
	analyzing: '待评估',
	reviewing: '待审核',
	not_affected: '不影响',
	wont_fix: '不修复',
	fixing: '修复中',
	out_of_support: '不支持',
	to_be_published: '待发布',
	published: '已发布',
	hung_up: '已挂起',
	not_exist: '不包含',
	fix_check: '审核通过',
	rejected: '已废弃',
};

// 模型训练状态
export const AI_TRAINING_STATUS_OPTIONS = [
	{ label: '等待中', value: 'waiting', theme: 'primary' },
	{ label: '初始化中', value: 'initializing', theme: 'warning' },
	{ label: '训练中', value: 'running', theme: 'primary' },
	{ label: '终止中', value: 'terminating', theme: 'primary' },
	{ label: '保存中', value: 'saving', theme: 'primary' },
	{ label: '已终止', value: 'terminate', theme: 'danger' },
	{ label: '已完成', value: 'finish', theme: 'success' },
];

export const MIGRATION_STATUS_LIST = [
	{
		label: '升级前检查',
		value: 'precheck',
	},
	{
		label: '备份',
		value: 'backup',
	},
	{
		label: '升级',
		value: 'upgrade',
	},
	{
		label: '升级后检查',
		value: 'postcheck',
	},
	{
		label: '完成',
		value: 'completed',
	},
];
export const MIGRATION_STATUS_OPTIONS = {
	0: { label: '正常', theme: 'success' },
	5: { label: '异常（未安装）', theme: 'danger' },
	3: { label: '异常', theme: 'danger' },
	4: { label: '未安装', theme: 'default' },
};
export const MIGRATION_DOWN_STATUS_OPTIONS = {
	0: { label: '初始化状态，等待下发', theme: 'success' },
	1: { label: '下发中', theme: 'danger' },
	2: { label: '下发失败', theme: 'danger' },
	3: { label: '下发超时', theme: 'default' },
	4: { label: '下发成功，等待执行', theme: 'success' },
	5: { label: '执行失败', theme: 'danger' },
	6: { label: '执行中', theme: 'danger' },
	7: { label: '执行成功', theme: 'default' },
	8: { label: '机器不在任务发布列表', theme: 'success' },
	9: { label: '机器已被加白', theme: 'danger' },
	10: { label: '执行超时', theme: 'danger' },
};
export const MIGRATION_UPDATE_OPTIONS = {
	info: { label: '通知', theme: 'success' },
	low: { label: '低', theme: 'primary' },
	medium: { label: '中', theme: 'warning' },
	high: { label: '高', theme: 'danger' },
};
export const YUM_TASK_STATUS_MAP = [
	{ label: '进行中', value: 2, theme: 'primary' },
	{ label: '成功', value: 1, theme: 'success' },
	{ label: '失败', value: 3, theme: 'danger' },
];
export const YUM_REPO_LIST = [
	{ label: 'TencentOS Server V2', value: 1, docMapping: 'ts-v2', size: '295G' },
	{ label: 'TencentOS Server V3.1', value: 2, docMapping: 'ts-v3.1', size: '718G' },
	{ label: 'TencentoS Server V3.3', value: 3, docMapping: 'ts-v3.3', size: '538G' },
	{ label: 'TencentoS Server V4', value: 4, docMapping: 'ts-v4', size: '314G' },
	{ label: 'EPEL 源（扩展包）', value: 5, docMapping: 'epel', size: '375G' },
	{ label: 'Docker-CE 源（容器引擎）', value: 7, docMapping: 'docker-ce', size: '1.2TB' },
	{ label: 'EPOL 源（企业Linux扩展包）', value: 6, docMapping: 'epol', size: '131G' },
];

export const YUM_REPO_TABS = [
	{ key: 'TS2', label: 'TS2', repoValues: [1, 5, 7] }, // TencentOS Server V2, EPEL, Docker-CE
	{ key: 'TS3.1', label: 'TS3.1', repoValues: [2, 5, 7] }, // TencentOS Server V3.1, EPEL, Docker-CE
	{ key: 'TS3.3', label: 'TS3.3', repoValues: [3, 5, 7] }, // TencentOS Server V3.3, EPEL, Docker-CE
	{ key: 'TS4', label: 'TS4', repoValues: [4, 6] }, // TencentOS Server V4, EPOL
];

export const YUM_TEST_METRIC_LIST = [
	{ value: 'network_ok', label: '网络连通性' },
	{ value: 'rsync_upstream_ok', label: '同步网络连通性' },
	{ value: 'ssh_ok', label: 'SSH认证' },
	{ value: 'storage_ok', label: '存储空间检查' },
	{ value: 'dir_permission_ok', label: '目录权限验证' },
];
export const AGENT_INSTALL_STATUS_MAP = [
	{ label: '进行中', value: 2, theme: 'warning' },
	{ label: '排队中', value: 4, theme: 'primary' },
	{ label: '成功', value: 1, theme: 'success' },
	{ label: '失败', value: 3, theme: 'danger' },
];
export const WEEKS_DAYS_OPTIONS = [
	{ label: '周日', value: 7 },
	{ label: '周一', value: 1 },
	{ label: '周二', value: 2 },
	{ label: '周三', value: 3 },
	{ label: '周四', value: 4 },
	{ label: '周五', value: 5 },
	{ label: '周六', value: 6 },
];

// ******************** 全局术语配置 **********************/
// 全局术语变量配置，可在页面中统一使用
export const GLOBAL_TERMS = {
	// 实例 -> 主机（可配置）
	INSTANCE: '主机',
	// 项目 -> 部门（可配置）
	PROJECT: '部门',
	// 集群 -> 环境（可配置）
	CLUSTER: '环境',
	// 风险工单 -> 漏洞管理（可配置）
	RISK_WORK_ORDER: '漏洞管理',
	SUB_RISK_WORK_ORDER: '漏洞库管理',
	// 工单列表 -> 漏洞列表（可配置）
	WORK_ORDER_LIST: '漏洞列表',
	// YUM 源管理
	YUM_SOURCE: 'YUM源管理',
	// Agent管理
	AGENT_MANGE: 'Agent管理',
};
/**
 * IK49NV: 前端 AES 加密密钥原硬编码为 '旧系统'，暴露在浏览器源码中，
 * 任何用户均可查看，加密形同虚设。
 *
 * 修复：密钥改为通过 Vite 构建时环境变量 VITE_ENCRYPTION_KEY 注入，
 * 不再硬编码在源码中。同时增加强度校验：密钥长度不少于 16 字符，
 * 且不得为已知的弱值。校验失败时抛出异常（fail-fast），避免静默
 * 使用弱密钥。
 *
 * 部署方应在 .env.production（或对应环境文件）中设置
 * VITE_ENCRYPTION_KEY 为一个高强度随机字符串（建议 32+ 字符）。
 */
const WEAK_KNOWN_KEYS = new Set(['旧系统', '', 'secret', 'key', 'password', 'aes-key']);

let _cachedEncryptionKey: string | null = null;

export function getEncryptionKey(): string {
	if (_cachedEncryptionKey !== null) return _cachedEncryptionKey;

	const key = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_ENCRYPTION_KEY) ?? '';

	if (key.length < 16) {
		throw new Error(
			'ENCRYPTION_KEY 未配置或长度不足 16 字符，请在环境变量 VITE_ENCRYPTION_KEY 中设置高强度密钥',
		);
	}
	if (WEAK_KNOWN_KEYS.has(key.toLowerCase())) {
		throw new Error('ENCRYPTION_KEY 配置为已知弱值，请更换为高强度随机密钥');
	}

	_cachedEncryptionKey = key;
	return key;
}
