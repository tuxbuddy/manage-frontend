import { createRouter, createWebHashHistory } from 'vue-router';
import baseRouters from './modules/base';
import { GLOBAL_TERMS } from '@/config/global';

// 存放动态路由
export const asyncRouterList = [...baseRouters];

// 存放固定的路由
const defaultRouterList = [
  {
    path: '/login',
    name: 'login',
    meta: { title: '登录' },
    component: () => import('@/pages/login/index.vue'),
  },
  {
    path: '/ipDetail',
    name: 'IpDetail',
    meta: { title: `${GLOBAL_TERMS.INSTANCE}详情`, permissionPath: '/instance/instance' },
    component: () => import('@/pages/project/ipDetail.vue'),
  },
  {
    path: '/ipDetailLog',
    name: 'IpDetailLog',
    meta: { title: '任务详情', permissionPath: '/instance/instance' },
    component: () => import('@/pages/project/ipDetailLog.vue'),
  },
  {
    path: '/ipDetailCommandLog',
    name: 'IpDetailCommandLog',
    meta: { title: '命令助手-任务详情', permissionPath: '/monitor/commandHelper' },
    component: () => import('@/pages/project/ipDetailCommandLog.vue'),
  },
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
  // 旧控制面入口迁移：全部主入口/详情页都改走新控制台，不再依赖旧 tRPC 后端。
  { path: '/login', redirect: '/manage/login' },
  { path: '/instance', redirect: '/manage/instances' },
  { path: '/instance/instanceDetail/:pathMatch(.*)*', redirect: '/manage/instances' },
  { path: '/monitor', redirect: '/manage/commands' },
  { path: '/monitor/commandHelper/log', redirect: '/manage/commands' },
  { path: '/repository', redirect: '/manage/repository-ops' },
  { path: '/repository/detail', redirect: '/manage/repository-ops' },
  { path: '/ai/chat', redirect: '/manage/ai' },
  { path: '/permission/reset-password', redirect: '/manage/projects' },
  { path: '/setting/project', redirect: '/manage/projects' },
  { path: '/ipDetail', redirect: '/manage/instances' },
  { path: '/ipDetailLog', redirect: '/manage/operations' },
  { path: '/ipDetailCommandLog', redirect: '/manage/commands' },
  // 旧控制面入口迁移：等价页面直接跳到新控制台；旧详情页/兼容模式仍可访问。
  { path: '/instance/instance', redirect: '/manage/instances' },
  { path: '/instance/cluster', redirect: '/manage/instances' },
  { path: '/monitor/commandHelper', redirect: '/manage/commands' },
  { path: '/repository/list', redirect: '/manage/repository-ops' },
  { path: '/repository/tasks', redirect: '/manage/repository-ops' },
  { path: '/repository/nodes', redirect: '/manage/repository-ops' },
  { path: '/repository/sources', redirect: '/manage/repository-ops' },
  { path: '/permission/operation-log', redirect: '/manage/audit' },
  { path: '/osportrait/overview', redirect: '/manage/monitoring' },
  { path: '/overview/dashboard', redirect: '/manage/projects' },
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
