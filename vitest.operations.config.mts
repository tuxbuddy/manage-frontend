import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { defineConfig } from 'vitest/config';
import svgLoader from 'vite-svg-loader';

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
        inline: [/element-plus/, /@element-plus/, /tdesign-vue-next/, /tdesign-icons-vue-next/, /@popperjs/],
      },
    },
    // 每个 worker 复用 jsdom，文件仍在独立的 VM 上下文中执行。
    pool: 'vmThreads',
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./scripts/vitest.setup.storage.ts'],
    // 与 vitest.unit.config.mts 同口径：动态模块加载 + 全量并发下单条可到
    // 5s+（如 auth.contract 的 cookie 模式登录），默认 5s 超时会偶发红并
    // 在共享 adapter 里残留请求污染后续用例。
    testTimeout: 20000,
    // 限制并行数，给依赖真实定时器的用例留出 CPU。
    maxWorkers: 4,
    include: [
      'src/manage/**/*.test.ts',
      'src/pages/monitor/commandHelper/rerun*.test.ts',
      'src/pages/osportrait/utils/disk-*.test.ts',
      'src/pages/manage/utils/metric-format.test.ts',
      'src/pages/manage/utils/ops-labels.test.ts',
      'src/pages/manage/utils/command-action.test.ts',
      'src/pages/manage/utils/audit-time-range.test.ts',
      'src/pages/manage/utils/host-list-query.test.ts',
      // 任务与事件工作台（issue #6 / #12 批量收口）
      'src/pages/manage/utils/workbench-tasks.test.ts',
      'src/pages/manage/utils/workbench-bulk.test.ts',
      'src/pages/manage/utils/kernel-events.test.ts',
      // Agent 版本漂移视图（issue #13）
      'src/pages/manage/utils/agent-version.test.ts',
      // 内核可观测看板（issue #5）
      'src/pages/manage/utils/kernel-observability.test.ts',
    ],
  },
});
