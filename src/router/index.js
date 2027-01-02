import { createRouter, createWebHashHistory } from 'vue-router';

import { recordPageContext } from '@/manage/pageContext';
import { AUTH_MODE, manageSession } from '@/manage/auth';

// 存放动态路由
// 旧控制面页面已全部下线；保留空数组兼容权限 store 的调用方。
export const asyncRouterList = [];

// 旧仓库子页面按语义分流到新仓库域各页，保留 project_id/repository_id 等上下文。
function toRepo(queryKeys, path) {
  return (to) => {
    const query = {};
    queryKeys.forEach((key) => {
      if (to.query[key]) query[key] = to.query[key];
    });
    return { path, query };
  };
}

function toRepoDetail(to) {
  const repositoryId = to.query.repository_id;
  if (repositoryId) {
    const query = {};
    if (to.query.project_id) query.project_id = to.query.project_id;
    return { path: `/manage/repositories/${repositoryId}`, query };
  }
  return { path: '/manage/repositories', query: to.query.project_id ? { project_id: to.query.project_id } : {} };
}

// 存放固定的路由
const defaultRouterList = [
  {
    path: '/home',
    redirect: '/manage/workbench',
  },
  // manage-service 独立控制台：与旧控制面的登录/菜单体系隔离
  {
    path: '/manage/login',
    name: 'ManageLogin',
    meta: { title: '登录' },
    component: () => import('@/pages/manage/Login.vue'),
  },
  {
    path: '/manage/sso/redirect',
    name: 'ManageSsoRedirect',
    meta: { title: '统一身份登录' },
    component: () => import('@/pages/manage/SsoRedirect.vue'),
  },
  {
    path: '/manage/sso/callback',
    name: 'ManageSsoCallback',
    meta: { title: '统一身份登录' },
    component: () => import('@/pages/manage/SsoCallback.vue'),
  },
  {
    path: '/manage',
    component: () => import('@/pages/manage/ManageLayout.vue'),
    redirect: '/manage/workbench',
    children: [
      {
        // 任务与事件工作台（issue #6）：统一任务视图 + 操作记录 + 内核事件区。
        path: 'workbench',
        name: 'ManageWorkbench',
        meta: { title: '工作台' },
        component: () => import('@/pages/manage/Workbench.vue'),
      },
      {
        path: 'dashboard',
        name: 'ManageDashboard',
        redirect: to => ({ path: '/manage/instances', query: to.query, hash: to.hash }),
      },
      {
        path: 'ownership',
        redirect: to => ({ path: '/manage/instances', query: { ...to.query, view: 'ownership' }, hash: to.hash }),
      },
      {
        path: 'instances',
        name: 'ManageInstances',
        meta: { title: '主机' },
        component: () => import('@/pages/manage/Instances.vue'),
      },
      {
        path: 'clusters',
        name: 'ManageClusters',
        meta: { title: '环境' },
        component: () => import('@/pages/manage/Clusters.vue'),
      },
      {
        path: 'instances/by-ip/:ip',
        name: 'ManageInstanceByIP',
        meta: { title: '主机详情' },
        component: () => import('@/pages/manage/IpDetail.vue'),
      },
      {
        path: 'instances/:id',
        name: 'ManageInstanceDetail',
        meta: { title: '主机详情' },
        component: () => import('@/pages/manage/InstanceDetail.vue'),
      },
      {
        path: 'plugins',
        name: 'ManagePlugins',
        meta: { title: '插件管理' },
        component: () => import('@/pages/manage/Plugins.vue'),
      },
      {
        // epic #17 §十 四层观测导航层 1：系统健康总览（KPI 概览条 + 指标分组图卡）。
        path: 'monitoring',
        name: 'ManageMonitoring',
        meta: { title: '系统健康总览' },
        component: () => import('@/pages/manage/Monitoring.vue'),
      },
      {
        // 层 2：系统瓶颈分布（同页分区直达，落地后滚动到 group-bottleneck 分区）。
        path: 'monitoring/bottleneck',
        name: 'ManageBottleneck',
        meta: { title: '系统瓶颈分布', section: 'bottleneck' },
        component: () => import('@/pages/manage/Monitoring.vue'),
      },
      {
        // 层 3：内核异常时间线（同页分区直达，落地后滚动到 group-kernel-events 分区）。
        path: 'monitoring/kernel-timeline',
        name: 'ManageKernelTimeline',
        meta: { title: '内核异常时间线', section: 'kernel-events' },
        component: () => import('@/pages/manage/Monitoring.vue'),
      },
      {
        // 告警中心：规则 / 告警实例 / 通知渠道（告警渠道仅超管可管理）。
        path: 'alerts',
        name: 'ManageAlerts',
        meta: { title: '告警中心' },
        component: () => import('@/pages/manage/Alerts.vue'),
      },
      {
        // 漏洞管理：CVE 发现面（TuxBuddy#32 分期 1）——扫描默认关，
        // 列表/统计只读展示节点包清单与 OSV 的匹配结果。
        path: 'security',
        name: 'ManageSecurity',
        meta: { title: '漏洞管理' },
        component: () => import('@/pages/manage/Security.vue'),
      },
      {
        // 安全基线：主机安全防护一期（TuxBuddy#35）——baseline-scanner 插件
        // 双引擎（oscap+SSG 优先/Lynis 兜底）发现展示；扫描触发默认关，
        // 需管理员在服务端开启（baseline.scan_enabled）。
        path: 'security-baseline',
        name: 'ManageSecurityBaseline',
        meta: { title: '安全基线' },
        component: () => import('@/pages/manage/Baseline.vue'),
      },
      {
        // 补丁管理（Patch Center）：补丁目录 / 基线 / 评估 / 治理计划。
        path: 'patches',
        name: 'ManagePatch',
        meta: { title: '补丁修复' },
        component: () => import('@/pages/manage/Patch.vue'),
      },
      {
        // 远程终端：会话式 shell（行级输入/输出轮询）。
        path: 'terminal',
        name: 'ManageTerminal',
        meta: { title: '远程终端' },
        component: () => import('@/pages/manage/Terminal.vue'),
      },
      {
        path: 'operations',
        name: 'ManageOperations',
        meta: { title: '运维任务' },
        component: () => import('@/pages/manage/Operations.vue'),
      },
      {
        // 作业中心（Job Center）：脚本库 / Playbook / 执行 / 审批 / 危险规则。
        path: 'jobs',
        name: 'ManageJobs',
        meta: { title: '处置编排' },
        component: () => import('@/pages/manage/Jobs.vue'),
      },
      {
        path: 'artifacts',
        name: 'ManageArtifacts',
        meta: { title: '物料管理' },
        component: () => import('@/pages/manage/Artifacts.vue'),
      },
      {
        path: 'organization',
        name: 'ManageOrganization',
        meta: { title: '组织架构' },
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
        name: 'ManageProjectInfo',
        meta: { title: '部门信息' },
        component: () => import('@/pages/manage/ProjectInfo.vue'),
      },
      {
        path: 'projects/list',
        name: 'ManageProjects',
        meta: { title: '全部部门' },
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
        meta: { title: '节点准入' },
        component: () => import('@/pages/manage/Agents.vue'),
      },
      {
        path: 'repositories',
        name: 'ManageRepositories',
        meta: { title: '仓库管理' },
        component: () => import('@/pages/manage/Repositories.vue'),
      },
      {
        path: 'repositories/:id',
        name: 'ManageRepositoryDetail',
        meta: { title: '仓库详情' },
        component: () => import('@/pages/manage/RepositoryDetail.vue'),
      },
      {
        path: 'repository-tasks',
        name: 'ManageRepositoryTasks',
        meta: { title: '任务总览' },
        component: () => import('@/pages/manage/RepositoryTasks.vue'),
      },
      {
        path: 'repository-nodes',
        name: 'ManageRepositoryNodes',
        meta: { title: '仓库节点' },
        component: () => import('@/pages/manage/RepositoryNodes.vue'),
      },
      {
        path: 'repository-sources',
        name: 'ManageRepositorySources',
        meta: { title: '上游源' },
        component: () => import('@/pages/manage/RepositorySources.vue'),
      },
      {
        path: 'repository-ops',
        name: 'ManageRepositoryOps',
        meta: { title: '仓库运维' },
        component: () => import('@/pages/manage/RepositoryOps.vue'),
      },
      {
        path: 'relay',
        name: 'ManageRelay',
        meta: { title: '中继管理' },
        component: () => import('@/pages/manage/Relay.vue'),
      },
      {
        path: 'ai',
        name: 'ManageAI',
        meta: { title: 'AI 系统诊断', noBreadcrumb: true },
        component: () => import('@/pages/ai/index.vue'),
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
        meta: { title: '用户管理' },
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
  { path: '/repository', redirect: toRepo(['project_id'], '/manage/repositories') },
  { path: '/repository/detail', redirect: toRepoDetail },
  { path: '/ai/chat', redirect: '/manage/ai' },
  { path: '/manage/ai', redirect: '/manage/ai' },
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
  { path: '/repository/list', redirect: toRepo(['project_id'], '/manage/repositories') },
  { path: '/repository/tasks', redirect: toRepo(['project_id', 'repository_id', 'storage_node_id', 'status'], '/manage/repository-tasks') },
  { path: '/repository/nodes', redirect: toRepo(['project_id'], '/manage/repository-nodes') },
  { path: '/repository/sources', redirect: toRepo(['project_id'], '/manage/repository-sources') },
  { path: '/permission/operation-log', redirect: '/manage/audit' },
  { path: '/permission', redirect: '/manage/audit' },
  { path: '/osportrait/overview', redirect: '/manage/monitoring' },
  { path: '/overview/dashboard', redirect: '/manage/dashboard' },
  { path: '/result', redirect: '/manage/projects' },
  {
    path: '/',
    redirect: '/manage/workbench',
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

// 路由级鉴权守卫：未登录不得挂载控制台页面（此前只有 axios 401 事后拦截，
// 未登录访问 /manage/* 会先挂载页面、发出业务请求、弹「网络异常」后才被弹去登录）。
//   - storage 模式：token 在 localStorage，可同步判定；
//   - cookie 模式：HttpOnly 会话前端读不到，刷新后内存用户为空不代表未登录，
//     放行交给布局层 restoreSession（/auth/me）与 401 拦截器兜底。
const PUBLIC_MANAGE_PATHS = ['/manage/login', '/manage/sso/redirect', '/manage/sso/callback', '/manage/403'];

router.beforeEach((to) => {
  if (!to.path.startsWith('/manage') || AUTH_MODE !== 'storage') return true;
  if (PUBLIC_MANAGE_PATHS.some((p) => to.path === p)) return true;
  if (!manageSession.isAuthenticated()) {
    return { path: '/manage/login', query: { redirect: to.fullPath } };
  }
  return true;
});

// 页面上下文：AI 对话要知道"你刚才在看哪个页面"，登录页/AI 页自身不记录。
// 同时按路由 title 生成浏览器标题（原版是"OCManager-OCAI 智能助手"，
// 旧 permission.js 里的"旧系统-"已是迁移遗留且未被引用）。
export const APP_TITLE = 'TuxBuddy 控制台';

router.afterEach((to) => {
  recordPageContext(to);
  if (typeof document === 'undefined') return;
  const ownership = to.path === '/manage/instances' && to.query.view === 'ownership';
  const metaTitle = typeof to.meta?.title === 'string' ? to.meta.title : '';
  const pageTitle = ownership ? '业务归属' : metaTitle;
  document.title = pageTitle ? `${APP_TITLE}-${pageTitle}` : APP_TITLE;
});

export function resetRouter() {
  const newRouter = createRouter();
  router.matcher = newRouter.matcher; // reset router
}

export default router;
