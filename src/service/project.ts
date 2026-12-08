import { fetchApi } from '@/utils/http';

const PREFIX = '/trpc.ocmanager.footstone.Instance';
const PREFIX_FOOT = '/trpc.ocmanager.footstone.Project';
const CLUSTER_PREFIX = '/trpc.ocmanager.footstone.Cluster';
export default {
  fetchMenusList(params) {
    // 获取当前用户可见的菜单树（menus: 项目菜单, global: 全局顶栏菜单）
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Permission/ListMenus',
      method: 'post',
      params,
      other: { showLoading: false, isBlob: false },
    });
  },
  queryProjectClustersInfo(params) {
    // 获取项目集群列表
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Footstone/ListProjectsAndClusters',
      method: 'post',
      params,
    });
  },
  queryProjectList(params) {
    // 获取项目列表
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Footstone/ListProjects',
      method: 'post',
      params,
    });
  },
  queryProjectDetail(params) {
    // 获取项目详情
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Project/DescribeProject',
      method: 'post',
      params,
    });
  },
  createProjects(params) {
    // 创建项目
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Footstone/CreateProject',
      method: 'post',
      params,
    });
  },
  modifyProjects(params) {
    // 修改项目
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Project/ModifyProjectBasic',
      method: 'post',
      params,
    });
  },
  deleteProject(params) {
    // 删除项目
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Footstone/DeleteProject',
      method: 'post',
      params,
    });
  },
  getClusterInstanceMappingsList(params) {
    // 获取集群-实例映射列表
    return fetchApi({
      url: `${PREFIX}/ListClusterInstanceMappings`,
      method: 'post',
      params,
    });
  },
  getInstanceList(params) {
    // 获取实例列表(数据总览)
    return fetchApi({
      url: `${PREFIX}/ListInstances`,
      method: 'post',
      params,
    });
  },
  exportProjectInstanceList(params) {
    // 导出实例列表(项目)
    return fetchApi({
      url: `${PREFIX}/InstanceExport`,
      method: 'post',
      params,
      other: {
        isBlob: true,
        showLoading: true,
      },
      timeout: 60000,
    });
  },
  getInstanceDetail(params) {
    // 获取实例详情
    return fetchApi({
      url: `${PREFIX}/DescribeInstance`,
      method: 'post',
      params,
    });
  },
  getInstancePackageInfo(params) {
    // 获取实例软件包信息
    return fetchApi({
      url: `${PREFIX}/ListInstancePackages`,
      method: 'post',
      params,
    });
  },
  getInstancePatchInfo(params) {
    // 获取实例软件包信息
    return fetchApi({
      url: `${PREFIX}/ListInstancePatches`,
      method: 'post',
      params,
    });
  },
  createInstance(params) {
    // 创建实例
    return fetchApi({
      url: `${PREFIX}/AddClusterInstanceMapping`,
      method: 'post',
      params,
    });
  },
  deleteInstance(params) {
    // 删除实例
    return fetchApi({
      url: `${PREFIX}/DeleteInstance`,
      method: 'post',
      params,
    });
  },
  getClusterList(params) {
    // 获取集群列表
    return fetchApi({
      url: `${CLUSTER_PREFIX}/ListClusters`,
      method: 'post',
      params,
    });
  },
  createCluster(params) {
    // 创建集群
    return fetchApi({
      url: `${CLUSTER_PREFIX}/CreateCluster`,
      method: 'post',
      params,
    });
  },
  deleteCluster(params) {
    // 删除集群
    return fetchApi({
      url: `${CLUSTER_PREFIX}/DeleteCluster`,
      method: 'post',
      params,
    });
  },
  updateClusterInfo(params) {
    // 修改集群基本信息
    return fetchApi({
      url: `${CLUSTER_PREFIX}/ModifyClusterInfo`,
      method: 'post',
      params,
    });
  },
  // ******************* 数据总览相关接口 ********************/
  fetchListBusinessHierarchy(params) {
    // 获取业务分类
    return fetchApi({
      url: `${PREFIX_FOOT}/ListBusinessHierarchy`,
      method: 'post',
      params,
    });
  },
  getOSNameList(params) {
    // 获取发行版列表数据(实例)
    return fetchApi({
      url: `${PREFIX}/ListOSNames`,
      method: 'post',
      params,
    });
  },
  getListKernelReleases(params) {
    // 获取内核版列表数据(实例)
    return fetchApi({
      url: `${PREFIX}/ListKernelReleases`,
      method: 'post',
      params,
    });
  },
  // 项目总览-实例总览
  fetchOverview(params) {
    return fetchApi({
      url: `${PREFIX}/Overview`,
      method: 'post',
      params,
    });
  },
  // 内核参数
  fetchListInstanceSystemArgs(params) {
    return fetchApi({
      url: `${PREFIX}/ListInstanceSystemArgs`,
      method: 'post',
      params,
    });
  },
  // 项目内IP搜索
  fetchListInstanceIPs(params) {
    return fetchApi({
      url: `${PREFIX}/ListInstanceIPs`,
      method: 'post',
      params,
    });
  },
  // 快速搜索实例
  fetchListQuickSearchInstance(params) {
    return fetchApi({
      url: `${PREFIX}/ListQuickSearchInstance`,
      method: 'post',
      params,
    });
  },
};
