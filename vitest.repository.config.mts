import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { defineConfig } from 'vitest/config';
import svgLoader from 'vite-svg-loader';

// Repository tests do not need the development mock server. Keeping this
// config separate avoids starting vite-plugin-mock's file watcher in CI.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    dedupe: ['vue', 'tdesign-icons-vue-next'],
  },
  plugins: [vue(), vueJsx(), Components({ resolvers: [ElementPlusResolver({ importStyle: 'css' })], dts: false }), svgLoader()],
  test: {
    server: {
      deps: {
        // Vitest 5 + Vite 8 默认把 node_modules 外部化交给 Node 原生 ESM：
        // element-plus 引用 CJS 的 @popperjs/core 具名导出、tdesign 的 CSS 导入会失败，这里显式内联。
        inline: [/element-plus/, /@element-plus/, /tdesign-vue-next/, /tdesign-icons-vue-next/, /@tdesign-vue-next/, /@popperjs/],
      },
    },
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./scripts/vitest.setup.storage.ts'],
    // 与 vitest.unit.config.mts 同口径：动态模块加载 + 全量并发下单条可到
    // 5s+（如 auth.contract 的 cookie 模式登录），默认 5s 超时会偶发红并
    // 在共享 adapter 里残留请求污染后续用例。
    testTimeout: 20000,
    // 并发上限与 vite.config 同口径（历史假红治理）：默认每文件一个 worker 在高负载下会把 jsdom 压垮导致时序假红。
    maxWorkers: 4,
    include: [
      'src/service/repository.test.ts',
      'src/router/modules/base.repository.test.ts',
      'src/pages/repository/**/*.{test,spec}.{ts,js}',
      'src/utils/http.test.ts',
      'src/pages/login/components/components-login.test.ts',
      // repository 域 IDL 契约漂移守卫（issue #1）：IDL 变更未同步再生成即红灯；
      // 无 manage-service 检出时优雅跳过（原因写在用例名里）。
      'src/manage/api/repository.idl-drift.test.ts',
    ],
  },
});
