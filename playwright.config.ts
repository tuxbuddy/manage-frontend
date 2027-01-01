import { defineConfig } from '@playwright/test';

const servicePort = process.env.E2E_SERVICE_PORT || '8080';
const serviceURL = process.env.E2E_SERVICE_URL || `http://127.0.0.1:${servicePort}`;
const frontendPort = process.env.E2E_FRONTEND_PORT || '3070';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${frontendPort}`,
    // 使用本机 Chrome，避免额外下载浏览器；CI 可改为 playwright install chromium 后去掉 channel。
    channel: process.env.E2E_BROWSER_CHANNEL || 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'bash scripts/e2e-service.sh',
      cwd: '../manage-service',
      url: `${serviceURL}/healthz`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        E2E_SERVICE_PORT: servicePort,
        ADMIN_INITIAL_PASSWORD: process.env.ADMIN_INITIAL_PASSWORD || 'e2e-admin-pass',
        AGENT_REGISTER_TOKEN: process.env.AGENT_REGISTER_TOKEN || 'e2e-agent-token',
        // 浏览器直连 manage-service（VITE_SERVICE_API 绝对地址）是跨域请求，
        // e2e 服务必须放行 Vite 页面来源；仅本地 e2e 进程有效。
        CORS_ALLOW_ORIGINS: process.env.CORS_ALLOW_ORIGINS || '*',
      },
    },
    {
      command: `npx vite --mode development --port ${frontendPort} --host 127.0.0.1`,
      url: `http://127.0.0.1:${frontendPort}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        VITE_SERVICE_API: serviceURL,
        VITE_ARK_CONSOLE_ORIGIN: 'https://ark.example.test:30743',
      },
    },
  ],
});
