type DevProxyEnv = {
  VITE_FOOTSTONE_TARGET?: string;
  VITE_SYSDIAGNOSE_TARGET?: string;
  VITE_SERVICE_TARGET?: string;
};

const resolveDevProxyTargets = (env: DevProxyEnv) => ({
  footstone: env.VITE_FOOTSTONE_TARGET || 'http://127.0.0.1:21000',
  sysdiagnose: env.VITE_SYSDIAGNOSE_TARGET || 'http://127.0.0.1:21006',
  // manage-service（/api/v1 同源代理目标）。dev 缺省走 vite proxy 转发，
  // 前端不再跨域直连——service 端 issue #28 后 CORS 白名单缺省为空
  // （不装配 CORS 中间件），直连必须显式配 CORS_ALLOW_ORIGINS。
  service: env.VITE_SERVICE_TARGET || 'http://127.0.0.1:18080',
});

export default resolveDevProxyTargets;
