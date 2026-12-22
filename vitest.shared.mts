import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import Components from 'unplugin-vue-components/vite';
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { defineConfig } from 'vitest/config';
import svgLoader from 'vite-svg-loader';

const legacyPrefix = '\0legacy-component:';

/** 三个测试入口复用同一套转换插件、浏览器存储初始化和线程隔离配置。 */
export default function testConfig(include: string[], exclude?: string[]) {
  return defineConfig({
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
      dedupe: ['vue', 'tdesign-icons-vue-next'],
    },
    plugins: [
      {
        // 两个退役页面的生命周期测试已用 vi.mock 提供这些模块。
        // 只在 Vitest 内解析模块名，漏写模拟时仍然失败。
        name: 'legacy-component-test-imports',
        enforce: 'pre',
        resolveId(id) {
          const legacy = /^(echarts\/(core|charts|components|renderers)|@microsoft\/fetch-event-source)$/;
          return legacy.test(id) ? `${legacyPrefix}${id}` : undefined;
        },
        load(id) {
          if (id.startsWith(legacyPrefix)) {
            throw new Error(`测试缺少模块模拟 ${id.slice(legacyPrefix.length)}`);
          }
          return undefined;
        },
      },
      vue(),
      vueJsx(),
      Components({ resolvers: [ElementPlusResolver({ importStyle: 'css' })], dts: false }),
      svgLoader(),
    ],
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
      include,
      ...(exclude ? { exclude } : {}),
      // 上传队列和动态模块加载的测试使用真实定时器。
      testTimeout: 20000,
      maxWorkers: 4,
    },
  });
}
