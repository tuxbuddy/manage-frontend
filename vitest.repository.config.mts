import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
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
  plugins: [vue(), vueJsx(), svgLoader()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./scripts/vitest.setup.storage.ts'],
    include: [
      'src/service/repository.test.ts',
      'src/router/modules/base.repository.test.ts',
      'src/pages/repository/**/*.{test,spec}.{ts,js}',
      'src/utils/http.test.ts',
      'src/pages/login/components/components-login.test.ts',
    ],
  },
});
