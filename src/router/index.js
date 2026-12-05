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
    redirect: '/instance/instance',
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
    redirect: '/manage/projects',
    children: [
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
        path: 'users',
        name: 'ManageUsers',
        meta: { title: '用户' },
        component: () => import('@/pages/manage/Users.vue'),
      },
    ],
  },
  {
    path: '/',
    redirect: '/home',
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
