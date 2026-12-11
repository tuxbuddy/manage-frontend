// 主机列表的查询参数组装：把页面的各筛选控件映射到后端各自的查询维度。
//
// 关键点：设备类型、在线状态、准入状态是三个互相独立的维度。
//   - server_sub_type：设备类型（physical / virtual / unknown）
//   - online_state：设备在线状态（online / offline）
//   - status：准入状态（allowed / blocked）
//   - asset_id：固资编号；keyword：IP / 主机名 / MAC
//
// 此前前端把设备类型塞进 keyword、把在线状态塞进 status：
// keyword 只做主机名模糊匹配 → 永远 0 条；status 只接受 allowed/blocked → 直接 400。
export interface HostListQueryInput {
  page?: number;
  page_size?: number;
  /** 页面上「Agent 状态」下拉的值：online / offline / blocked。 */
  status?: string;
  /** 设备类型：physical / virtual / unknown。 */
  type?: string;
  keyword?: string;
  assetId?: string;
  clusterId?: number;
  osName?: string;
  osKernel?: string;
}

export interface InstanceListQuery {
  page?: number;
  page_size?: number;
  status?: string;
  online_state?: string;
  server_sub_type?: string;
  keyword?: string;
  asset_id?: string;
  cluster_id?: number;
  os_name?: string;
  os_kernel?: string;
}

export function buildInstanceQuery(input: HostListQueryInput): InstanceListQuery {
  const status = (input.status || '').trim();
  const type = (input.type || '').trim();
  const keyword = (input.keyword || '').trim();
  const assetId = (input.assetId || '').trim();
  const osName = (input.osName || '').trim();
  const osKernel = (input.osKernel || '').trim();
  return {
    page: input.page,
    page_size: input.page_size,
    // 已封禁走准入状态维度，在线/离线走在线状态维度，二者不能互相顶替。
    status: status === 'blocked' ? 'blocked' : undefined,
    online_state: status === 'online' || status === 'offline' ? status : undefined,
    server_sub_type: type || undefined,
    keyword: keyword || undefined,
    asset_id: assetId || undefined,
    cluster_id: input.clusterId || undefined,
    os_name: osName || undefined,
    os_kernel: osKernel || undefined,
  };
}
