import router from '@/router';

/**
 * 版本信息接口（基于 index.html 中 script 标签的哈希值）
 */
interface VersionInfo {
  scriptHash: string; // 服务器端 index.html 中 script 标签的哈希值
  scriptSrc?: string; // script 标签的完整 src（可选，用于调试）
}

/**
 * 版本检查服务类 v2.0
 *
 * 设计目标：版本发布后让用户**无感知**地切换到新版本，不再强制弹窗。
 *
 * 多层防御架构：
 *   第1层：全局 chunk 加载错误捕获 → 自动静默刷新（用户无感知）
 *   第2层：后台轮询检测新版本 → 标记 flag，在下次路由导航时自动刷新（用户无感知）
 *   第3层：跨 Tab 广播 → 其他 Tab 在下次导航时也自动刷新
 *
 * 与旧方案的区别：
 *   - 旧方案：检测到新版本 → 弹窗提示 → 用户手动刷新（体验差）
 *   - 新方案：检测到新版本 → 标记 pending → 用户下次点击导航时自动刷新（无感知）
 *   - 新增：捕获 chunk 加载 404 错误 → 自动刷新（解决根本问题）
 */
class VersionCheckService {
  private checkInterval: number | null = null;

  private isChecking = false;

  private lastCheckTime = 0;

  private lastFetchTime = 0;

  private visibilityHandler: (() => void) | null = null;

  private focusHandler: (() => void) | null = null;

  // -------- 跨 Tab 协调 --------
  private tabId: string;

  private bc: BroadcastChannel | null = null;

  private storageSyncHandler: ((e: StorageEvent) => void) | null = null;

  // -------- chunk 错误监听 --------
  private chunkErrorHandler: ((e: Event) => void) | null = null;

  private unhandledRejectionHandler: ((e: PromiseRejectionEvent) => void) | null = null;

  private vitePreloadErrorHandler: ((e: Event) => void) | null = null;

  // -------- 导航目标跟踪（用于 chunk 错误时跳转到正确页面） --------
  private pendingNavigationTarget: string | null = null;

  // -------- 配置常量 --------
  private readonly CHECK_INTERVAL = 3 * 60 * 1000; // 每3分钟检查一次（缩短轮询间隔）

  private readonly MIN_CHECK_INTERVAL = 60 * 1000; // 最小检查间隔1分钟

  private readonly MIN_FETCH_INTERVAL = 30 * 1000; // 最小请求间隔30秒

  private readonly INDEX_HTML_PATH = '/index.html';

  private readonly STORAGE_KEY = 'app_script_hash';

  private readonly LAST_CHECK_KEY = 'version_last_check';

  private readonly PENDING_UPDATE_KEY = 'version_pending_update'; // 标记有待更新

  private readonly FETCH_TIMEOUT = 3000;

  private readonly TAB_ID_KEY = 'app_tab_id';

  private readonly UPDATE_SIGNAL_KEY = 'version_update_signal';

  private readonly UPDATE_CHANNEL_NAME = 'version_update_channel';

  private readonly RELOAD_GUARD_KEY = 'version_reload_guard'; // 防止刷新循环

  private readonly RELOAD_GUARD_TTL = 10 * 1000; // 10秒内不重复刷新

  constructor() {
    this.tabId = this.getOrCreateTabId();
  }

  /**
   * 启动版本检查服务
   */
  start() {
    // 1. 初始化 chunk 加载错误监听（最关键的第一道防线）
    this.initChunkErrorListener();

    // 2. 初始化跨 Tab 同步
    this.initCrossTabUpdateSync();

    // 3. 注册路由导航守卫（在导航时检查是否需要刷新）
    this.initRouterGuard();

    // 4. 延迟执行第一次版本检查
    if ('requestIdleCallback' in window) {
      requestIdleCallback(
        () => {
          setTimeout(() => {
            this.checkVersion();
          }, 2000);
        },
        { timeout: 5000 },
      );
    } else {
      setTimeout(() => {
        this.checkVersion();
      }, 3000);
    }

    // 5. 设置定时轮询
    this.checkInterval = window.setInterval(() => {
      this.checkVersion();
    }, this.CHECK_INTERVAL);

    // 6. 页面重新可见时检查
    this.visibilityHandler = () => {
      if (!document.hidden && Date.now() - this.lastCheckTime > this.MIN_CHECK_INTERVAL) {
        setTimeout(() => {
          this.checkVersion();
        }, 1000);
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);

    // 7. 窗口重新获焦时检查
    this.focusHandler = () => {
      if (Date.now() - this.lastCheckTime > this.MIN_CHECK_INTERVAL) {
        setTimeout(() => {
          this.checkVersion();
        }, 1500);
      }
    };
    window.addEventListener('focus', this.focusHandler);
  }

  /**
   * 停止版本检查服务
   */
  stop() {
    if (this.checkInterval !== null) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }

    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }

