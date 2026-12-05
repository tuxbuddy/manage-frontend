import { fetchApi } from '@/utils/http';

const PREFIX = '/trpc.ocmanager.footstone.User';

export default {
  login(params) {
    // 登录
    return fetchApi({
      url: `${PREFIX}/IdentifyAccount`,
      method: 'post',
      params,
    });
  },
  getUserInfo(params) {
    // 获取用户信息
    return fetchApi({
      url: `${PREFIX}/GetCurrentUser`,
      method: 'get',
      params,
    });
  },
  ListBrowseLog(params) {
    // 获取操作记录
    return fetchApi({
      url: '/trpc.ocmanager.footstone.Audit/ListBrowseLog',
      method: 'post',
      params,
    });
  },
  ModifyUserPassword(params) {
    // 修改用户密码
    return fetchApi({
      url: '/trpc.ocmanager.footstone.User/ModifyUserPassword',
      method: 'post',
      params,
    });
  },
};
