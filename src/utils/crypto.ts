import CryptoJS from 'crypto-js';

/**
 * Base64 编码（非加密）
 * @param {Object|string} data - 待编码数据（支持对象或字符串）
 * @returns {string} Base64 编码结果
 */
export function encodeBase64(data) {
  try {
    // 统一转为字符串（若为对象则序列化）
    const str = typeof data === 'string' ? data : JSON.stringify(data);
    // 流程：字符串 → UTF-8 字节数组 → Base64 字符串
    const wordArray = CryptoJS.enc.Utf8.parse(str);
    return CryptoJS.enc.Base64.stringify(wordArray);
  } catch (error) {
    console.error('编码失败:', error);
    return '';
  }
}

/**
 * Base64 解码
 * @param {string} base64Str - Base64 字符串
 * @returns {Object|string} 原始数据（自动尝试解析为 JSON 对象）
 */
export function decodeBase64(base64Str) {
  try {
    // 流程：Base64 字符串 → UTF-8 字节数组 → 原始字符串
    const parsedWordArray = CryptoJS.enc.Base64.parse(base64Str);
    const decodedStr = parsedWordArray.toString(CryptoJS.enc.Utf8);

    // 尝试解析 JSON，失败则返回字符串
    try {
      return JSON.parse(decodedStr);
    } catch {
      return decodedStr;
    }
  } catch (error) {
    console.error('解码失败:', error);
    return '';
  }
}