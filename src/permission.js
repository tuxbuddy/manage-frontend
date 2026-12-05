import NProgress from 'nprogress'; // progress bar
import 'nprogress/nprogress.css'; // progress bar style
import { nextTick } from 'vue';
import { getUserStore } from '@/store/modules/user';
import { getPermissionStore } from '@/store/modules/permission';
import router from '@/router';
import matchesRoutePath from '@/utils/routePath';
import { hasRoutePermission } from '@/utils/routePermission';

NProgress.configure({ showSpinner: false });

// 不在模块顶层调用 store，Pinia 此时尚未通过 app.use(pinia) 注册
// store 延迟到路由守卫执行时（Pinia 已就绪）再获取
let index = 0;

/**
 * 安全地比较两个 query 对象是否相等
 * 避免使用 JSON.stringify，防止访问组件实例的键
 */
function compareQuery(query1, query2) {
  if (!query1 && !query2) return true;
  if (!query1 || !query2) return false;

  const keys1 = Object.keys(query1).filter((key) => typeof query1[key] !== 'object' || query1[key] === null);
  const keys2 = Object.keys(query2).filter((key) => typeof query2[key] !== 'object' || query2[key] === null);

  if (keys1.length !== keys2.length) return false;

  return keys1.every((key) => {
    const val1 = query1[key];
    const val2 = query2[key];
    // 处理数组和基本类型
    if (Array.isArray(val1) && Array.isArray(val2)) {
      return val1.length === val2.length && val1.every((v, i) => String(v) === String(val2[i]));
    }
    return String(val1) === String(val2);
  });
}

/**
 * 安全地复制 query 对象，只复制基本类型和数组
 * 避免使用 JSON.parse(JSON.stringify)，防止访问组件实例的键
 */
function safeCopyQuery(query) {
  if (!query) return {};
  const result = {};
  Object.keys(query).forEach((key) => {
    const value = query[key];
    // 只复制基本类型、null 和数组
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      Array.isArray(value)
    ) {
      result[key] = Array.isArray(value) ? [...value] : value;
    }
  });
  return result;
}

router.beforeEach(async (to, from, next) => {
  // manage-service 独立控制台（/manage/*）：使用独立的令牌与接口体系，不参与旧控制面守卫
  if (to.path === '/manage' || to.path.startsWith('/manage/')) {
    NProgress.done();
    next();
    return;
  }

  // 在路由守卫内获取 store（Pinia 此时已通过 app.use(pinia) 注册完毕）
  const userStore = getUserStore();
  const permissionStore = getPermissionStore();
  const { whiteListRouters } = permissionStore;

  // 首先检查登录状态
  const { token } = userStore;
  const headerName = userStore.requestHeader;

  // 如果没有登录且不在白名单路由中，直接跳转到登录页面
  const isLogin = matchesRoutePath(to.path, '/login');
  const isPermission = matchesRoutePath(to.path, '/permission', true);
  const isWhiteList = isLogin || isPermission;

  if (!token || !headerName) {
    if (!isWhiteList) {
      NProgress.done();
      return next(`/login${to.fullPath ? `?redirect=${to.fullPath}` : ''}`);
    }
  }

  // 重复点击当前菜单/重复导航：同 path + 同 query 直接放行，避免执行后续重逻辑
  if (to.path === from.path && compareQuery(to.query, from.query)) {
    NProgress.done();
    return next();
  }

  const ipQuery = to.query.ip || '';
  let title = '';
  if (to.meta.title) {
    if (to.path === '/overview/dashboard') title = '旧系统-首页';
    else title = to.meta.title ? `旧系统-${to.meta.title}` : '旧系统';
  } else {
    title = '旧系统';
  }
  title = `${title}${ipQuery ? `:${ipQuery}` : ''}`;
  document.title = title; // 动态设置

  // 避免多次执行
  if (index > 0) {
    NProgress.done();
    return next();
  }

  NProgress.start();
  if (to.path !== from.path) {
    index += 1;
  }

  if (!isWhiteList) {
    await userStore.getMyProjectList();
    await userStore.getAllProjectList();
  }
  const projectList = userStore.myProjectList || [];

  if (!isWhiteList) {
    if (projectList.length === 0) {
      await nextTick();
      next('/result/403');
      NProgress.done();
      return;
    }
  }

  await permissionStore.initRoutes();
  if (to.path.indexOf('/weekly') < 0 && !isLogin) {
    await userStore.getUserInfo();
  }

  // 初始化菜单（全局一次，避免 LayoutSidebar/Header 里 MenuList 为 undefined 崩溃）
  if (!isWhiteList && !userStore.MenuList?.menus?.length) {
    await userStore.getMenuList({});
  }

  // 前端菜单校验用于防御纵深；后端 API 仍须独立完成身份与资源权限校验。
  if (!hasRoutePermission(to.path, userStore.MenuList, to.meta.permissionPath)) {
    await nextTick();
    next('/result/403');
    NProgress.done();
    return;
  }

  if (to.path.indexOf('/result/') > -1) {
    NProgress.done();
    await nextTick();
    return next();
  }

  if (to.query.project_id) localStorage.setItem('LAST_PROJECT_ID', to.query.project_id);

  // 已登录状态下的逻辑
  if (token && headerName) {
    if (isLogin) {
      setTimeout(() => {
        userStore.removeProject();
      });
      if (to.query.redirect) {
        next(to.query.redirect);
      } else {
        next('/login');
      }
      NProgress.done();
      return;
    }

    // 处理 project_id 逻辑
    if (!isWhiteList && !isPermission) {
      const currentProjectId = to.query?.project_id;
      let targetProjectId = null;

      // 确定目标 project_id
      if (currentProjectId) {
        // 如果当前有 project_id，检查是否有效
        const projectExists = projectList.findIndex((v) => String(v.id) === String(currentProjectId)) !== -1;
        if (projectExists) {
          // project_id 有效，不需要重定向
          targetProjectId = null;
        } else {
          // project_id 无效，使用 from 的或默认的
          targetProjectId = from.query?.project_id || projectList[0]?.id;
        }
      } else {
        // 当前没有 project_id，使用 from 的或默认的
        targetProjectId = from.query?.project_id || projectList[0]?.id;
      }

      // 如果需要重定向（targetProjectId 存在且与当前不同）
      if (targetProjectId && String(currentProjectId) !== String(targetProjectId)) {
        const projectExists = projectList.findIndex((v) => String(v.id) === String(targetProjectId)) !== -1;
        if (projectExists) {
          const redirectQuery = safeCopyQuery(to.query);
          redirectQuery.project_id = targetProjectId;

          await nextTick();
          next({
            path: to.path,
            query: redirectQuery,
          });
          NProgress.done();
          return;
        }
      }
    }

    // 在所有异步操作完成后等待 Vue flush 挂起的响应式副作用
    // 避免 componentUpdateFn 在旧组件卸载后访问 null parentNode
    await nextTick();
    next();
  } else if (whiteListRouters.indexOf(to.path) !== -1) {
    // 白名单路由处理
    next();
  } else {
    next(`/login${to.fullPath ? `?redirect=${to.fullPath}` : ''}`);
  }
  NProgress.done();
});

router.afterEach(() => {
  index = 0;
  NProgress.done();
});
