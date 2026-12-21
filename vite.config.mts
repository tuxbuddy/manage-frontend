import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { loadEnv } from 'vite';
import { viteMockServe } from 'vite-plugin-mock';
import svgLoader from 'vite-svg-loader';
import Components from 'unplugin-vue-components/vite';
import { TDesignResolver, ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import resolveDevProxyTargets from './src/config/devProxy';

const CWD = process.cwd();

// ElementPlusResolver 在转换 Vue 模板时才注入样式。提前索引这些入口，避免首次登录
// 加载异步页面时 Vite 重新预构建，导致尚在请求的模块返回 504 Outdated Optimize Dep。
function elementStyleEntries() {
  const base = 'element-plus/es/components';
  const dir = path.join(CWD, 'node_modules', base);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => existsSync(path.join(dir, name, 'style/css.mjs')))
    .map((name) => `${base}/${name}/style/css`);
}

const isolateChatThirdPartyCss = () => ({
  name: '旧系统:isolate-chat-third-party-css',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    try {
      if (typeof code !== 'string') return undefined;
      const isCss = id.endsWith('.css') || id.includes('.css?');
      if (!isCss) return undefined;

      // chat 嵌套的子 tdesign-vue-next CSS：整段抹除
      if (id.includes('@tdesign-vue-next/chat/node_modules/tdesign-vue-next')) {
        return '/* 旧系统: nested tdesign-vue-next css stripped to avoid conflicts with main app v1.10.7 */';
      }

      if (id.includes('tdesign-web-components')) {
        if (!code.includes(':root')) return undefined;
        const isChatTheme = code.includes('--td-chat-') || code.includes('--td-attachment-');
        if (!isChatTheme) return undefined;
        return code
          .replace(/:root\[theme-mode="dark"\]/g, '.ai-chat-root.is-dark')
          .replace(/:root\[theme-mode="light"\]/g, '.ai-chat-root')
          .replace(/(^|[^.\w-]):root\b/g, '$1.ai-chat-root');
      }

      return undefined;
    } catch (e) {
      // 静默兜底：plugin 失效只会导致主页变色，不应连累整个 dev server
      console.warn('[isolateChatThirdPartyCss] transform failed for', id, e);
      return undefined;
    }
  },
});

// https://vitejs.dev/config/
export default ({ mode }) => {
  const env = loadEnv(mode, CWD);
  const { VITE_BASE_URL, VITE_AI_TARGET } = env;
  // ai-service 后端地址，默认本机 8000；可通过 .env / .env.development 的
  // VITE_AI_TARGET 覆盖（例如指向远端调试机）。
  // 注意：这里是浏览器经 vite 代理后真正请求的目标，必须是可路由的地址；
  // 不要写 0.0.0.0（那只是服务端监听通配地址，不是访问地址）。
  const aiTarget = VITE_AI_TARGET || 'http://127.0.0.1:8000';
  const { footstone, sysdiagnose, service } = resolveDevProxyTargets(env);
  return {
    base: VITE_BASE_URL,
    optimizeDeps: {
      include: mode === 'development' ? ['element-plus/es', ...elementStyleEntries()] : [],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
      /**
       * vue 与 tdesign-icons-vue-next 全局只能有一份：
       * - vue: 两份 runtime 会让 setup() 上下文断裂；
       * - tdesign-icons-vue-next: 不同版本的 icon 会渲染不一致。
       * 不 dedupe tdesign-vue-next —— chat 0.5+ 用了 1.18+ 才有的 `es/config-provider/hooks`，
       * 强 dedupe 到主项目 1.10.7 会让 chat 包预构建失败、dev server 整体挂掉。
       */
      dedupe: ['vue', 'tdesign-icons-vue-next'],
    },

    css: {
      preprocessorOptions: {
        less: {
          modifyVars: {
            hack: `true; @import (reference) "${path.resolve('src/style/variables.less')}";`,
          },
          math: 'strict',
          javascriptEnabled: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          // 让产物 hash 只包含 0-9a-f，避免出现 "_"、"-" 等字符（rollup 4 支持）
          hashCharacters: 'hex',
          // vendor 分包：发版只失效业务外壳 chunk，长缓存三方库（此前
          // vue+tdesign+业务代码全部打进 1.87MB 的单文件 entry）。
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('tdesign-vue-next') || id.includes('tdesign-icons-vue-next')) return 'tdesign';
            if (
              id.includes('/@vue/') ||
              id.includes('/vue/') ||
              id.includes('vue-router') ||
              id.includes('/pinia') ||
              id.includes('vue-demi')
            ) {
              return 'vue-vendor';
            }
            if (
              id.includes('@tdesign-vue-next/chat') ||
              id.includes('markdown-it') ||
              id.includes('highlight.js') ||
              id.includes('dompurify')
            ) {
              // AI 专属三方库：只有懒加载的 AI 页面引用它
              return 'ai-vendor';
            }
            if (id.includes('codemirror')) return 'codemirror';
            return 'vendor';
          },
        },
      },
    },
    plugins: [
      isolateChatThirdPartyCss(),
      vue(),
      vueJsx(),
      // TDesign 按需引入：模板里的 <t-*> 组件在构建期解析成 es 子路径导入
      // （含组件级样式），替代此前全量注册进 entry 的 ~90 个组件。
      // MessagePlugin/DialogPlugin 等命名导入不受影响，各页面仍按原样工作。
      Components({
        // 双 resolver 过渡期：控制台已迁 Element Plus（r48），AI 页面暂留 TDesign
        // （@tdesign-vue-next/chat 无等价物，阶段 2 自研聊天 UI 后移除 TDesignResolver）。
        resolvers: [ElementPlusResolver({ importStyle: 'css' }), TDesignResolver({ library: 'vue-next', esm: true })],
        // dts 关闭：生成的组件类型会让 vue-tsc 深入检查遗留共享组件，暴露出
        // 大量存量类型错误；保持 components.d.ts 原状（@ts-nocheck），运行时
        // 按需解析不受影响。
        dts: false,
      }),
      viteMockServe({
        mockPath: 'mock',
        enable: true,
      }),
      svgLoader(),
    ],

    server: {
      port: 3070,
      host: '0.0.0.0',
      proxy: {
        // manage-service /api/v1：dev 缺省同源代理（VITE_SERVICE_API 为空），
        // 免去 service 端 CORS 白名单配置；目标可用 VITE_SERVICE_TARGET 覆盖。
        // 走原生 fetch SSE，必须保留长连接：禁用任何超时/keep-alive 限制
        '^/api/v1': {
          target: service,
          changeOrigin: true,
          secure: false,
          ws: false,
        },
        // 走原生 fetch SSE，必须保留长连接：禁用任何超时/keep-alive 限制
        '^/api/v2/ai': {
          target: aiTarget,
          changeOrigin: true,
          secure: false,
          ws: false,
        },
        '^/trpc\\.旧系统\\.sysdiagnose': {
          // 代理到 sysdiagnose HTTP 网关
          target: sysdiagnose,
          changeOrigin: true,
          secure: false,
          ws: false,
        },
        '^/trpc': {
          // 代理到 footstone HTTP 网关
          target: footstone,
          changeOrigin: true,
          secure: false,
          ws: false,
        },
      },
    },

    test: {
      environment: 'jsdom',
      globals: true,
      include: ['src/**/*.{test,spec}.{ts,js}'],
    },
  };
};
