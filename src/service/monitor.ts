import { fetchApi } from '@/utils/http';

const PREFIX = '/trpc.ocmanager.sysdiagnose.Project';

export default {
  // 获取公共命令
  fetchListGlobalCmds(params) {
    return fetchApi({
      url: `${PREFIX}/ListGlobalCmds`,
      method: 'post',
      params,
    });
  },
  // 获取公共命令types
  fetchListCmdTypes(params) {
    return fetchApi({
      url: `${PREFIX}/ListCmdTypes`,
      method: 'post',
      params,
    });
  },
  // 获取命令详情
  fetchDescribeCmd(params) {
    return fetchApi({
      url: `${PREFIX}/DescribeCmd`,
      method: 'post',
      params,
    });
  },
  // 获取最终命令
  buildActionCmd(params) {
    return fetchApi({
      url: `${PREFIX}/BuildActionCmd`,
      method: 'post',
      params,
    });
  },
  DoActions(params) {
    // 批量执行
    return fetchApi({
      url: `${PREFIX}/Actions`,
      method: 'post',
      params,
    });
  },
  // 主机操作记录
  fetchListActions(params) {
    return fetchApi({
      url: `${PREFIX}/ListActions`,
      method: 'post',
      params,
    });
  },
  // 主机操作详情
  fetchDescribeAction(params) {
    return fetchApi({
      url: `${PREFIX}/DescribeAction`,
      method: 'post',
      params,
    });
  },
  fetchListCustomCmds(params) {
    // 获取自定义命令列表
    return fetchApi({
      url: `${PREFIX}/ListCustomCmds`,
      method: 'post',
      params,
    });
  },
  createCustomCmd(params) {
    // 创建自定义命令
    return fetchApi({
      url: `${PREFIX}/AddCustomCmd`,
      method: 'post',
      params,
    });
  },
  updateCustomCmd(params) {
    // 编辑自定义命令
    return fetchApi({
      url: `${PREFIX}/UpdateCustomCmd`,
      method: 'post',
      params,
    });
  },
  deleteCustomCmd(params) {
    // 删除自定义命令
    return fetchApi({
      url: `${PREFIX}/DeleteCustomCmd`,
      method: 'post',
      params,
    });
  },
};
