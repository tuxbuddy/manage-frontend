// 默认展示字段 固资、ip、业务模块、运营产品、发行版、内核版本
export const DEFAULT_COLUMNS = [
  'asset_id',
  'ip',
  'business',
  'os_name',
  'os_kernel',
  'status',
  'agent_version',
  'cluster_id',
  'op',
];
// 动态字段
// 是否安装agent（agent，1：未安装；2：安装）、agent版本（agent_version）、agent状态
export const DYNAMIC_COLUMNS = ['server_sub_type', 'agent'];
