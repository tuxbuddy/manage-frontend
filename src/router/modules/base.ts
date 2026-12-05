import {
  DesktopIcon,
  SettingIcon,
  SecuredIcon,
  DashboardIcon,
  UserAvatarIcon,
  ChatBubbleSmileIcon,
  ServerIcon,
} from 'tdesign-icons-vue-next';
import Layout from '@/layouts/index.vue';
import Blank from '@/layouts/blank.vue';
import { GLOBAL_TERMS } from '@/config/global';

export default [
  // 项目总览
  {
    path: '/overview/dashboard',
    component: Layout,
    redirect: '/overview/dashboard',
    name: 'Overview',
    meta: {
      title: `${GLOBAL_TERMS.PROJECT}总览`,
      icon: DashboardIcon,
    },
    children: [
      {
        path: '',
        name: 'Dashboard',
        component: () => import('@/pages/project/overview/index.vue'),
        meta: { title: `${GLOBAL_TERMS.PROJECT}总览`, single: true },
      },
    ],
  },
  {
    path: '/instance',
    component: Layout,
    redirect: '/instance/instance',
    name: 'instance',
    meta: {
      title: `${GLOBAL_TERMS.INSTANCE}管理`,
      icon: DesktopIcon,
    },
    children: [
      {
        path: 'instance',
        name: 'Instance',
        component: () => import('@/pages/instance/instance/index.vue'),
        meta: { title: `${GLOBAL_TERMS.INSTANCE}` },
      },
      {
        path: 'instanceDetail',
        name: 'InstanceDet',
        redirect: '/instance/instanceDetail',
        component: Blank,
        meta: { title: `${GLOBAL_TERMS.INSTANCE}详情`, hidden: true, permissionPath: '/instance/instance' },
        children: [
          {
            path: '',
            name: 'InstanceDetail',
            component: () => import('@/pages/instance/instance/components/detail.vue'),
            meta: { title: `${GLOBAL_TERMS.INSTANCE}详情`, hidden: true, permissionPath: '/instance/instance' },
          },
          {
            path: 'log',
            name: 'InstanceOPLog',
            component: () => import('@/pages/instance/instance/components/log.vue'),
            meta: { title: '任务详情', hidden: true, permissionPath: '/instance/instance' },
          },
        ],
      },
      {
        path: 'cluster',
        name: 'Cluster',
        component: () => import('@/pages/instance/cluster/index.vue'),
        meta: { title: `${GLOBAL_TERMS.CLUSTER}` },
      },
    ],
  },
  {
    path: '/monitor',
    name: 'Monitor',
    component: Layout,
    redirect: '/monitor/commandHelper',
    meta: { title: '系统诊断', icon: SecuredIcon },
    children: [
      {
        path: 'commandHelper',
        name: 'CommandHelper',
        component: Blank,
        redirect: '/monitor/commandHelper',
        meta: { title: '命令助手' },
        children: [
          {
            path: '',
            name: 'commandHelperList',
            component: () => import('@/pages/monitor/commandHelper/index.vue'),
            meta: { title: '命令助手' },
          },
          {
            path: 'log',
            name: 'commandHelperTaskLogs',
            component: () => import('@/pages/monitor/commandHelper/log.vue'),
            meta: { title: '任务详情', hidden: true, permissionPath: '/monitor/commandHelper' },
          },
        ],
      },
    ],
  },
  {
    path: '/repository',
    name: 'RepositoryManagement',
    component: Layout,
    redirect: '/repository/list',
    meta: { title: '软件仓库', icon: ServerIcon },
    children: [
      {
        path: 'list',
        name: 'RepositoryList',
        component: () => import('@/pages/repository/index.vue'),
        meta: { title: '仓库管理' },
      },
      {
        path: 'tasks',
        name: 'RepositoryTasks',
        component: () => import('@/pages/repository/tasks.vue'),
        meta: { title: '任务总览', permissionPath: '/repository/list' },
      },
      {
        path: 'nodes',
        name: 'RepositoryNodes',
        component: () => import('@/pages/repository/nodes.vue'),
        meta: { title: '仓库节点', permissionPath: '/repository/list' },
      },
      {
        path: 'sources',
        name: 'RepositoryUpstreamProfiles',
        component: () => import('@/pages/repository/sources.vue'),
        meta: { title: '上游源', permissionPath: '/repository/list' },
      },
      {
        path: 'detail',
        name: 'RepositoryDetail',
        component: () => import('@/pages/repository/detail.vue'),
        meta: { title: '仓库详情', hidden: true, permissionPath: '/repository/list' },
      },
    ],
  },
  {
    path: '/setting',
    name: 'setting',
    component: Layout,
    redirect: '/setting/project',
    meta: { title: '设置', icon: SettingIcon },
    children: [
      {
        path: 'project',
        name: 'Project',
        component: () => import('@/pages/setting/project/index.vue'),
        meta: { title: `${GLOBAL_TERMS.PROJECT}信息` },
      },
    ],
  },
  // OS 画像（整机监控）
  // 注意：左侧菜单由后端 MenuList 驱动，按 route_path 与本表 path 严格匹配；
  //       这里的 path/single 必须保持原样，否则"整机监控"会从菜单里被过滤掉。
  {
    path: '/osportrait/overview',
    name: 'Osportrait',
    component: Layout,
    redirect: '/osportrait/overview',
    meta: { title: '整机监控', icon: UserAvatarIcon },
    children: [
      {
        path: '',
        name: 'PortraitOverView',
        component: () => import('@/pages/osportrait/index.vue'),
        meta: { title: '整机监控', single: true },
      },
    ],
  },
  {
    path: '/ai/chat',
    name: 'AiChat',
    component: Layout,
    redirect: '/ai/chat',
    meta: { title: 'AI 智能助手', icon: ChatBubbleSmileIcon },
    children: [
      {
        path: '',
        name: 'AiChatIndex',
        component: () => import('@/pages/ai/index.vue'),
        // noBreadcrumb：跟 chat 内的标题栏重复，且当前路由层级单一，没必要展示
        meta: { title: 'AI 智能助手', single: true, noBreadcrumb: true },
      },
    ],
  },
  // 结果页面
  {
    path: '/result',
    name: 'Result',
    component: Layout,
    redirect: '/result/403',
    meta: { title: '结果页面', hidden: true },
    children: [
      {
        path: '403',
        name: '403',
        component: () => import('@/pages/result/403/index.vue'),
        meta: { title: '暂无权限' },
      },
    ],
  },
  {
    path: '/permission',
    name: 'Permission',
    component: Layout,
    redirect: '/permission/reset-password',
    meta: { title: '我的', hidden: true },
    children: [
      {
        path: 'reset-password',
        name: 'PermissionResetPassword',
        component: () => import('@/pages/permission_manage/reset-password.vue'),
        meta: { title: '重置密码' },
      },
      {
        path: 'operation-log',
        name: 'OperationLogs',
        component: () => import('@/pages/permission_manage/operation-log.vue'),
        meta: { title: '操作记录' },
      },
    ],
  },
];
