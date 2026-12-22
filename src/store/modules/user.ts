import { defineStore } from 'pinia';
import { MessagePlugin } from 'tdesign-vue-next';
import Cookies from 'js-cookie';
import { TOKEN_NAME, PROJECT_ID, REQUEST_HEADER, USER_INFO } from '@/config/global';
import router from '@/router/index';
// HTTP 拦截器会读取用户状态。服务总入口还会初始化正在加载的仓库等模块。
import projectsApi from '@/service/project';
import userApi from '@/service/user';
import { pinia } from '@/store';

interface UserInfo {
  id?: number;
  login_name?: string;
  photo?: string;
  is_new_user?: boolean;
  user?: UserInfo;
  [key: string]: unknown;
}

/** 合并 ListProjects 返回的 parent_project 与普通 projects 列表 */
export function mergeProjectList(data: { parent_project?: { id?: number } | null; projects?: unknown[] } | null) {
  const { parent_project = null, projects = [] } = data || {};
  return [
    ...(parent_project ? [parent_project] : []),
    ...projects.filter(
      (item): item is { id?: number } =>
        !!item && (!parent_project || (item as { id?: number }).id !== parent_project.id),
    ),
  ];
}

const readUserInfo = (): UserInfo => {
  const value = localStorage.getItem(USER_INFO);
  if (value === null) return {};

  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as UserInfo;
    }
  } catch {
    // Remove malformed data below so the next page load can recover.
  }

  localStorage.removeItem(USER_INFO);
  return {};
};

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem(TOKEN_NAME),
    requestHeader: localStorage.getItem(REQUEST_HEADER),
    userInfo: readUserInfo(),
    projectId: localStorage.getItem(PROJECT_ID),
    allProjectList: [],
    myProjectList: [],
    // 菜单数据（menus: 项目侧边栏菜单, global: 顶栏全局菜单）
    MenuList: { menus: [], global: [] } as { menus: any[]; global: any[] },
  }),
  actions: {
    setToken(token) {
      localStorage.setItem(TOKEN_NAME, token);
      this.token = token;
    },
    removeToken() {
      localStorage.removeItem(TOKEN_NAME);
      this.token = '';
    },
    setRequestHeader(header) {
      localStorage.setItem(REQUEST_HEADER, header);
      this.requestHeader = header;
    },
    removeRequestHeader() {
      localStorage.removeItem(REQUEST_HEADER);
      this.requestHeader = '';
    },
    setUserInfo(userInfo: UserInfo) {
      localStorage.setItem(USER_INFO, JSON.stringify(userInfo));
      Cookies.set('staff_name', userInfo?.login_name || userInfo?.user?.login_name || '');
      const is_new_user = localStorage.getItem('is_new_user');
      if (!is_new_user) {
        localStorage.setItem('is_new_user', String(userInfo?.is_new_user || userInfo?.user?.is_new_user));
      }
      this.userInfo = userInfo;
    },
    removeUserInfo() {
      localStorage.removeItem(USER_INFO);
      this.userInfo = {};
    },
    setProjectId(projectId) {
      localStorage.setItem(PROJECT_ID, projectId);
      this.projectId = projectId;
    },
    removeProjectId() {
      localStorage.removeItem(PROJECT_ID);
      this.projectId = '';
    },
    setAllProjectList(allProjectList) {
      this.allProjectList = allProjectList;
    },
    setMyProjectList(myProjectList) {
      this.myProjectList = myProjectList;
    },
    async login(userInfo) {
      try {
        const data: any = await userApi.login({ ...userInfo });
        if (data && data.jwt_token && data.jwt_key) {
          this.setToken(data.jwt_token);
          this.setRequestHeader(data.jwt_key);
          this.setUserInfo(data.user);
          setTimeout(async () => {
            MessagePlugin.success('登录成功');
            const projectData: any = await projectsApi.queryProjectList({
              page_request: { page_size: 1, page_number: 1 },
              forme: true,
            });
            const real_projects = mergeProjectList(projectData);
            const redirectUrl: any = router.currentRoute.value.query?.redirect
              ? router.currentRoute.value.query?.redirect
              : real_projects.length > 0
                ? `/overview/dashboard?project_id=${real_projects[0].id}`
                : '/result/403';
            router.replace(redirectUrl);
          }, 500);
        }
      } catch (error: any) {
        console.log('error', error);
        MessagePlugin.error(error.msg);
        throw error;
      }
    },

    async getUserInfo() {
      const data: any = await userApi.getUserInfo({});
      if (data) {
        // GetCurrentUser returns { user: {...}, photo: "" }; login stores the same user shape.
        this.setUserInfo(data.user || data);
      }
    },
    async logout() {
      this.setAllProjectList([]);
      this.removeToken();
      this.removeRequestHeader();
      this.removeUserInfo();
    },
    async chooseProject(id) {
      this.setProjectId(id);
    },
    async removeProject() {
      this.removeProjectId();
    },
    async getAllProjectList() {
      const data: any = await projectsApi.queryProjectClustersInfo({});
      if (data) {
        this.setAllProjectList(data.projects);
      }
    },
    async getMyProjectList() {
      try {
        const data: any = await projectsApi.queryProjectList({
          page_request: { page_size: 999, page_number: 1 },
          forme: true,
        });
        this.setMyProjectList(mergeProjectList(data));
      } catch (e) {
        console.warn('[getMyProjectList] failed:', e);
        this.setMyProjectList([]);
      }
    },
    setMenuList(menuList: { menus: any[]; global: any[] }) {
      this.MenuList = menuList || { menus: [], global: [] };
    },
    async getMenuList(params: Record<string, any> = {}) {
      try {
        const data: any = await projectsApi.fetchMenusList(params);
        if (data) {
          this.setMenuList({
            menus: data.menus || [],
            global: data.global || [],
          });
        }
      } catch (e) {
        // 菜单获取失败时使用空菜单，不影响页面加载
        console.warn('[MenuList] getMenuList failed:', e);
      }
    },
  },
});

export function useStore(pinia = null) {
  return useUserStore(pinia);
}

export function getUserStore() {
  return useUserStore();
}