    if (this.focusHandler) {
      window.removeEventListener('focus', this.focusHandler);
      this.focusHandler = null;
    }

    if (this.storageSyncHandler) {
      window.removeEventListener('storage', this.storageSyncHandler);
      this.storageSyncHandler = null;
    }

    if (this.bc) {
      try { this.bc.close(); } catch (_e) { /* ignore */ }
      this.bc = null;
    }

    // 清理 chunk 错误监听
    if (this.chunkErrorHandler) {
      window.removeEventListener('error', this.chunkErrorHandler, true);
      this.chunkErrorHandler = null;
    }
    if (this.unhandledRejectionHandler) {
      window.removeEventListener('unhandledrejection', this.unhandledRejectionHandler);
      this.unhandledRejectionHandler = null;
    }
    if (this.vitePreloadErrorHandler) {
      window.removeEventListener('vite:preloadError', this.vitePreloadErrorHandler);
      this.vitePreloadErrorHandler = null;
    }
  }

  // ===================== 第1层：Chunk 加载错误捕获 =====================

  /**
   * 监听动态 import() chunk 加载失败的各种场景
   * 这是最核心的防线：当用户点击导航后 chunk 404 时，自动刷新页面
   */
  private initChunkErrorListener() {
    // 场景1：Vite 内置的预加载错误事件（Vite 4.2+ 支持）
    this.vitePreloadErrorHandler = (e: Event) => {
      e.preventDefault(); // 阻止默认错误处理
      console.warn('[VersionCheck] Vite preload error detected, auto-reloading...');
      this.safeReload();
    };
    window.addEventListener('vite:preloadError', this.vitePreloadErrorHandler);

    // 场景2：动态 import() 返回的 Promise reject（ChunkLoadError / TypeError: Failed to fetch）
    this.unhandledRejectionHandler = (e: PromiseRejectionEvent) => {
      const reason = e.reason;
      if (this.isChunkLoadError(reason)) {
        e.preventDefault(); // 阻止控制台报错
        console.warn('[VersionCheck] Chunk load error detected, auto-reloading...');
        this.safeReload();
      }
    };
    window.addEventListener('unhandledrejection', this.unhandledRejectionHandler);

    // 场景3：<script> 标签加载 404（捕获阶段）
    this.chunkErrorHandler = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && target.tagName === 'SCRIPT') {
        const src = (target as HTMLScriptElement).src || '';
        // 只处理 assets 目录下的 chunk 文件（避免误捕第三方脚本错误）
        if (src.includes('/assets/') && src.endsWith('.js')) {
          console.warn('[VersionCheck] Script load error detected:', src);
          this.safeReload();
        }
      }
    };
    window.addEventListener('error', this.chunkErrorHandler, true); // 使用捕获阶段
  }

  /**
   * 判断一个错误是否是 chunk 加载错误
   */
  private isChunkLoadError(error: any): boolean {
    if (!error) return false;

    const message = (error.message || error.toString() || '').toLowerCase();

    // Vite/Rollup 动态 import 失败的常见错误信息
    return (
      message.includes('failed to fetch dynamically imported module') ||
      message.includes('importing a module script failed') ||
      message.includes('error loading dynamically imported module') ||
      message.includes('unable to preload css') ||
      // chunk 文件 404 的通用特征
      (message.includes('failed to fetch') && error.stack && error.stack.includes('import')) ||
      // 旧版浏览器的 chunk 错误
      message.includes('loading chunk') ||
      message.includes('loading css chunk') ||
      (error.name === 'ChunkLoadError') ||
      (error.name === 'TypeError' && message.includes('failed to fetch'))
    );
  }

  /**
   * 安全刷新：防止刷新循环（如果刚刷新过就不再刷新）
   * @param targetPath - 可选，目标路由的 fullPath（如 '/workbench/homePage'）。
   *                     如果不提供，会尝试使用 pendingNavigationTarget。
   *
   * 实现原理：
   *   不使用 window.location.reload()（在 hash 模式下 reload 可能不会真正请求新的 index.html），
   *   而是通过 window.location.replace() 构建一个新的完整 URL：
   *     - origin + pathname（不变，如 https://example.com/）
   *     - search 中加入缓存破坏参数 _vc=timestamp（强制浏览器请求最新的 index.html）
   *     - hash 设为目标路径（如 #/workbench/homePage）
   *   这样浏览器会发起一个全新的页面请求，获取新版本的 index.html → 加载新的 JS bundle → Vue Router
   *   读取 hash 自动跳转到目标页面。用户体验就是"点击后跳转到了目标页面，同时资源也是最新的"。
   */
  private safeReload(targetPath?: string) {
    try {
      const lastReload = this.safeGetItem(this.RELOAD_GUARD_KEY);
      const now = Date.now();

      // 如果10秒内已经刷新过，不再重复刷新（防止循环）
      if (lastReload && now - parseInt(lastReload, 10) < this.RELOAD_GUARD_TTL) {
        console.warn('[VersionCheck] Reload guard: skipping reload (recently reloaded)');
        return;
      }

      // 标记刷新时间
      this.safeSetItem(this.RELOAD_GUARD_KEY, now.toString());

      // 清除旧的版本缓存，确保下次加载新版本
      this.safeRemoveItem(this.STORAGE_KEY);
      this.safeRemoveItem(this.PENDING_UPDATE_KEY);

      // 确定最终的目标路径：优先使用显式传入的，其次使用正在进行中的导航目标
      const finalTarget = targetPath || this.pendingNavigationTarget;

      // 清除导航目标
      this.pendingNavigationTarget = null;

      // 构建新的完整 URL，通过 location.replace 实现"跳转 + 加载最新资源"
      // replace 不会在浏览器历史中留下多余记录
      const { origin, pathname } = window.location;
      const hash = finalTarget ? `#${finalTarget}` : window.location.hash;
      // 缓存破坏参数，确保浏览器请求新的 index.html
      const cacheBuster = `_vc=${now}`;
      const newUrl = `${origin}${pathname}?${cacheBuster}${hash}`;

      window.location.replace(newUrl);
    } catch (_e) {
      // 最后的兜底：直接刷新
      window.location.reload();
    }
  }

  // ===================== 第2层：后台版本轮询 + 路由导航自动刷新 =====================

  /**
   * 注册路由导航守卫：在用户切换路由时检查是否有待更新
   * 这样用户在填写表单时不会被打断，只在点击导航时才刷新
   */
  private initRouterGuard() {
    try {
      router.beforeEach((to, _from, next) => {
        // 记录当前正在进行的导航目标
        // 这样当 chunk 加载错误（第1层防线）发生时，也能知道用户要去哪个页面
        this.pendingNavigationTarget = to.fullPath;

        // 检查是否有待更新标记
        const pendingUpdate = this.safeGetItem(this.PENDING_UPDATE_KEY);
        if (pendingUpdate) {
          // 清除标记，传入目标路径让 safeReload 先跳转再刷新
          this.safeRemoveItem(this.PENDING_UPDATE_KEY);
          this.safeReload(to.fullPath);
          // 不调用 next()，因为页面会刷新
          return;
        }
        next();
      });

      // 导航完成后清除目标记录
      router.afterEach(() => {
        this.pendingNavigationTarget = null;
      });
    } catch (error) {
      // 路由守卫注册失败不影响其他功能
      console.warn('[VersionCheck] Failed to register router guard:', error);
    }
  }

  /**
   * 检查版本更新（后台静默检查）
   */
  private async checkVersion() {
    if (this.isChecking) return;

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const now = Date.now();
    if (now - this.lastFetchTime < this.MIN_FETCH_INTERVAL) return;

    this.isChecking = true;
    this.lastCheckTime = now;

    try {
      const storedHash = this.safeGetItem(this.STORAGE_KEY);

      // 始终从服务器获取最新的 index.html（修复旧版 bug）
      const versionInfo = await this.fetchServerVersionInfo();
      this.lastFetchTime = Date.now();

      if (!versionInfo) {
        return;
      }

      // 首次运行，保存当前 hash
      if (!storedHash) {
        this.safeSetItem(this.STORAGE_KEY, versionInfo.scriptHash);
        this.safeSetItem(this.LAST_CHECK_KEY, now.toString());
        return;
      }

      // hash 不同 → 有新版本发布
      if (storedHash !== versionInfo.scriptHash) {
        console.info('[VersionCheck] New version detected:', {
          old: storedHash.substring(0, 8),
          new: versionInfo.scriptHash.substring(0, 8),
        });

        // 更新存储的 hash
        this.safeSetItem(this.STORAGE_KEY, versionInfo.scriptHash);

        // 标记"有待更新"，在下次路由导航时自动刷新
        this.safeSetItem(this.PENDING_UPDATE_KEY, JSON.stringify({
          scriptHash: versionInfo.scriptHash,
          detectedAt: Date.now(),
        }));

        // 通知其他 Tab 也标记待更新
        this.notifyOtherTabs(versionInfo);
      }

      this.safeSetItem(this.LAST_CHECK_KEY, Date.now().toString());
    } catch (error) {
      if (error instanceof Error) {
        console.warn('[VersionCheck] Check failed:', error.message);
      }
    } finally {
      this.isChecking = false;
    }
  }

  /**
   * 从服务器获取最新的 index.html 并提取 script hash
   * 修复旧版 bug：旧版本优先从当前 DOM 提取 hash，永远和自身一致，导致检测不到更新
   */
  private async fetchServerVersionInfo(): Promise<VersionInfo | null> {
    try {
      // 使用随机数 + 时间戳确保不命中缓存
      const timestamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const url = `${this.INDEX_HTML_PATH}?_vc=${timestamp}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.FETCH_TIMEOUT);

      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store', // 使用 no-store 比 no-cache 更强，完全禁用缓存
        signal: controller.signal,
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        return null;
      }

      const htmlContent = await response.text();
      if (!htmlContent) return null;

      const scriptHash = this.extractScriptHashFromHtml(htmlContent);
      if (!scriptHash) return null;

      // 提取 script src 用于调试
      const scriptSrcMatch = htmlContent.match(/<script[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/i);

      return {
        scriptHash,
        scriptSrc: scriptSrcMatch ? scriptSrcMatch[1] : undefined,
      };
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') {
        console.warn('[VersionCheck] Fetch server version failed:', error.message);
      }
      return null;
    }
  }

  /**
   * 从 HTML 内容中提取 script hash（仅从 HTML 文本提取，不依赖 DOM）
   */
  private extractScriptHashFromHtml(htmlContent: string): string | null {
    try {
      const scriptSrcPattern = /<script[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/gi;
      const matches = Array.from(htmlContent.matchAll(scriptSrcPattern));

      for (const match of matches) {
        const src = match[1];
        if (!src) continue;

        // 跳过开发环境
        if (src.includes('/src/') || src.startsWith('/src/')) {
          return `dev-${Math.floor(Date.now() / (1000 * 60 * 60))}`;
        }

        const hash = this.extractHashFromSrc(src);
        if (hash) return hash;
      }

      return null;
    } catch (_e) {
      return null;
    }
  }

  /**
   * 从 src 路径中提取哈希值
   */
  private extractHashFromSrc(src: string): string | null {
    if (!src) return null;
    if (src.includes('/src/') || src.startsWith('/src/')) return null;

    let pathname = src;
    const queryIndex = src.indexOf('?');
    if (queryIndex > -1) {
      pathname = src.substring(0, queryIndex);
    }

    const filename = pathname.split('/').pop() || '';

    // Vite 标准格式: index-{hash}.js / main-{hash}.js
    const m1 = filename.match(/(?:index|main)-([A-Za-z0-9]{8,})\.js$/);
    if (m1?.[1]) return m1[1];

    // 格式2: index.{hash}.js
    const m2 = filename.match(/(?:index|main)\.([A-Za-z0-9]{8,})\.js$/);
    if (m2?.[1]) return m2[1];

    // 通用: 文件名-{hash}.js
    const m3 = filename.match(/-([A-Za-z0-9]{8,})\.js$/);
    if (m3?.[1]) return m3[1];

    // 通用: 文件名.{hash}.js
    const m4 = filename.match(/\.([A-Za-z0-9]{8,})\.js$/);
    if (m4?.[1]) return m4[1];

    return null;
  }

  // ===================== 跨 Tab 协调 =====================

  private initCrossTabUpdateSync() {
    if (this.bc || this.storageSyncHandler) return;

    // BroadcastChannel
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bc = new BroadcastChannel(this.UPDATE_CHANNEL_NAME);
        this.bc.onmessage = (event: MessageEvent) => {
          const data = event?.data;
          if (!data || data.tabId === this.tabId) return;
          if (data.type === 'version_update' && data.scriptHash) {
            // 收到其他 Tab 的更新通知 → 标记待更新（下次导航时刷新，不立即刷新）
            this.safeSetItem(this.STORAGE_KEY, String(data.scriptHash));
            this.safeSetItem(this.PENDING_UPDATE_KEY, JSON.stringify({
              scriptHash: data.scriptHash,
              detectedAt: Date.now(),
              fromTab: data.tabId,
            }));
          }
        };
      } catch (_e) {
        this.bc = null;
      }
    }

    // localStorage storage 事件兜底
    this.storageSyncHandler = (e: StorageEvent) => {
      if (!e || e.key !== this.UPDATE_SIGNAL_KEY || !e.newValue) return;
      const payload = this.safeJsonParse(e.newValue);
      if (!payload || payload.tabId === this.tabId) return;
      if (payload.type === 'version_update' && payload.scriptHash) {
        this.safeSetItem(this.STORAGE_KEY, String(payload.scriptHash));
        this.safeSetItem(this.PENDING_UPDATE_KEY, JSON.stringify({
          scriptHash: payload.scriptHash,
          detectedAt: Date.now(),
          fromTab: payload.tabId,
        }));
      }
    };
    window.addEventListener('storage', this.storageSyncHandler);
  }

  private notifyOtherTabs(versionInfo: VersionInfo) {
    const payload = {
      type: 'version_update',
      scriptHash: versionInfo.scriptHash,
      tabId: this.tabId,
      ts: Date.now(),
    };

    if (this.bc) {
      try { this.bc.postMessage(payload); } catch (_e) { /* ignore */ }
    }

    this.safeSetItem(this.UPDATE_SIGNAL_KEY, JSON.stringify(payload));
  }

  // ===================== 工具方法 =====================

  private getOrCreateTabId(): string {
    try {
      const existing = sessionStorage.getItem(this.TAB_ID_KEY);
      if (existing) return existing;
      const id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      sessionStorage.setItem(this.TAB_ID_KEY, id);
      return id;
    } catch (_e) {
      return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
  }

  private safeGetItem(key: string): string | null {
    try { return localStorage.getItem(key); } catch (_e) { return null; }
  }

  private safeSetItem(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch (_e) { /* ignore */ }
  }

  private safeRemoveItem(key: string): void {
    try { localStorage.removeItem(key); } catch (_e) { /* ignore */ }
  }

  private safeJsonParse(value: string | null): any {
    if (!value) return null;
    try { return JSON.parse(value); } catch (_e) { return null; }
  }
}

// 创建单例
let versionCheckService: VersionCheckService | null = null;

/**
 * 初始化版本检查服务
 * 应该在应用启动时调用一次
 */
export function initVersionCheck() {
  try {
    if (versionCheckService) return;

    // 开发环境不启用版本检查
    if (import.meta.env.MODE === 'development' || import.meta.env.MODE === 'mock') {
      console.log('[VersionCheck] Development mode, skipped.');
      return;
    }

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (typeof fetch === 'undefined' || typeof localStorage === 'undefined') {
      console.warn('[VersionCheck] Browser APIs not supported.');
      return;
    }

    versionCheckService = new VersionCheckService();
    versionCheckService.start();
  } catch (error) {
    if (error instanceof Error) {
      console.warn('[VersionCheck] Init failed:', error.message);
    }
  }
}

/**
 * 停止版本检查服务
 */
export function stopVersionCheck() {
  if (versionCheckService) {
    versionCheckService.stop();
    versionCheckService = null;
  }
}

/**
 * 手动检查版本（兼容旧代码）
 * @deprecated 使用 initVersionCheck() 替代
 */
export function checkVersionAndReload() {
  console.warn('checkVersionAndReload 已废弃，请使用 initVersionCheck()');
}
