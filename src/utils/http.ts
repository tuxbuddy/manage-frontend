import axios from 'axios';
import router from '@/router';
import { emitter } from './eventBus';
import { getUserStore } from '@/store/modules/user';
import { getModuleId } from '@/utils/func';

// const env = import.meta.env.MODE;
// 创建一个全局的CancelToken源
const cancelTokenSource = axios.CancelToken.source();

const TIMEOUT = 60000;

axios.defaults.headers.common['X-Requested-With'] = 'XMLHttpRequest';
const request = axios.create({
  validateStatus: (status) => status >= 200 && status < 300,
  withCredentials: true,
  cancelToken: cancelTokenSource.token,
  timeout: TIMEOUT,
});
request.interceptors.request.use(
  (config) => {
    const userStore = getUserStore();
    const { token, requestHeader } = userStore;
    const headerName = requestHeader;
    if (token && headerName && !config.headers.CustomHeaders) {
      config.headers[headerName] = token;
    }
    // 下载文件请求修改
    if ((config as any).isBlob) {
      config.responseType = 'blob';
    }
    if (config.headers.showLoading !== false) emitter.emit('START_LOADING');
    return config;
  },
  () => {
    emitter.emit('FINISH_LOADING');
    const errMsg = {
      type: 'axios',
      msg: '请求失败',
    };
    return Promise.reject(errMsg);
  },
);

/** isLoginResponse：识别登录响应，避免把登录锁定误当成资源权限不足。 */
function isLoginResponse(response: any) {
  return response.config.url?.split('?')[0] === '/trpc.manage.footstone.User/IdentifyAccount';
}

/** rejectLoginResponse：保留服务端登录原因和返回码，供登录页面展示。 */
function rejectLoginResponse(response: any) {
  const { error_msg, error_message, msg, return_code } = response.data;
  const message = error_msg || error_message || msg || '登录失败，请稍后重试';
  return Promise.reject(Object.assign(new Error(message), { msg: message, return_code }));
}

/**
 * @description: 请求response拦截器，请根据具体业务的数据返回格式修改此处逻辑
 * 此处以这种数据格式为例
 * {
 *   "code" : 0,
 *   "msg": "success"
 *   "data": [{"plat": "platA", "svc": "svcA"}, {"plat": "platB", "svc": "svcB"}]
 * }
 */
request.interceptors.response.use(
  (response) => {
    const userStore = getUserStore();
    emitter.emit('FINISH_LOADING');
    // 下载文件请求修改
    if ((response.config as any).isBlob) {
      if (response.status === 200) {
        return Promise.resolve(response);
      }
    }

    const {
      data: { success, error_code, error_message, error_msg, data, return_code, code, msg },
      statusText,
    } = response;

    if (((success || code === 0) && typeof data !== 'string') || code === 200) {
      if (error_code === '' || code === 0 || code === 200) {
        return data;
      }
      const errMsg = {
        msg: error_msg || error_message || statusText,
      };
      return Promise.reject(errMsg);
    }
    // 登录锁定/限流也使用 403002，必须显示登录原因而不是跳转资源权限页。
    if (isLoginResponse(response)) return rejectLoginResponse(response);
    if (return_code === 401001) {
      userStore.logout();
      router.replace(`/login`);
      return;
    }
    // 无权限判断
    if (return_code === 403002) {
      router.replace('/result/403');
      return;
    }
    const errMsg = {
      type: 'axios',
      msg: error_msg || error_message || msg || statusText,
    };
    return Promise.reject(errMsg);
  },
  () => {
    emitter.emit('FINISH_LOADING');
    const errMsg = {
      type: 'axios',
      msg: '网络出现问题，请检查你的网络是否正常',
    };
    return Promise.reject(errMsg);
  },
);

/** fetchApi：规范化请求参数并通过统一 HTTP 客户端发送请求。 */
// 返回类型显式 Promise<any>：响应 interceptor 已把 AxiosResponse 解包为
// data（成功路径 return data），调用方直接解构业务字段；推断成
// AxiosResponse 会与运行时不符（旧页面按 data 形状解构即报 TS2339）。
export async function fetchApi({
  url,
  method,
  params,
  showError = true,
  other = { showLoading: true, isBlob: false },
  headers = {},
  timeout = 60000,
}): Promise<any> {
  const new_headers = headers;
  const isMenu = url.indexOf('/trpc.manage.footstone.Permission/ListMenus') > -1;
  const { showLoading, isBlob } = other;
  const module_id = params?.module_id || getModuleId();

  try {
    let requestParams = {};

    if (method === 'get') {
      requestParams = {
        params: { ...params, ...(!isMenu && module_id ? { module_id } : {}) },
      };
    }

    if (method === 'post') {
      requestParams = {
        data: { ...params, ...(!isMenu && module_id ? { module_id } : {}) },
      };
    }
    if (method === 'delete') {
      requestParams = {
        data: { ...params, ...(!isMenu && module_id ? { module_id } : {}) },
      };
    }

    if (isBlob) {
      requestParams = {
        isBlob,
        ...requestParams,
      };
    }
    const res = await request.request({
      url,
      method,
      headers: {
        ...new_headers,
        showLoading,
      },
      ...requestParams,
      timeout: timeout || TIMEOUT,
    });

    return Promise.resolve(res);
  } catch (e) {
    if (showError === true) {
      // 默认吐司所有错误
      emitter.emit('SHOW_FETCH_ERROR', e);
    } else if (e && typeof e === 'object' && 'type' in e && e.type === 'axios') {
      // 吐司请求错误和网络错误 不吐司后端错误
      emitter.emit('SHOW_FETCH_ERROR', e);
    }
    return Promise.reject(e);
  }
}

export default request;
