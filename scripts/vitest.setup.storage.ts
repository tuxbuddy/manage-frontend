/**
 * vitest.setup.storage：保证 jsdom 测试环境中存在可用的浏览器存储实现。
 *
 * Node 22 以上内置了 Web Storage 全局对象，未指定 --localstorage-file 时其取值为
 * undefined，会覆盖 jsdom 提供的 localStorage，使依赖浏览器存储的用例在准备阶段
 * 就直接失败。这里优先把 jsdom 自己的 Storage 实例挂回全局对象，jsdom 未提供时
 * 退化为内存实现，保证用例读写的语义与浏览器保持一致。
 */

/** memoryStorage：构造内存版 Storage，用于 jsdom 未提供存储实现时的兜底。 */
function memoryStorage(): Storage {
  const values = new Map<string, string>();
  const storage = {
    get length() {
      return values.size;
    },
    key(index: number) {
      return Array.from(values.keys())[index] ?? null;
    },
    getItem(key: string) {
      return values.has(key) ? (values.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      values.set(key, String(value));
    },
    removeItem(key: string) {
      values.delete(key);
    },
    clear() {
      values.clear();
    },
  };
  return storage as unknown as Storage;
}

/** installStorage：把可用的 Storage 实现挂到全局对象，覆盖失效的内置实现。 */
function installStorage(name: 'localStorage' | 'sessionStorage') {
  const target = globalThis as unknown as Record<string, unknown>;
  try {
    const current = target[name];
    if (current && typeof (current as Storage).getItem === 'function') return;
  } catch {
    // 读取被拒绝时继续安装兜底实现。
  }
  const internal = target[`_${name}`];
  const usable = !!internal && typeof (internal as Storage).getItem === 'function';
  Object.defineProperty(target, name, {
    value: usable ? internal : memoryStorage(),
    configurable: true,
    writable: true,
    enumerable: true,
  });
}

installStorage('localStorage');
installStorage('sessionStorage');
