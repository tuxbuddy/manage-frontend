import { createRouter, createWebHashHistory } from 'vue-router';

// 存放动态路由
// 旧控制面页面已全部下线；保留空数组兼容权限 store 的调用方。
export const asyncRouterList = [];

// 旧仓库子页面统一收敛到仓库运维页，并保留 project_id/repository_id。
function toRepoOps(to) {
  const query = {};
  if (to.query.project_id) query.project_id = to.query.project_id;
  if (to.query.repository_id) query.repository_id = to.query.repository_id;
  return { path: '/manage/repository-ops', query };
}

// 存放固定的路由
const defaultRouterList = [
  {
    path: '/home',
    redirect: '/manage/projects',
  },
  // manage-service 独立控制台：与旧控制面的登录/菜单体系隔离
  {
    path: '/manage/login',
    name: 'ManageLogin',
    meta: { title: '登录' },
    component: () => import('@/pages/manage/Login.vue'),
  },
  {
    path: '/manage',
    component: () => import('@/pages/manage/ManageLayout.vue'),
    redirect: '/manage/dashboard',
    children: [
      {
        path: 'dashboard',
        name: 'ManageDashboard',
        meta: { title: '总览' },
        component: () => import('@/pages/manage/Dashboard.vue'),
      },
      {
        path: 'instances',
        name: 'ManageInstances',
        meta: { title: '实例' },
        component: () => import('@/pages/manage/Instances.vue'),
      },
      {
        path: 'clusters',
        name: 'ManageClusters',
        meta: { title: '集群' },
        component: () => import('@/pages/manage/Clusters.vue'),
      },
      {
        path: 'instances/by-ip/:ip',
        name: 'ManageInstanceByIP',
        meta: { title: '实例详情' },
        component: () => import('@/pages/manage/IpDetail.vue'),
      },
      {
        path: 'instances/:id',
        name: 'ManageInstanceDetail',
        meta: { title: '实例详情' },
        component: () => import('@/pages/manage/InstanceDetail.vue'),
      },
      {
        path: 'plugins',
        name: 'ManagePlugins',
        meta: { title: '插件' },
        component: () => import('@/pages/manage/Plugins.vue'),
      },
      {
        path: 'monitoring',
        name: 'ManageMonitoring',
        meta: { title: '监控' },
        component: () => import('@/pages/manage/Monitoring.vue'),
      },
      {
        path: 'operations',
        name: 'ManageOperations',
        meta: { title: '运维任务' },
        component: () => import('@/pages/manage/Operations.vue'),
      },
      {
        path: 'artifacts',
        name: 'ManageArtifacts',
        meta: { title: '物料' },
        component: () => import('@/pages/manage/Artifacts.vue'),
      },
      {
        path: 'organization',
        name: 'ManageOrganization',
        meta: { title: '组织' },
        component: () => import('@/pages/manage/Organization.vue'),
      },
      {
        path: 'audit',
        name: 'ManageAudit',
        meta: { title: '操作记录' },
        component: () => import('@/pages/manage/Audit.vue'),
      },
      {
        path: 'projects',
        name: 'ManageProjects',
        meta: { title: '项目' },
        component: () => import('@/pages/manage/Projects.vue'),
      },
      {
        path: 'projects/:id',
        name: 'ManageProjectDetail',
        meta: { title: '项目详情' },
        component: () => import('@/pages/manage/ProjectDetail.vue'),
      },
      {
        path: 'agents',
        name: 'ManageAgents',
        meta: { title: '节点' },
        component: () => import('@/pages/manage/Agents.vue'),
      },
      {
        path: 'repositories',
        name: 'ManageRepositories',
        meta: { title: '仓库' },
        component: () => import('@/pages/manage/Repositories.vue'),
      },
      {
        path: 'repository-ops',
        name: 'ManageRepositoryOps',
        meta: { title: '仓库运维' },
        component: () => import('@/pages/manage/RepositoryOps.vue'),
      },
      {
        path: 'ai',
        name: 'ManageAI',
        meta: { title: 'AI' },
        component: () => import('@/pages/manage/AI.vue'),
      },
      {
        path: 'commands',
        name: 'ManageCommands',
        meta: { title: '命令助手' },
        component: () => import('@/pages/manage/Commands.vue'),
      },
      {
        path: 'users',
        name: 'ManageUsers',
        meta: { title: '用户' },
        component: () => import('@/pages/manage/Users.vue'),
      },
    ],
  },
  {
    path: '/manage/403',
    name: 'ManageForbidden',
    meta: { title: '403' },
    component: () => import('@/pages/manage/Forbidden.vue'),
  },
  // 旧控制面入口迁移：全部主入口/详情页都改走新控制台，不再依赖旧 tRPC 后端。
  { path: '/login', redirect: '/manage/login' },
  { path: '/instance', redirect: '/manage/instances' },
  { path: '/instance/instanceDetail/:pathMatch(.*)*', redirect: '/manage/instances' },
  { path: '/monitor', redirect: '/manage/monitoring' },
  { path: '/monitor/commandHelper/log', redirect: '/manage/commands' },
  { path: '/repository', redirect: toRepoOps },
  { path: '/repository/detail', redirect: toRepoOps },
  { path: '/ai/chat', redirect: '/manage/ai' },
  { path: '/permission/reset-password', redirect: '/manage/users' },
  {
    path: '/setting/project',
    redirect: (to) => (to.query.project_id ? `/manage/projects/${to.query.project_id}` : '/manage/projects'),
  },
  {
    path: '/ipDetail',
    redirect: (to) => (to.query.ip ? `/manage/instances/by-ip/${to.query.ip}` : '/manage/instances'),
  },
  {
    path: '/ipDetailLog',
    redirect: (to) => (to.query.ip ? `/manage/instances/by-ip/${to.query.ip}` : '/manage/operations'),
  },
  {
    path: '/ipDetailCommandLog',
    redirect: (to) => (to.query.ip ? `/manage/instances/by-ip/${to.query.ip}` : '/manage/commands'),
  },
  // 旧控制面入口迁移：等价页面直接跳到新控制台；旧详情页/兼容模式仍可访问。
  { path: '/instance/instance', redirect: '/manage/instances' },
  { path: '/instance/cluster', redirect: '/manage/clusters' },
  { path: '/monitor/commandHelper', redirect: '/manage/commands' },
  { path: '/repository/list', redirect: toRepoOps },
  { path: '/repository/tasks', redirect: toRepoOps },
  { path: '/repository/nodes', redirect: toRepoOps },
  { path: '/repository/sources', redirect: toRepoOps },
  { path: '/permission/operation-log', redirect: '/manage/audit' },
  { path: '/permission', redirect: '/manage/audit' },
  { path: '/osportrait/overview', redirect: '/manage/monitoring' },
  { path: '/overview/dashboard', redirect: '/manage/dashboard' },
  { path: '/result', redirect: '/manage/projects' },
  {
    path: '/',
    redirect: '/manage/projects',
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
  ...asyncRouterList,
];

const router = createRouter({
  history: createWebHashHistory(),
  routes: defaultRouterList,
  scrollBehavior() {
    return {
      el: '#app',
      top: 0,
      behavior: 'smooth',
    };
  },
});

export function resetRouter() {
  const newRouter = createRouter();
  router.matcher = newRouter.matcher; // reset router
}

export default router;
