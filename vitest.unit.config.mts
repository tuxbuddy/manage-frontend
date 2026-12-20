import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { defineConfig } from 'vitest/config';
import svgLoader from 'vite-svg-loader';

/**
 * 统一单元测试入口（npm test / npm run test:coverage）。
 * 覆盖 src 下全部 vitest 用例，是 test:operations / test:repository
 * 两个域配置的超集，避免新增域的测试被漏跑（issue #2）。
 *
 * 与域配置保持一致：不引入 vite-plugin-mock，避免 CI 里拉起 mock 文件监听；
 * e2e（Playwright）仍走 test:e2e，不混入默认测试。
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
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
    include: ['src/**/*.{test,spec}.{js,ts,mjs,jsx,tsx}'],
    exclude: [
      '**/node_modules/**',
      // node:test 风格用例由 `node --test` 负责（见 lint:repository:quality），vitest 不收集
      '**/*.node-test.js',
      // 旧域残留用例：依赖的包（echarts / @microsoft/fetch-event-source）不在
      // package.json 中，对应页面也不在路由表内（旧控制面已下线，见 issue #7），
      // 无法解析模块，统一入口暂不收集，待旧域清理时一并移除。
      'src/pages/osportrait/favorite-metrics.test.ts',
      'src/pages/monitor/agent/components/chart-stream-lifecycle.test.ts',
    ],
    // RepositoryUpload.queue 用例依赖真实定时器模拟分片上传，全量并发时
    // 单条可到 5s+，默认 5s 超时会偶发误报。
    testTimeout: 20000,
    // 并发上限与 vite.config 同口径（历史假红治理）：默认每文件一个 worker 在高负载下会把 jsdom 压垮导致时序假红。
    maxWorkers: 4,
  },
});
