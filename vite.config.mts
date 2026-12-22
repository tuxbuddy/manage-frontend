import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { loadEnv } from 'vite';
import svgLoader from 'vite-svg-loader';
import Components from 'unplugin-vue-components/vite';
import { TDesignResolver, ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import resolveDevProxyTargets from './src/config/devProxy.ts';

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

/** 开发服务器与单元测试分别加载插件，保持生产环境的按需引入规则。 */
function appPlugins() {
  return [
    vue(),
    vueJsx(),
    // TDesign 按需引入：模板里的 <t-*> 组件在构建期解析成 es 子路径导入
    // （含组件级样式），替代此前全量注册进 entry 的 ~90 个组件。
    // MessagePlugin/DialogPlugin 等命名导入不受影响，各页面仍按原样工作。
    Components({
      // 双 resolver 过渡期：控制台已迁 Element Plus（r48），AI 页面暂留 TDesign
      resolvers: [ElementPlusResolver({ importStyle: 'css' }), TDesignResolver({ library: 'vue-next', esm: true })],
      // dts 关闭：生成的组件类型会让 vue-tsc 深入检查遗留共享组件，暴露出
      // 大量存量类型错误；保持 components.d.ts 原状（@ts-nocheck），运行时
      // 按需解析不受影响。
      dts: false,
    }),
    svgLoader(),
  ];
}

/** 统一代理选项，保留诊断接口在通用 tRPC 规则前的匹配优先级。 */
function devProxy(env: Record<string, string>) {
  const { footstone, sysdiagnose, service } = resolveDevProxyTargets(env);
  /** 所有开发代理使用相同的来源和连接设置，保留请求路径。 */
  const proxy = (target: string) => ({ target, changeOrigin: true, secure: false, ws: false });
  return {
    '^/api/v1': proxy(service),
    '^/api/v2/ai': proxy(env.VITE_AI_TARGET || 'http://127.0.0.1:8000'),
    '^/trpc\\.旧系统\\.sysdiagnose': proxy(sysdiagnose),
    '^/trpc': proxy(footstone),
  };
}

/** 首次打开异步页面前预构建其样式，避免开发服务器中途重建依赖。 */
function developmentIncludes() {
  return [
    'element-plus/es',
    ...elementStyleEntries(),
    'tdesign-vue-next/esm',
    'tdesign-vue-next/es/message',
    'tdesign-icons-vue-next',
  ];
}

export default ({ mode }) => {
  const env = loadEnv(mode, CWD);
  return {
    base: env.VITE_BASE_URL,
    optimizeDeps: { include: mode === 'development' ? developmentIncludes() : [] },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
      /**
       * vue 与 tdesign-icons-vue-next 全局只能有一份：
       * - vue: 两份 runtime 会让 setup() 上下文断裂；
       * - tdesign-icons-vue-next: 不同版本的 icon 会渲染不一致。
       */
      dedupe: ['vue', 'tdesign-icons-vue-next', 'tdesign-vue-next'],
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
      rolldownOptions: {
        output: {
          hashCharacters: 'hex',
          // Keep route-only components out of the initial login bundle. Vite
          // can share the remaining dependencies at their actual usage sites.
          codeSplitting: {
            groups: [
              { name: 'vue-vendor', test: /\/node_modules\/(@vue\/|vue\/|vue-router\/|pinia\/|vue-demi\/)/ },
              {
                name: 'tdesign',
                includeDependenciesRecursively: false,
                test: /\/node_modules\/tdesign-(?:icons-)?vue-next\/.*\.m?js$/,
              },
              { name: 'markdown', test: /\/node_modules\/(markdown-it|highlight\.js|dompurify)\// },
            ],
          },
        },
      },
    },
    plugins: appPlugins(),
    server: { port: 3070, host: '0.0.0.0', proxy: devProxy(env) },
    test: {
      environment: 'jsdom',
      globals: true,
      include: ['src/**/*.{test,spec}.{ts,js}'],
    },
  };
};
