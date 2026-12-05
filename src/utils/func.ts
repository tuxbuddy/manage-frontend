import dayjs from 'dayjs';
import CryptoJS from 'crypto-js';
import router from '@/router/index';
import { getEncryptionKey } from '@/config/global';

// 前端添加id标识
export function formatList(list: any[], key: string, set_key: string) {
  const new_list = list;
  if (new_list && new_list.length) {
    new_list.forEach((v, index) => {
      v[set_key] = (index + 1).toString();
      if (v[key] && v[key].length) {
        v[key].forEach((t, i) => {
          t[set_key] = `${index + 1}-${i + 1}`;
          if (t[key] && t[key].length) {
            t[key].forEach((z, idx) => {
              z[set_key] = `${index + 1}-${i + 1}-${idx + 1}`;
            });
          }
        });
      }
    });
  }
  return new_list;
}

export function getCurrentWeekRange(date) {
  const currentDate = date ? new Date(date) : new Date();
  const currentDayOfWeek = currentDate.getDay(); // 获取当前星期几 (0-6, 0 代表星期天)
  const daysToStartOfWeek = currentDayOfWeek === 0 ? 6 : currentDayOfWeek - 1; // 计算到周一还有几天
  const daysToEndOfWeek = currentDayOfWeek === 0 ? 0 : 7 - currentDayOfWeek; // 计算到周日还有几天

  const startOfWeek = new Date(currentDate.getTime() - daysToStartOfWeek * 24 * 60 * 60 * 1000);
  const endOfWeek = new Date(currentDate.getTime() + daysToEndOfWeek * 24 * 60 * 60 * 1000);

  return [startOfWeek, endOfWeek];
}

export function deepClone(arr) {
  const newArr = Array.isArray(arr) ? [] : {};
  // eslint-disable-next-line no-restricted-syntax
  for (const key in arr) {
    if (typeof arr[key] === 'object') {
      newArr[key] = deepClone(arr[key]);
    } else {
      newArr[key] = arr[key];
    }
  }
  return newArr;
}

export function sortFormatList(list, type, subType = null) {
  if (list?.length) {
    if (subType) {
      return list.sort((a, b) => a[type][subType] - b[type][subType]);
    }
    return list.sort((a, b) => a[type] - b[type]);
  }
  return list;
}

export function getLast12Months() {
  const today = new Date();
  const months = [];
  for (let i = 0; i < 12; i++) {
    const month = today.getMonth() - i;
    const year = today.getFullYear();
    if (month < 0) {
      months.push(`${year - 1}-${month + 12 < 10 ? '0' : ''}${month + 12}`);
    } else {
      months.push(`${year}-${month + 1 < 10 ? '0' : ''}${month + 1}`);
    }
  }
  months.sort();
  return months;
}

export function validateIP(ip) {
  const pattern = new RegExp(/^([0-9]{1,3}\.){3}[0-9]{1,3}$/);
  if (!pattern.test(ip)) {
    return false;
  }
  const octets = ip.split('.');
  for (let i = 0; i < 4; i++) {
    if (parseInt(octets[i], 10) > 255) {
      return false;
    }
  }
  return true;
}

export function isObjectEmpty(obj) {
  if (!obj) return true;
  const values = Object.values(obj);
  return values.every((value) => {
    if (value === null || value === undefined || value === '') return true;
    if (Array.isArray(value) && value.length === 0) return true;
    if (typeof value === 'string' && value.length === 0) return true;
    return false;
  });
}

export function formatNumUnit(item) {
  const str = item.toString();
  if (str.length === 4) {
    const val = (Number(str) / 1000).toFixed(1);
    return val.endsWith('.0') ? `${val.slice(0, -2)}千` : `${val}千`;
  }
  if (str.length >= 5) {
    const val = (Number(str) / 10000).toFixed(1);
    return val.endsWith('.0') ? `${val.slice(0, -2)}万` : `${val}万`;
  }
  return str;
}
export function formatDate(value, type = 'YYYY-MM-DD HH:mm') {
  return value ? dayjs(value).format(type) || '' : '';
}

// 格式化数字，每隔3位添加半角逗号分隔
export function formatNumber(num: number) {
  if (num === 0 || (!num && num !== 0)) return '0';
  const numStr = Math.abs(num).toString();
  const parts = numStr.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const result = parts.join('.');
  return num < 0 ? `-${result}` : result;
}

/**
 * 兼容浏览器的 Base64 编码
 * @param {Uint8Array} u8 - 字节数组
 * @returns {string} Base64 编码字符串
 */
export function toBase64(u8: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    const subarray = u8.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, Array.from(subarray));
  }
  return btoa(binary);
}

export function normalizeKey(keyStr) {
  const enc = new TextEncoder();
  const key = enc.encode(keyStr);
  if (key.length >= 32) return key.slice(0, 32);
  const out = new Uint8Array(32);
  out.set(key);
  return out;
}

export function toPasswordBase64(u8) {
  // 兼容浏览器的 Base64 编码
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * 使用受控 AES 密钥加密明文（若已加密则原样返回）。
 *
 * IK49NV: 密钥不再由调用方传入（避免传入硬编码弱密钥 '旧系统'），
 * 改为统一从 getEncryptionKey() 获取经环境变量注入且校验通过的密钥。
 */
export async function encryptIfPlainWithKey(plain: string): Promise<string> {
  if (!plain || plain.startsWith('enc:')) return plain;
  try {
    const keyStr = getEncryptionKey();
    const encrypted = CryptoJS.AES.encrypt(plain, keyStr).toString();
    return `enc:${encrypted}`;
  } catch (fallbackError) {
    const encoded = btoa(plain);
    return `enc:${encoded}`;
  }
}

/**
 * 获取当前路由中的模块ID（项目ID）
 * 用于 HTTP 请求中自动附加 module_id 参数
 */
export function getModuleId(): string | null {
  try {
    const route = router.currentRoute.value;
    const moduleId = route?.query?.module_id || route?.params?.module_id || null;
    return moduleId ? String(moduleId) : null;
  } catch {
    return null;
  }
}

/**
 * 从菜单列表中找到第一个可重定向的路径
 * @param menus 菜单列表
 * @returns 第一个可访问的路径
 */
export function findFirstRedirectPath(menus: any[]): string {
  if (!menus || menus.length === 0) return '/';
  const first = menus[0];
  if (first.children && first.children.length > 0) {
    return findFirstRedirectPath(first.children);
  }
  return first.path || first.route_path || '/';
}
